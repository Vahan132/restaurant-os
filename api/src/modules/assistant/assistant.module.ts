import { Module } from '@nestjs/common';
import { PlatformModule } from '../platform/platform.module';
import { AssistantService } from './application/assistant.service';
import { AssistantUsageStore } from './infrastructure/assistant-usage.store';
import { AssistantSettingsStore } from './infrastructure/assistant-settings.store';
import { ConversationsStore } from './infrastructure/conversations.store';
import { PendingActionsStore } from './infrastructure/pending-actions.store';
import { AssistantController } from './presentation/assistant.controller';

/**
 * AI-2 — admin AI assistant + the restaurant MCP layer. CLOUD only: it needs
 * the platform's model connection and Redis (pending changes).
 */
@Module({
  imports: [PlatformModule],
  controllers: [AssistantController],
  providers: [
    AssistantService,
    AssistantUsageStore,
    PendingActionsStore,
    ConversationsStore,
    AssistantSettingsStore,
  ],
})
export class AssistantModule {}
