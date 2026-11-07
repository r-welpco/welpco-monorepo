import { Module } from '@nestjs/common';
import { NotificationModule } from '../../domains/notification/notification.module';
import { NotificationsController } from './notifications.controller';
import { DevicesController } from './devices.controller';
import { NotificationsService } from './notifications.service';

@Module({
  imports: [NotificationModule],
  controllers: [NotificationsController, DevicesController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
