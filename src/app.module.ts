import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { PermissionGuard } from './common/guards/permission.guard';
import { SessionActiveGuard } from './common/guards/session-active.guard';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';
import { LoggerModule } from './common/logger/logger.module';
import { MailModule } from './common/mail/mail.module';
import { validateEnv, type Env } from './config/env.validation';
import { AnomaliesModule } from './modules/anomalies/anomalies.module';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module';
import { AuthModule } from './modules/auth/auth.module';
import { BoutiqueModule } from './modules/boutique/boutique.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { DeletionModule } from './modules/deletion/deletion.module';
import { CustomersModule } from './modules/customers/customers.module';
import { DevicesModule } from './modules/devices/devices.module';
import { ExpensesModule } from './modules/expenses/expenses.module';
import { HealthModule } from './modules/health/health.module';
import { InventoriesModule } from './modules/inventories/inventories.module';
import { ProductsModule } from './modules/products/products.module';
import { PurchasesModule } from './modules/purchases/purchases.module';
import { QuickAddModule } from './modules/quick-add/quick-add.module';
import { ReportsModule } from './modules/reports/reports.module';
import { SalesModule } from './modules/sales/sales.module';
import { StockModule } from './modules/stock/stock.module';
import { SuppliersModule } from './modules/suppliers/suppliers.module';
import { SyncModule } from './modules/sync/sync.module';
import { UnitsModule } from './modules/units/units.module';
import { UsersModule } from './modules/users/users.module';
import { PrismaModule } from './prisma/prisma.module';
import {
  FORGOT_LIMIT_PER_IP_PER_HOUR,
  HOUR_MS,
  isLoginRequest,
  LOGIN_LIMIT_PER_IP,
  pathEndsWith,
  RESET_LIMIT_PER_IP_PER_HOUR,
  userOrIpTracker,
} from './common/throttling/trackers';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    LoggerModule,
    MailModule,
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => [
        {
          ttl: config.get('THROTTLE_TTL_MS', { infer: true }),
          limit: config.get('THROTTLE_LIMIT', { infer: true }),
          getTracker: userOrIpTracker(
            config.get('JWT_ACCESS_SECRET', { infer: true }),
          ),
        },
        {
          name: 'loginIp',
          ttl: 60_000,
          limit: LOGIN_LIMIT_PER_IP,
          skipIf: (context) => !isLoginRequest(context),
        },
        {
          name: 'forgotIp',
          ttl: HOUR_MS,
          limit: FORGOT_LIMIT_PER_IP_PER_HOUR,
          skipIf: (context) => !pathEndsWith(context, '/auth/forgot-password'),
        },
        {
          name: 'resetIp',
          ttl: HOUR_MS,
          limit: RESET_LIMIT_PER_IP_PER_HOUR,
          skipIf: (context) => !pathEndsWith(context, '/auth/reset-password'),
        },
      ],
    }),
    EventEmitterModule.forRoot(),
    PrismaModule,
    // Implémentés (étape 1)
    HealthModule,
    AuthModule,
    UsersModule,
    DevicesModule,
    BoutiqueModule,
    // Coquilles : à implémenter dans l'ordre de docs/roadmap.md
    UnitsModule,
    CategoriesModule,
    DeletionModule,
    ProductsModule,
    StockModule,
    InventoriesModule,
    SuppliersModule,
    PurchasesModule,
    QuickAddModule,
    SalesModule,
    CustomersModule,
    ExpensesModule,
    ReportsModule,
    SyncModule,
    AnomaliesModule,
    AuditLogsModule,
  ],
  providers: [
    // Ordre volontaire : limitation, authentification, session encore ouverte, puis permissions.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: SessionActiveGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
