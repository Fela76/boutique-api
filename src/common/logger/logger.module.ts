import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LoggerModule as PinoLoggerModule } from 'nestjs-pino';
import type { Env } from '../../config/env.validation';

/**
 * Journaux JSON (Pino). Jamais `console.log` dans le code applicatif.
 * Les en-têtes d'authentification, cookies et mots de passe sont masqués.
 */
@Module({
  imports: [
    PinoLoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const isDev = config.get('NODE_ENV', { infer: true }) === 'development';
        return {
          pinoHttp: {
            level: isDev ? 'debug' : 'info',
            redact: [
              'req.headers.authorization',
              'req.headers.cookie',
              'req.body.motDePasse',
              'req.body.nouveauMotDePasse',
              'req.body.refreshToken',
              // Récupération du mot de passe : jeton du lien, code reçu par e-mail.
              'req.body.jeton',
              'req.body.code',
            ],
            ...(isDev
              ? {
                  transport: {
                    target: 'pino-pretty',
                    options: { singleLine: true },
                  },
                }
              : {}),
          },
        };
      },
    }),
  ],
})
export class LoggerModule {}
