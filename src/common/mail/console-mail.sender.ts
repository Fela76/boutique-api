import { Injectable, Logger } from '@nestjs/common';
import type { IMailSender, MailMessage } from './mail.port';

/**
 * Développement et tests : rien ne part, l'e-mail (avec son code ou son lien) est écrit dans
 * les journaux. `outbox` garde les e-mails en mémoire pour que les tests y lisent le code.
 */
@Injectable()
export class ConsoleMailSender implements IMailSender {
  private readonly logger = new Logger('Mail');
  readonly outbox: MailMessage[] = [];

  send(message: MailMessage): Promise<void> {
    this.outbox.push(message);
    this.logger.log(
      `E-mail (console) à ${message.to} — ${message.subject}\n${message.text}`,
    );
    return Promise.resolve();
  }
}
