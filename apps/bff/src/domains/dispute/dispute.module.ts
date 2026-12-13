import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../../common/auth';
import { Dispute } from './entities/dispute.entity';
import { Resolution } from './entities/resolution.entity';
import { SupportTicket } from './entities/support-ticket.entity';
import { BookingRequest } from '../booking/entities/booking-request.entity';
import { DisputeService } from './dispute.service';
import { DisputeController } from './dispute.controller';
import { SupportTicketService } from './support-ticket.service';
import { SupportTicketController } from './support-ticket.controller';
import { UserReportController } from './user-report.controller';
import { UserBlockService } from '../user-management/users/user-block.service';
import { RateLimitGuard } from '../user-management/auth/guards/rate-limit.guard';
import { PaymentModule } from '../payment/payment.module';
import { AdminAuditModule } from '../user-management/admin/admin-audit.module';
import { NotificationModule } from '../notification/notification.module';
import { UserAccount } from '../user-management/entities/user-account.entity';
import { CustomerProfile } from '../profile-management/entities/customer-profile.entity';
import { WelperProfile } from '../profile-management/entities/welper-profile.entity';
import { ChatThread, Message } from '../communication/entities';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Dispute,
      Resolution,
      SupportTicket,
      BookingRequest,
      UserAccount,
      CustomerProfile,
      WelperProfile,
      ChatThread,
      Message,
    ]),
    AuthModule,
    PaymentModule,
    AdminAuditModule,
    NotificationModule,
  ],
  controllers: [DisputeController, SupportTicketController, UserReportController],
  // UserBlockService only needs the data source, so it is provided here directly.
  providers: [DisputeService, SupportTicketService, UserBlockService, RateLimitGuard],
  exports: [DisputeService, SupportTicketService],
})
export class DisputeModule {}
