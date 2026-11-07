import { Module } from '@nestjs/common';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { UserManagementDomainModule } from '../../domains/user-management/user-management.module';
import { EmailVerifiedGuardModule } from '../../common/guards/email-verified.guard.module';

@Module({
  imports: [
    UserManagementDomainModule,
    EmailVerifiedGuardModule,
  ],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
