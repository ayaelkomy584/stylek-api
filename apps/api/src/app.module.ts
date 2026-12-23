import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { PrismaModule } from './common/prisma/prisma.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { PermissionsGuard } from './common/guards/permissions.guard';
import { HealthModule } from './modules/health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { RbacModule } from './modules/rbac/rbac.module';
import { UsersModule } from './modules/users/users.module';
import { BusinessesModule } from './modules/businesses/businesses.module';
import { BranchesModule } from './modules/branches/branches.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { EmployeesModule } from './modules/employees/employees.module';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module';
import { DevicesModule } from './modules/devices/devices.module';
import { AuditModule } from './modules/audit/audit.module';
import { ReviewsModule } from './modules/reviews/reviews.module';
import { AccountsModule } from './modules/accounts/accounts.module';
import { DiscoveryModule } from './modules/discovery/discovery.module';
import { FavoritesModule } from './modules/favorites/favorites.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { AdsModule } from './modules/ads/ads.module';
import { ColdStartRetryInterceptor } from './common/interceptors/cold-start-retry.interceptor';
import { PublicPageModule } from './modules/public-page/public-page.module';
import { RouteContextMiddleware } from './common/middleware/route-context.middleware';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env'] }),
    PrismaModule,
    RbacModule,
    AuditModule,
    HealthModule,
    AuthModule,
    UsersModule,
    BusinessesModule,
    BranchesModule,
    CatalogModule,
    EmployeesModule,
    SubscriptionsModule,
    DevicesModule,
    ReviewsModule,
    AccountsModule,
    DiscoveryModule,
    FavoritesModule,
    BookingsModule,
    AdsModule,
    PublicPageModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_INTERCEPTOR, useClass: ColdStartRetryInterceptor },
  ],
})
export class AppModule implements NestModule {
  /**
   * Every request records its route, so a database connection retry can be
   * logged against the request that needed it rather than anonymously.
   */
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RouteContextMiddleware).forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}
