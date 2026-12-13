import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersService } from './users.service';
import { AccountDeletionService } from './account-deletion.service';
import { AccountDeletionScheduler } from './account-deletion.scheduler';
import { UserBlockService } from './user-block.service';
import { UserAccount } from '../entities';
import { EventsModule } from '../events/events.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserAccount]),
    forwardRef(() => EventsModule),
  ],
  // No controllers: `/users/me` is served by `modules/users` (BFF), which
  // returns an allow-listed DTO instead of the raw entity.
  providers: [UsersService, AccountDeletionService, AccountDeletionScheduler, UserBlockService],
  exports: [UsersService, AccountDeletionService, UserBlockService],
})
export class UsersModule {}

