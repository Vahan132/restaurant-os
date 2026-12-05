import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../shared/infrastructure/prisma/prisma.service';

const ROW_ID = 'default';

/** MAILBOX-1 — mailbox settings (on the email settings row) and read marks. */
@Injectable()
export class PlatformMailboxStore {
  constructor(private readonly prisma: PrismaService) {}

  async getSettings(): Promise<{ addresses: string[]; signature: string | null }> {
    const row = await this.prisma.platformEmailSettings.findUnique({
      where: { id: ROW_ID },
      select: { mailboxAddresses: true, mailboxSignature: true },
    });
    return { addresses: row?.mailboxAddresses ?? [], signature: row?.mailboxSignature ?? null };
  }

  async saveSettings(input: { addresses?: string[]; signature?: string | null }): Promise<void> {
    const data: { mailboxAddresses?: string[]; mailboxSignature?: string | null } = {};
    if (input.addresses !== undefined) data.mailboxAddresses = input.addresses;
    if (input.signature !== undefined) data.mailboxSignature = input.signature;
    await this.prisma.platformEmailSettings.upsert({
      where: { id: ROW_ID },
      create: { id: ROW_ID, ...data },
      update: data,
    });
  }

  async readIds(ids: string[]): Promise<Set<string>> {
    if (!ids.length) return new Set();
    const rows = await this.prisma.platformMailboxRead.findMany({
      where: { emailId: { in: ids } },
      select: { emailId: true },
    });
    return new Set(rows.map((r) => r.emailId));
  }

  async markRead(emailId: string, by: string): Promise<void> {
    await this.prisma.platformMailboxRead.upsert({
      where: { emailId },
      create: { emailId, readBy: by },
      update: {},
    });
  }

  async markUnread(emailId: string): Promise<void> {
    await this.prisma.platformMailboxRead.deleteMany({ where: { emailId } });
  }
}
