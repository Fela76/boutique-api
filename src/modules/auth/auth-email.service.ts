import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { User } from '@prisma/client';
import type { Env } from '../../config/env.validation';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import { MAIL_SENDER, type IMailSender } from '../../common/mail/mail.port';
import {
  emailChangedWarningMail,
  formatMailDate,
  maskEmail,
  verificationCodeMail,
} from '../../common/mail/mail-templates';
import type { AuthenticatedUser } from '../../types/auth';
import type {
  RecoveryEmailDto,
  SetEmailDto,
  VerifyEmailDto,
} from './dto/email.dto';
import { generateCode, hashCode, sameHash } from './email-code';
import { PasswordHasher } from './password-hasher';
import {
  EMAIL_REPOSITORY,
  type IEmailRepository,
} from './repositories/email-repository.interface';

export const CODE_TTL_MINUTES = 10;
export const CODE_MAX_ATTEMPTS = 5;
const MINUTE_MS = 60_000;

/**
 * E-mail de récupération du patron : ajout, code à 6 chiffres, changement.
 * Seul un compte ADMIN peut en avoir un ; un vendeur est débloqué par le patron.
 */
@Injectable()
export class AuthEmailService {
  private readonly logger = new Logger(AuthEmailService.name);

  constructor(
    @Inject(EMAIL_REPOSITORY) private readonly repository: IEmailRepository,
    @Inject(MAIL_SENDER) private readonly mail: IMailSender,
    private readonly hasher: PasswordHasher,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async state(current: AuthenticatedUser): Promise<RecoveryEmailDto> {
    const user = await this.requireAdmin(current.userId);
    return this.stateOf(user, await this.repository.findPending(user.id));
  }

  /** Mot de passe actuel exigé ; le code part vers la NOUVELLE adresse, qui n'est active qu'une fois vérifiée. */
  async request(
    current: AuthenticatedUser,
    dto: SetEmailDto,
    now: Date = new Date(),
  ): Promise<RecoveryEmailDto> {
    const user = await this.requireAdmin(current.userId);
    if (!(await this.hasher.verify(dto.motDePasse, user.passwordHash))) {
      throw new AppException({
        code: ErrorCode.WRONG_PASSWORD,
        status: HttpStatus.FORBIDDEN,
        message: 'Mot de passe actuel incorrect.',
      });
    }
    const email = dto.email;
    if (user.email === email) return this.stateOf(user);
    const owner = await this.repository.findUserByEmail(email);
    if (owner !== null && owner.id !== user.id) throw emailUsed();

    const code = generateCode();
    await this.repository.replacePending({
      userId: user.id,
      newEmail: email,
      codeHash: this.hash(user.id, email, code),
      expiresAt: new Date(now.getTime() + CODE_TTL_MINUTES * MINUTE_MS),
    });
    const branding = await this.repository.findBranding(user.boutiqueId);
    try {
      await this.mail.send(
        verificationCodeMail(email, branding, code, CODE_TTL_MINUTES),
      );
    } catch (error) {
      await this.repository.deletePending(user.id);
      this.logger.error(`Code de vérification non envoyé : ${reason(error)}`);
      throw new AppException({
        code: ErrorCode.MAIL_UNAVAILABLE,
        status: HttpStatus.BAD_GATEWAY,
        message:
          "L'e-mail n'a pas pu partir. Vérifiez l'adresse puis réessayez dans un instant.",
      });
    }
    return this.stateOf(user, await this.repository.findPending(user.id));
  }

  async verify(
    current: AuthenticatedUser,
    dto: VerifyEmailDto,
    now: Date = new Date(),
  ): Promise<RecoveryEmailDto> {
    const user = await this.requireAdmin(current.userId);
    const pending = await this.repository.findPending(user.id);
    if (pending === null || pending.expiresAt <= now) {
      if (pending !== null) await this.repository.deletePending(user.id);
      throw new AppException({
        code: ErrorCode.EMAIL_CODE_EXPIRED,
        status: HttpStatus.GONE,
        message: 'Ce code a expiré. Demandez-en un nouveau.',
      });
    }
    const received = this.hash(user.id, pending.newEmail, dto.code);
    if (!sameHash(pending.codeHash, received)) {
      const attempts = await this.repository.addFailedAttempt(pending.id);
      if (attempts >= CODE_MAX_ATTEMPTS) {
        await this.repository.deletePending(user.id);
        throw new AppException({
          code: ErrorCode.EMAIL_CODE_TOO_MANY,
          status: HttpStatus.TOO_MANY_REQUESTS,
          message: 'Trop d’essais. Demandez un nouveau code.',
        });
      }
      throw new AppException({
        code: ErrorCode.EMAIL_CODE_INVALID,
        status: HttpStatus.BAD_REQUEST,
        message: 'Code incorrect.',
        details: { restants: CODE_MAX_ATTEMPTS - attempts },
      });
    }
    return this.confirm(user, pending.newEmail, now);
  }

  private async confirm(
    user: User,
    email: string,
    now: Date,
  ): Promise<RecoveryEmailDto> {
    const owner = await this.repository.findUserByEmail(email);
    if (owner !== null && owner.id !== user.id) throw emailUsed();
    try {
      await this.repository.confirmEmail(user, email, now);
    } catch (error) {
      if (isUniqueViolation(error)) throw emailUsed();
      throw error;
    }
    if (user.email !== null && user.emailVerifiedAt !== null) {
      await this.warnOldAddress(user, email, now);
    }
    return { email, enAttente: null, codeExpireLe: null };
  }

  /** Avertit l'ANCIENNE adresse vérifiée ; un échec d'envoi est journalisé, jamais montré. */
  private async warnOldAddress(
    user: User,
    newEmail: string,
    now: Date,
  ): Promise<void> {
    if (user.email === null) return;
    try {
      const branding = await this.repository.findBranding(user.boutiqueId);
      await this.mail.send(
        emailChangedWarningMail(
          user.email,
          branding,
          maskEmail(newEmail),
          formatMailDate(now),
        ),
      );
    } catch (error) {
      this.logger.error(
        `Avertissement de changement non envoyé : ${reason(error)}`,
      );
    }
  }

  private stateOf(
    user: User,
    pending: { newEmail: string; expiresAt: Date } | null = null,
  ): RecoveryEmailDto {
    return {
      email: user.emailVerifiedAt === null ? null : user.email,
      enAttente: pending?.newEmail ?? null,
      codeExpireLe: pending?.expiresAt.toISOString() ?? null,
    };
  }

  private async requireAdmin(userId: string): Promise<User> {
    const user = await this.repository.findUserById(userId);
    if (user === null || user.role !== 'ADMIN') {
      throw new AppException({
        code: ErrorCode.EMAIL_NOT_ALLOWED,
        status: HttpStatus.FORBIDDEN,
        message: 'Seul le patron peut enregistrer un e-mail de récupération.',
      });
    }
    return user;
  }

  private hash(userId: string, email: string, code: string): string {
    return hashCode(
      this.config.get('JWT_ACCESS_SECRET', { infer: true }),
      userId,
      email,
      code,
    );
  }
}

function emailUsed(): AppException {
  return new AppException({
    code: ErrorCode.EMAIL_ALREADY_USED,
    status: HttpStatus.CONFLICT,
    message: 'Cette adresse e-mail est déjà utilisée par un autre compte.',
  });
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : 'erreur inconnue';
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}
