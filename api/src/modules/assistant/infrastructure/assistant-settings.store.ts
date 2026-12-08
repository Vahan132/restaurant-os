import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/infrastructure/prisma/prisma.service';

export interface AssistantAccountSettings {
  sensitiveActions: boolean;
  sensitiveChangedBy: string | null;
  sensitiveChangedAt: Date | null;
}

/** AI-4 — per-account assistant options (today: the sensitive-actions switch). */
@Injectable()
export class AssistantSettingsStore {
  constructor(private readonly prisma: PrismaService) {}

  async get(organizationId: string): Promise<AssistantAccountSettings> {
    const row = await this.prisma.assistantSettings.findUnique({ where: { organizationId } });
    return {
      sensitiveActions: row?.sensitiveActions ?? false,
      sensitiveChangedBy: row?.sensitiveChangedBy ?? null,
      sensitiveChangedAt: row?.sensitiveChangedAt ?? null,
    };
  }

  async setSensitive(organizationId: string, on: boolean, userId: string): Promise<void> {
    const data = {
      sensitiveActions: on,
      sensitiveChangedBy: userId,
      sensitiveChangedAt: new Date(),
    };
    await this.prisma.assistantSettings.upsert({
      where: { organizationId },
      create: { organizationId, ...data },
      update: data,
    });
  }
}
