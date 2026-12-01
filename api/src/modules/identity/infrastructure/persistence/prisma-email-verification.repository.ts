import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../shared/infrastructure/prisma/prisma.service';
import {
  EmailVerificationRecord,
  EmailVerificationRepository,
} from '../../application/ports/email-verification.repository';

@Injectable()
export class PrismaEmailVerificationRepository implements EmailVerificationRepository {
  constructor(private readonly prisma: PrismaService) {}

  async upsertPending(input: {
    id: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void> {
    const now = new Date();
    await this.prisma.emailVerificationToken.upsert({
      where: { userId: input.userId },
      create: { ...input, lastSentAt: now },
      update: {
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
        verifiedAt: null,
        lastSentAt: now,
      },
    });
  }

  findByHash(tokenHash: string): Promise<EmailVerificationRecord | null> {
    return this.prisma.emailVerificationToken.findUnique({ where: { tokenHash } });
  }

  findByUserId(userId: string): Promise<EmailVerificationRecord | null> {
    return this.prisma.emailVerificationToken.findUnique({ where: { userId } });
  }

  async isPending(userId: string): Promise<boolean> {
    const row = await this.prisma.emailVerificationToken.findUnique({
      where: { userId },
      select: { verifiedAt: true },
    });
    return row !== null && row.verifiedAt === null;
  }

  async markVerified(userId: string, at: Date = new Date()): Promise<boolean> {
    const r = await this.prisma.emailVerificationToken.updateMany({
      where: { userId, verifiedAt: null },
      data: { verifiedAt: at },
    });
    return r.count > 0;
  }
}
