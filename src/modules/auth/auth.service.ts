import {
  BadRequestException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { User } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import { checkNewPassword } from '../../common/validation/password';
import { validationException } from '../../common/validation/validation-error';
import type { AuthenticatedUser } from '../../types/auth';
import type {
  AttachDeviceResponseDto,
  AuthResponseDto,
  SessionUserDto,
} from './dto/auth-response.dto';
import type { AttachDeviceDto } from './dto/attach-device.dto';
import type { ChangePasswordDto } from './dto/change-password.dto';
import type { LoginDto } from './dto/login.dto';
import { sessionUserOf, toSessionUser } from './auth-session-user';
import { DeviceRegistryService } from '../devices/device-registry.service';
import { PasswordHasher } from './password-hasher';
import {
  AUTH_REPOSITORY,
  type IAuthRepository,
} from './repositories/auth-repository.interface';
import { TokenService } from './token.service';

/** Après 5 échecs, le compte est bloqué 10 minutes (CPT-02). */
export const MAX_FAILED_LOGINS = 5;
export const LOCK_DURATION_MS = 10 * 60 * 1000;

const INVALID_CREDENTIALS = 'Identifiant ou mot de passe incorrect.';
const SESSION_EXPIRED = 'Session expirée. Reconnectez-vous.';
/** Un jeton remplacé il y a moins de 20 s qui revient est une course entre deux requêtes, pas un vol. */
const RACE_GRACE_MS = 20_000;
const ACCOUNT_DISABLED_MESSAGE =
  'Votre compte est désactivé. Contactez l’administrateur de la boutique.';

@Injectable()
export class AuthService {
  constructor(
    @Inject(AUTH_REPOSITORY) private readonly repository: IAuthRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly devices: DeviceRegistryService,
  ) {}

  async login(dto: LoginDto, now: Date = new Date()): Promise<AuthResponseDto> {
    const user = await this.repository.findUserByIdentifiant(dto.identifiant);
    if (user === null) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    if (!user.actif) {
      // Le statut du compte n'est dit qu'à qui connaît le mot de passe : pas de fuite à un inconnu.
      if (await this.hasher.verify(dto.motDePasse, user.passwordHash)) {
        throw this.accountDisabled(HttpStatus.FORBIDDEN);
      }
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    this.assertNotLocked(user, now);

    const valid = await this.hasher.verify(dto.motDePasse, user.passwordHash);
    if (!valid) {
      await this.registerFailure(user, now);
    }
    if (user.echecsConnexion > 0 || user.bloqueJusqua !== null) {
      await this.repository.resetFailedLogins(user.id);
    }

    const deviceId = await this.deviceForLogin(user, dto);
    return this.openSession(user, deviceId, now);
  }

  /**
   * Rotation : chaque renouvellement remplace le jeton. Un ancien jeton déjà
   * utilisé qui revient est le signe d'un vol : la session est révoquée.
   */
  async refresh(
    refreshToken: string,
    now: Date = new Date(),
  ): Promise<AuthResponseDto> {
    const sessionId = this.tokens.sessionIdOf(refreshToken);
    const session =
      sessionId === null ? null : await this.repository.findSession(sessionId);
    if (
      session === null ||
      session.revoqueAt !== null ||
      session.expireAt <= now
    ) {
      throw new UnauthorizedException(SESSION_EXPIRED);
    }
    if (!this.tokens.matches(refreshToken, session.refreshHash)) {
      // Deux onglets ou deux requêtes parallèles qui renouvellent en même temps : le
      // perdant présente le jeton que le gagnant vient de remplacer. C'est une course, pas
      // un vol : il est refusé, mais la session du gagnant reste ouverte.
      const sinceRotation = Math.abs(
        now.getTime() - session.dernierUsageAt.getTime(),
      );
      if (sinceRotation >= RACE_GRACE_MS) {
        await this.repository.revokeSession(session.id);
      }
      throw new UnauthorizedException(SESSION_EXPIRED);
    }

    const user = await this.repository.findUserById(session.userId);
    if (user === null || !user.actif) {
      await this.repository.revokeSession(session.id);
      throw new UnauthorizedException(SESSION_EXPIRED);
    }

    await this.assertDeviceStillActive(session.id, session.deviceId);
    const nextToken = this.tokens.createRefreshToken(session.id);
    const expireAt = this.tokens.refreshExpiry(now);
    const rotated = await this.repository.rotateSession(
      session.id,
      session.refreshHash,
      this.tokens.hashRefreshToken(nextToken),
      expireAt,
    );
    if (!rotated) {
      throw new UnauthorizedException(SESSION_EXPIRED);
    }
    return this.buildResponse(
      user,
      session.id,
      session.deviceId,
      nextToken,
      expireAt,
    );
  }

  async logout(current: AuthenticatedUser): Promise<void> {
    await this.repository.revokeSession(current.sessionId);
  }

  /** Change le mot de passe, ferme toutes les sessions et en ouvre une neuve. */
  async changePassword(
    current: AuthenticatedUser,
    dto: ChangePasswordDto,
  ): Promise<AuthResponseDto> {
    const user = await this.requireActiveUser(current.userId);
    const valid = await this.hasher.verify(
      dto.motDePasseActuel,
      user.passwordHash,
    );
    if (!valid) {
      throw new UnauthorizedException('Mot de passe actuel incorrect.');
    }
    // Sinon un mot de passe provisoire « changé » en lui-même reste connu de l'administrateur (CPT-04).
    if (dto.nouveauMotDePasse === dto.motDePasseActuel) {
      throw new BadRequestException(
        'Le nouveau mot de passe doit être différent de l’actuel.',
      );
    }
    const weak = checkNewPassword(dto.nouveauMotDePasse, user.identifiant);
    if (weak !== null) {
      throw validationException([{ field: 'nouveauMotDePasse', code: weak }]);
    }
    const passwordHash = await this.hasher.hash(dto.nouveauMotDePasse);
    await this.repository.updatePassword(user.id, passwordHash);
    await this.repository.revokeAllSessions(user.id);
    return this.openSession(
      { ...user, passwordHash, doitChangerMdp: false },
      current.deviceId,
    );
  }

  async me(current: AuthenticatedUser): Promise<SessionUserDto> {
    const user = await this.requireActiveUser(current.userId);
    return sessionUserOf(this.repository, user, current.deviceId);
  }

  /**
   * L'appareil de la connexion : celui de l'installation (créé s'il est nouveau, refusé s'il est
   * retiré), sinon l'appareil enregistré donné à la main. Sans rien : pas d'appareil.
   */
  private async deviceForLogin(
    user: User,
    dto: LoginDto,
  ): Promise<string | null> {
    if (dto.installationId !== undefined) {
      const device = await this.devices.resolve(
        user.boutiqueId,
        dto.installationId,
        user.nom,
      );
      return device.id;
    }
    if (dto.deviceId === undefined) return null;
    const device = await this.repository.findActiveDevice(
      dto.deviceId,
      user.boutiqueId,
    );
    if (device === null) {
      throw new AppException({
        code: ErrorCode.DEVICE_NOT_REGISTERED,
        status: HttpStatus.FORBIDDEN,
        message: "Cet appareil n'est pas enregistré pour la boutique.",
      });
    }
    return device.id;
  }

  /**
   * Relie la session en cours à l'appareil de cette installation : pour qui était déjà connecté
   * avant l'arrivée des appareils. La session, le jeton de renouvellement et la file d'attente de
   * l'appareil ne changent pas ; seul le jeton d'accès est refait.
   */
  async attachDevice(
    current: AuthenticatedUser,
    dto: AttachDeviceDto,
  ): Promise<AttachDeviceResponseDto> {
    const user = await this.requireActiveUser(current.userId);
    const device = await this.devices.resolve(
      user.boutiqueId,
      dto.installationId,
      user.nom,
    );
    await this.repository.setSessionDevice(current.sessionId, device.id);
    const accessToken = await this.tokens.signAccessToken({
      sub: user.id,
      sid: current.sessionId,
      bid: user.boutiqueId,
      role: user.role,
      did: device.id,
      pwc: user.doitChangerMdp,
    });
    return {
      accessToken,
      accessTokenExpiresIn: this.tokens.accessTtlSeconds,
      user: toSessionUser(user, device.id, device.code),
    };
  }

  /** Un appareil retiré ne renouvelle plus sa session : elle est fermée et la connexion dira pourquoi. */
  private async assertDeviceStillActive(
    sessionId: string,
    deviceId: string | null,
  ): Promise<void> {
    if (deviceId === null) return;
    const device = await this.repository.findDevice(deviceId);
    if (device !== null && device.actif) return;
    await this.repository.revokeSession(sessionId);
    throw new AppException({
      code: ErrorCode.DEVICE_REVOKED,
      status: HttpStatus.UNAUTHORIZED,
      message:
        "Cet appareil a été retiré par l'administrateur. Reconnexion impossible tant qu'il n'est pas réactivé.",
    });
  }

  private accountDisabled(status: HttpStatus): AppException {
    return new AppException({
      code: ErrorCode.ACCOUNT_DISABLED,
      status,
      message: ACCOUNT_DISABLED_MESSAGE,
    });
  }

  private assertNotLocked(user: User, now: Date): void {
    if (user.bloqueJusqua !== null && user.bloqueJusqua > now) {
      const retryAfter = Math.ceil(
        (user.bloqueJusqua.getTime() - now.getTime()) / 1000,
      );
      throw new AppException({
        code: ErrorCode.LOGIN_TEMPORARILY_LOCKED,
        status: HttpStatus.TOO_MANY_REQUESTS,
        message: `Trop d'essais. Réessayez dans ${Math.ceil(retryAfter / 60)} minute(s).`,
        details: { retryAfter },
      });
    }
  }

  private async registerFailure(user: User, now: Date): Promise<never> {
    const echecs = user.echecsConnexion + 1;
    if (echecs >= MAX_FAILED_LOGINS) {
      const bloqueJusqua = new Date(now.getTime() + LOCK_DURATION_MS);
      await this.repository.recordFailedLogin(user.id, 0, bloqueJusqua);
      this.assertNotLocked({ ...user, bloqueJusqua }, now);
    }
    await this.repository.recordFailedLogin(user.id, echecs, null);
    throw new UnauthorizedException(INVALID_CREDENTIALS);
  }

  private async requireActiveUser(userId: string): Promise<User> {
    const user = await this.repository.findUserById(userId);
    if (user !== null && !user.actif) {
      // Désactivé pendant la session : l'interface prévient, puis déconnecte.
      throw this.accountDisabled(HttpStatus.UNAUTHORIZED);
    }
    if (user === null) {
      throw new UnauthorizedException(SESSION_EXPIRED);
    }
    return user;
  }

  private async openSession(
    user: User,
    deviceId: string | null,
    now: Date = new Date(),
  ): Promise<AuthResponseDto> {
    const sessionId = randomUUID();
    const refreshToken = this.tokens.createRefreshToken(sessionId);
    const expireAt = this.tokens.refreshExpiry(now);
    await this.repository.createSession({
      id: sessionId,
      userId: user.id,
      deviceId,
      refreshHash: this.tokens.hashRefreshToken(refreshToken),
      expireAt,
    });
    // Un navigateur n'a qu'une session : la reconnexion remplace l'ancienne au lieu de s'empiler.
    if (deviceId !== null) {
      await this.repository.revokeOtherSessions(user.id, sessionId, deviceId);
    }
    return this.buildResponse(
      user,
      sessionId,
      deviceId,
      refreshToken,
      expireAt,
    );
  }

  private async buildResponse(
    user: User,
    sessionId: string,
    deviceId: string | null,
    refreshToken: string,
    expireAt: Date,
  ): Promise<AuthResponseDto> {
    const accessToken = await this.tokens.signAccessToken({
      sub: user.id,
      sid: sessionId,
      bid: user.boutiqueId,
      role: user.role,
      did: deviceId,
      pwc: user.doitChangerMdp,
    });
    return {
      accessToken,
      accessTokenExpiresIn: this.tokens.accessTtlSeconds,
      refreshToken,
      refreshTokenExpiresAt: expireAt.toISOString(),
      user: await sessionUserOf(this.repository, user, deviceId),
    };
  }
}
