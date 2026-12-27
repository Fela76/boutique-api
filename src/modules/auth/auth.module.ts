import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import type { Env } from '../../config/env.validation';
import { ImagesModule } from '../../common/images/images.module';
import { DevicesModule } from '../devices/devices.module';
import { AuthController } from './auth.controller';
import { AuthEmailService } from './auth-email.service';
import { PasswordRecoveryController } from './password-recovery.controller';
import { PasswordRecoveryService } from './password-recovery.service';
import { AuthProfileService } from './auth-profile.service';
import { ProfileController } from './profile.controller';
import { AuthService } from './auth.service';
import { PasswordHasher } from './password-hasher';
import { AUTH_REPOSITORY } from './repositories/auth-repository.interface';
import { EMAIL_REPOSITORY } from './repositories/email-repository.interface';
import { PrismaAuthRepository } from './repositories/prisma-auth.repository';
import { PrismaEmailRepository } from './repositories/prisma-email.repository';
import { PrismaRecoveryRepository } from './repositories/prisma-recovery.repository';
import { RECOVERY_REPOSITORY } from './repositories/recovery-repository.interface';
import { JwtStrategy } from './strategies/jwt.strategy';
import { TokenService } from './token.service';

@Module({
  imports: [
    PassportModule,
    ImagesModule,
    DevicesModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        secret: config.get('JWT_ACCESS_SECRET', { infer: true }),
      }),
    }),
  ],
  controllers: [AuthController, ProfileController, PasswordRecoveryController],
  providers: [
    AuthService,
    AuthProfileService,
    AuthEmailService,
    PasswordRecoveryService,
    TokenService,
    PasswordHasher,
    JwtStrategy,
    { provide: AUTH_REPOSITORY, useClass: PrismaAuthRepository },
    { provide: EMAIL_REPOSITORY, useClass: PrismaEmailRepository },
    { provide: RECOVERY_REPOSITORY, useClass: PrismaRecoveryRepository },
  ],
  exports: [PasswordHasher, AUTH_REPOSITORY],
})
export class AuthModule {}
