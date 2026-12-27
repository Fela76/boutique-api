import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.validation';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import { MAIL_SENDER, type IMailSender } from '../../common/mail/mail.port';
import {
  formatMailDate,
  passwordChangedMail,
  resetLinkMail,
} from '../../common/mail/mail-templates';
import { checkNewPassword } from '../../common/validation/password';
import { validationException } from '../../common/validation/validation-error';
import type { ResetPasswordDto } from './dto/recovery.dto';
import { PasswordHasher } from './password-hasher';
import { generateResetToken, hashResetToken } from './reset-token';
import {
  RECOVERY_REPOSITORY,
  type IRecoveryRepository,
  type TokenWithUser,
} from './repositories/recovery-repository.interface';
import { sameHash } from './email-code';

export const RESET_LINK_MINUTES = 30;
const MINUTE_MS = 60_000;

/** Réponse unique de « mot de passe oublié », quel que soit le compte. */
export const FORGOT_MESSAGE =
  'Si un compte correspond, un e-mail vient d’être envoyé. Pensez à regarder dans les spams.';

/**
 * Mot de passe oublié du PATRON : un lien à usage unique, envoyé à son e-mail vérifié.
 * Les vendeurs ne passent jamais par là : le patron les débloque.
 */
@Injectable()
export class PasswordRecoveryService {
  private readonly logger = new Logger(PasswordRecoveryService.name);
  private readonly inflight = new Set<Promise<void>>();

  constructor(
    @Inject(RECOVERY_REPOSITORY)
    private readonly repository: IRecoveryRepository,
    @Inject(MAIL_SENDER) private readonly mail: IMailSender,
    private readonly hasher: PasswordHasher,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /**
   * Répond tout de suite : la recherche du compte et l'envoi se font APRÈS la réponse, pour que
   * le temps de réponse ne dise rien du compte. Une erreur d'envoi est journalisée sans jeton.
   */
  requestReset(lookup: string, now: Date = new Date()): void {
    const job: Promise<void> = new Promise<void>((resolve) =>
      setImmediate(resolve),
    )
      .then(() => this.process(lookup, now))
      .catch((error: unknown) => {
        this.logger.error(
          `Lien de réinitialisation non envoyé : ${reason(error)}`,
        );
      })
      .finally(() => {
        this.inflight.delete(job);
      });
    this.inflight.add(job);
  }

  /** Attend les envois en cours (tests, arrêt propre). */
  async whenIdle(): Promise<void> {
    await Promise.all([...this.inflight]);
  }

  /** Dit si le lien est encore bon, sans le consommer. */
  async check(jeton: string, now: Date = new Date()): Promise<void> {
    await this.requireValid(jeton, now);
  }

  async reset(dto: ResetPasswordDto, now: Date = new Date()): Promise<void> {
    const token = await this.requireValid(dto.jeton, now);
    const weak = checkNewPassword(
      dto.nouveauMotDePasse,
      token.user.identifiant,
    );
    if (weak !== null) {
      throw validationException([{ field: 'nouveauMotDePasse', code: weak }]);
    }
    const passwordHash = await this.hasher.hash(dto.nouveauMotDePasse);
    const done = await this.repository.resetPassword({
      token,
      passwordHash,
      now,
    });
    if (!done) throw linkInvalid();
    await this.confirm(token, now);
  }

  private async process(lookup: string, now: Date): Promise<void> {
    const user = await this.repository.findByLookup(lookup);
    if (
      user === null ||
      user.role !== 'ADMIN' ||
      !user.actif ||
      user.email === null ||
      user.emailVerifiedAt === null
    ) {
      return;
    }
    const token = generateResetToken();
    await this.repository.replaceToken({
      userId: user.id,
      tokenHash: hashResetToken(token),
      expiresAt: new Date(now.getTime() + RESET_LINK_MINUTES * MINUTE_MS),
    });
    const base = this.config.get('WEB_URL', { infer: true });
    // Le jeton est dans le fragment (#) : le navigateur ne l'envoie jamais au serveur.
    const url = `${base}/reinitialiser-mot-de-passe#jeton=${token}`;
    const branding = await this.repository.findBranding(user.boutiqueId);
    await this.mail.send(
      resetLinkMail(user.email, branding, url, RESET_LINK_MINUTES),
    );
  }

  private async requireValid(jeton: string, now: Date): Promise<TokenWithUser> {
    const hash = hashResetToken(jeton);
    const token = await this.repository.findToken(hash);
    if (
      token === null ||
      !sameHash(token.tokenHash, hash) ||
      token.usedAt !== null ||
      token.expiresAt <= now ||
      !token.user.actif ||
      token.user.role !== 'ADMIN'
    ) {
      throw linkInvalid();
    }
    return token;
  }

  /** E-mail de confirmation : jamais bloquant, le mot de passe est déjà changé. */
  private async confirm(token: TokenWithUser, now: Date): Promise<void> {
    const to = token.user.email;
    if (to === null) return;
    try {
      const branding = await this.repository.findBranding(
        token.user.boutiqueId,
      );
      await this.mail.send(
        passwordChangedMail(to, branding, formatMailDate(now)),
      );
    } catch (error) {
      this.logger.error(
        `Confirmation de changement non envoyée : ${reason(error)}`,
      );
    }
  }
}

function linkInvalid(): AppException {
  return new AppException({
    code: ErrorCode.RESET_LINK_INVALID,
    status: HttpStatus.GONE,
    message: 'Ce lien a expiré ou a déjà servi. Recevez un nouveau lien.',
  });
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : 'erreur inconnue';
}
