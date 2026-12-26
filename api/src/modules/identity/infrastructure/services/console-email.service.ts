import { Injectable, Logger } from '@nestjs/common';
import { EmailService, VerificationEmailInput } from '../../application/ports/email.service';

/** Test/dev double — logs instead of sending. Production uses TransactionalEmailService. */
@Injectable()
export class ConsoleEmailService implements EmailService {
  private readonly logger = new Logger(ConsoleEmailService.name);

  websiteUrl(): string {
    return 'http://localhost';
  }

  async sendPasswordReset(email: string, link: string): Promise<void> {
    this.logger.log(`[DEV EMAIL] Password reset for ${email}: ${link}`);
  }

  async sendEmailVerification(input: VerificationEmailInput): Promise<void> {
    this.logger.log(`[DEV EMAIL] Verify ${input.email}: ${input.link}`);
  }
}
