import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../shared/infrastructure/prisma/prisma.service';
import type { ChatMessage } from '../application/chat-history';

/** What the panel shows, in order. Built and stored by the server only. */
export type Bubble =
  | { kind: 'user'; text: string }
  | { kind: 'assistant'; text: string; activity: string[] }
  | {
      kind: 'change';
      change: {
        id: string;
        toolCallId: string;
        title: string;
        details: string[];
        sensitive?: boolean;
      };
      state: 'waiting' | 'done' | 'failed' | 'declined' | 'expired';
      note?: string;
    }
  | { kind: 'error'; text: string };

export interface Conversation {
  id: string;
  organizationId: string;
  branchId: string;
  userId: string;
  title: string;
  messages: ChatMessage[];
  bubbles: Bubble[];
  updatedAt: Date;
}

export interface ConversationSummary {
  id: string;
  title: string;
  updatedAt: Date;
}

/** Bounds on what one saved chat keeps (the model sees a trimmed window anyway). */
const MAX_MESSAGES = 200;
const MAX_BUBBLES = 300;
/** Chats untouched this long are removed when the user starts a new one. */
const KEEP_DAYS = 180;

/**
 * AI-4 — saved assistant chats, one row each, owned by one user in one branch.
 * Every read and write is filtered by owner, so ids alone never open a chat.
 */
@Injectable()
export class ConversationsStore {
  constructor(private readonly prisma: PrismaService) {}

  async list(owner: Owner, take = 50): Promise<ConversationSummary[]> {
    return this.prisma.assistantConversation.findMany({
      where: ownerWhere(owner),
      orderBy: { updatedAt: 'desc' },
      take,
      select: { id: true, title: true, updatedAt: true },
    });
  }

  async get(owner: Owner, id: string): Promise<Conversation | null> {
    if (!isId(id)) return null;
    const row = await this.prisma.assistantConversation.findFirst({
      where: { id, ...ownerWhere(owner) },
    });
    if (!row) return null;
    return {
      id: row.id,
      organizationId: row.organizationId,
      branchId: row.branchId,
      userId: row.userId,
      title: row.title,
      messages: Array.isArray(row.messages) ? (row.messages as unknown as ChatMessage[]) : [],
      bubbles: Array.isArray(row.bubbles) ? (row.bubbles as unknown as Bubble[]) : [],
      updatedAt: row.updatedAt,
    };
  }

  async create(owner: Owner, title: string): Promise<Conversation> {
    const cutoff = new Date(Date.now() - KEEP_DAYS * 86_400_000);
    await this.prisma.assistantConversation
      .deleteMany({ where: { userId: owner.userId, updatedAt: { lt: cutoff } } })
      .catch(() => undefined);
    const row = await this.prisma.assistantConversation.create({
      data: {
        organizationId: owner.organizationId,
        branchId: owner.branchId,
        userId: owner.userId,
        title: title.slice(0, 80),
      },
    });
    return {
      id: row.id,
      organizationId: row.organizationId,
      branchId: row.branchId,
      userId: row.userId,
      title: row.title,
      messages: [],
      bubbles: [],
      updatedAt: row.updatedAt,
    };
  }

  async save(owner: Owner, c: Conversation): Promise<void> {
    await this.prisma.assistantConversation.updateMany({
      where: { id: c.id, ...ownerWhere(owner) },
      data: {
        title: c.title.slice(0, 80),
        messages: trimMessages(c.messages) as unknown as Prisma.InputJsonValue,
        bubbles: c.bubbles.slice(-MAX_BUBBLES) as unknown as Prisma.InputJsonValue,
      },
    });
  }

  async remove(owner: Owner, id: string): Promise<boolean> {
    if (!isId(id)) return false;
    const r = await this.prisma.assistantConversation.deleteMany({
      where: { id, ...ownerWhere(owner) },
    });
    return r.count > 0;
  }
}

export interface Owner {
  organizationId: string;
  branchId: string;
  userId: string;
}

function ownerWhere(o: Owner) {
  return { organizationId: o.organizationId, branchId: o.branchId, userId: o.userId };
}

function isId(id: string): boolean {
  return /^[a-z0-9]{10,40}$/i.test(id);
}

/** Keep the newest messages, starting at a user message so tool pairs stay whole. */
export function trimMessages(messages: ChatMessage[]): ChatMessage[] {
  if (messages.length <= MAX_MESSAGES) return messages;
  let start = messages.length - MAX_MESSAGES;
  while (start < messages.length && messages[start]?.role !== 'user') start++;
  return messages.slice(start);
}
