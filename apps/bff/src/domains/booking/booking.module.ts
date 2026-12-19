import { BookingRescheduleService } from './booking-reschedule.service';
import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../../common/auth';
import { BookingRequest } from './entities/booking-request.entity';
import { BookingServiceReceipt } from './entities/booking-service-receipt.entity';
import { CalendarSubscriptionController } from './calendar-subscription.controller';
import { CalendarSubscriptionService } from './calendar-subscription.service';
import { RequestExpiryController } from './request-expiry.controller';
import { BookingController } from './booking.controller';
import { BookingService } from './booking.service';
import { BookingReminderService } from './booking-reminder.service';
import { BookingSeries } from './entities/booking-series.entity';
import { BookingSeriesController } from './booking-series.controller';
import { BookingSeriesService } from './booking-series.service';
import { BookingSeriesScheduler } from './booking-series.scheduler';
import { ServiceOfferingModule } from '../profile-management/service-offering/service-offering.module';
import { ServiceQuestionsModule } from '../content-management/service-questions/service-questions.module';
import { AvailabilityModule } from '../profile-management/availability/availability.module';
import { NotificationModule } from '../notification/notification.module';
import { PaymentModule } from '../payment/payment.module';
import { CustomerProfileModule } from '../profile-management/customer-profile/customer-profile.module';
import { WelperProfileModule } from '../profile-management/welper-profile/welper-profile.module';
import { UsersModule } from '../user-management/users/users.module';
import { EmailVerifiedGuardModule } from '../../common/guards/email-verified.guard.module';
import { SafetyVerificationModule } from '../safety-verification/safety-verification.module';
import { JobPostingModule } from '../job-posting/job-posting.module';
import { RateLimitGuard } from '../user-management/auth/guards/rate-limit.guard';
import { PromotionsModule } from '../promotions/promotions.module';

@Module({
  imports: [
    PromotionsModule,
    TypeOrmModule.forFeature([BookingRequest, BookingServiceReceipt, BookingSeries]),
    AuthModule,
    ServiceOfferingModule,
    ServiceQuestionsModule,
    AvailabilityModule,
    NotificationModule,
    PaymentModule,
    CustomerProfileModule,
    WelperProfileModule,
    UsersModule,
    EmailVerifiedGuardModule,
    SafetyVerificationModule,
    forwardRef(() => JobPostingModule),
  ],
  controllers: [RequestExpiryController, CalendarSubscriptionController, BookingController, BookingSeriesController],
  providers: [BookingRescheduleService, CalendarSubscriptionService, BookingService, BookingReminderService, BookingSeriesService, BookingSeriesScheduler, RateLimitGuard],
  exports: [BookingService],
})
export class BookingModule {}
