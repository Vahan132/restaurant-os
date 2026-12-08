import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../shared/infrastructure/prisma/prisma.service';

export interface MailboxProfile {
  extraAddresses: string[];
  signature: string | null;
}

/**
 * MAILBOX-2 — per-person mailbox data: shared addresses assigned to an admin,
 * their signature, and which received messages they have opened. Messages
 * themselves stay in Resend.
 */
@Injectable()
export class PlatformMailboxStore {
  constructor(private readonly prisma: PrismaService) {}

  async getProfile(userId: string): Promise<MailboxProfile> {
    const row = await this.prisma.platformMailboxProfile.findUnique({ where: { userId } });
    return { extraAddresses: row?.extraAddresses ?? [], signature: row?.signature ?? null };
  }

  async profiles(userIds: string[]): Promise<Map<string, MailboxProfile>> {
    const rows = userIds.length
      ? await this.prisma.platformMailboxProfile.findMany({ where: { userId: { in: userIds } } })
      : [];
    return new Map(
      rows.map((r) => [
        r.userId,
        { extraAddresses: r.extraAddresses ?? [], signature: r.signature },
      ]),
    );
  }

  async saveProfile(
    userId: string,
    input: { extraAddresses?: string[]; signature?: string | null },
  ): Promise<void> {
    const data: { extraAddresses?: string[]; signature?: string | null } = {};
    if (input.extraAddresses !== undefined) data.extraAddresses = input.extraAddresses;
    if (input.signature !== undefined) data.signature = input.signature;
    await this.prisma.platformMailboxProfile.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
  }

  /** Users (other than `exceptUserId`) who have `address` assigned as a shared address. */
  async holdersOf(address: string, exceptUserId?: string): Promise<string[]> {
    const rows = await this.prisma.platformMailboxProfile.findMany({
      where: {
        extraAddresses: { has: address },
        ...(exceptUserId ? { NOT: { userId: exceptUserId } } : {}),
      },
      select: { userId: true },
    });
    return rows.map((r) => r.userId);
  }

  async readIds(userId: string, ids: string[]): Promise<Set<string>> {
    if (!ids.length) return new Set();
    const rows = await this.prisma.platformMailboxRead.findMany({
      where: { readBy: userId, emailId: { in: ids } },
      select: { emailId: true },
    });
    return new Set(rows.map((r) => r.emailId));
  }

  async markRead(emailId: string, userId: string): Promise<void> {
    await this.prisma.platformMailboxRead.upsert({
      where: { emailId_readBy: { emailId, readBy: userId } },
      create: { emailId, readBy: userId },
      update: {},
    });
  }

  async markUnread(emailId: string, userId: string): Promise<void> {
    await this.prisma.platformMailboxRead.deleteMany({ where: { emailId, readBy: userId } });
  }
}
