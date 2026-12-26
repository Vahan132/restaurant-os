import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/infrastructure/prisma/prisma.service';

/** Calendar month in UTC, "YYYY-MM". */
export const usageMonth = (d = new Date()): string => d.toISOString().slice(0, 7);

/** AI-2 — assistant messages and tokens per account per month. */
@Injectable()
export class AssistantUsageStore {
  constructor(private readonly prisma: PrismaService) {}

  async requestsThisMonth(organizationId: string): Promise<number> {
    const row = await this.prisma.assistantUsage.findUnique({
      where: { organizationId_month: { organizationId, month: usageMonth() } },
      select: { requests: true },
    });
    return row?.requests ?? 0;
  }

  async add(
    organizationId: string,
    delta: { requests?: number; inputTokens?: number; outputTokens?: number },
  ): Promise<void> {
    const month = usageMonth();
    const inc = {
      requests: delta.requests ?? 0,
      inputTokens: delta.inputTokens ?? 0,
      outputTokens: delta.outputTokens ?? 0,
    };
    await this.prisma.assistantUsage.upsert({
      where: { organizationId_month: { organizationId, month } },
      create: { organizationId, month, ...inc },
      update: {
        requests: { increment: inc.requests },
        inputTokens: { increment: inc.inputTokens },
        outputTokens: { increment: inc.outputTokens },
      },
    });
  }
}
