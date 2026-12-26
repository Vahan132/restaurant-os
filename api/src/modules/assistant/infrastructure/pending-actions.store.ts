import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type Redis from 'ioredis';
import { REDIS_CLIENT } from '../../../shared/infrastructure/redis/redis.tokens';

/** A change the model asked for, waiting for the user's Confirm. */
export interface PendingAction {
  id: string;
  userId: string;
  organizationId: string;
  branchId: string;
  /** AI-4: the saved chat this change belongs to. */
  conversationId: string;
  tool: string;
  args: Record<string, unknown>;
  /** The model's tool call this answers. */
  toolCallId: string;
  title: string;
  details: string[];
  sensitive?: boolean;
  createdAt: string;
}

const TTL_SECONDS = 15 * 60;
const key = (id: string) => `assistant:pending:${id}`;

/**
 * AI-2 — pending changes live in Redis for 15 minutes and are read-and-deleted
 * in one step (GETDEL), so a Confirm runs at most once, from any API replica.
 */
@Injectable()
export class PendingActionsStore {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  async create(input: Omit<PendingAction, 'id' | 'createdAt'>): Promise<PendingAction> {
    const action: PendingAction = {
      ...input,
      id: randomUUID(),
      createdAt: new Date().toISOString(),
    };
    await this.redis.set(key(action.id), JSON.stringify(action), 'EX', TTL_SECONDS);
    return action;
  }

  /** Whether the action is still waiting (not confirmed, declined or expired). */
  async exists(id: string): Promise<boolean> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return false;
    return (await this.redis.exists(key(id))) === 1;
  }

  /** Takes the action out (single use). Null when unknown or expired. */
  async take(id: string): Promise<PendingAction | null> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const raw = await this.redis.getdel(key(id));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as PendingAction;
    } catch {
      return null;
    }
  }
}
