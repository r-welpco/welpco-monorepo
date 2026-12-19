import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WelperProfile } from '../profile-management/entities/welper-profile.entity';
import { ServiceOffering } from '../profile-management/entities/service-offering.entity';
import { UserAccount } from '../user-management/entities/user-account.entity';
import { ProfileManagementDomainModule } from '../profile-management/profile-management.module';
import { ContentManagementDomainModule } from '../content-management/content-management.module';
import { GeocodeModule } from '../geocode/geocode.module';
import { SafetyVerificationModule } from '../safety-verification/safety-verification.module';
import { ReviewModule } from '../review/review.module';
import { RateLimitGuard } from '../user-management/auth/guards/rate-limit.guard';
import { ServiceDiscoveryController } from './service-discovery.controller';
import { ServiceDiscoveryService } from './service-discovery.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([WelperProfile, ServiceOffering, UserAccount]),
    ProfileManagementDomainModule,
    ContentManagementDomainModule,
    GeocodeModule,
    SafetyVerificationModule,
    ReviewModule,
  ],
  controllers: [ServiceDiscoveryController],
  providers: [ServiceDiscoveryService, RateLimitGuard],
})
export class ServiceDiscoveryModule {}
