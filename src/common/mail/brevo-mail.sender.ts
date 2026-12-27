import { Injectable, Logger } from '@nestjs/common';
import type { IMailSender, MailMessage } from './mail.port';

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';
const TIMEOUT_MS = 8_000;
const RETRY_DELAY_MS = 500;

export interface BrevoOptions {
  apiKey: string;
  fromEmail: string;
  fromName: string;
}

/** API HTTP transactionnelle de Brevo : délai court, une nouvelle tentative au plus. */
@Injectable()
export class BrevoMailSender implements IMailSender {
  private readonly logger = new Logger('Mail');

  constructor(
    private readonly options: BrevoOptions,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async send(message: MailMessage): Promise<void> {
    try {
      await this.attempt(message);
    } catch (first) {
      this.logger.warn(
        `Envoi Brevo échoué, nouvelle tentative : ${reason(first)}`,
      );
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
      await this.attempt(message);
    }
  }

  private async attempt(message: MailMessage): Promise<void> {
    const response = await this.fetcher(BREVO_URL, {
      method: 'POST',
      headers: {
        'api-key': this.options.apiKey,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { email: this.options.fromEmail, name: this.options.fromName },
        to: [{ email: message.to }],
        subject: message.subject,
        textContent: message.text,
        htmlContent: message.html,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      // Seul le code HTTP est gardé : le corps de la réponse peut citer l'adresse.
      throw new Error(`Brevo a répondu ${response.status}`);
    }
  }
}

/** Le message d'une erreur, sans jamais rien de plus (ni adresse, ni clé). */
function reason(error: unknown): string {
  return error instanceof Error ? error.message : 'erreur inconnue';
}
