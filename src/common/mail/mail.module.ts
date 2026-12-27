import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.validation';
import { BrevoMailSender } from './brevo-mail.sender';
import { ConsoleMailSender } from './console-mail.sender';
import { MAIL_SENDER } from './mail.port';

/** Choisit l'adaptateur d'envoi d'après `MAIL_PROVIDER` ; le reste de l'API ne voit que le port. */
@Global()
@Module({
  providers: [
    {
      provide: MAIL_SENDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        if (config.get('MAIL_PROVIDER', { infer: true }) === 'brevo') {
          return new BrevoMailSender({
            apiKey: config.get('BREVO_API_KEY', { infer: true }),
            fromEmail: config.get('MAIL_FROM_EMAIL', { infer: true }),
            fromName: config.get('MAIL_FROM_NAME', { infer: true }),
          });
        }
        return new ConsoleMailSender();
      },
    },
  ],
  exports: [MAIL_SENDER],
})
export class MailModule {}
