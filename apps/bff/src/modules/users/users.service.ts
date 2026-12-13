import { Injectable } from '@nestjs/common';
import { UsersService as DomainUsersService } from '../../domains/user-management/users/users.service';
import { EmailVerificationService } from '../../domains/user-management/auth/email-verification.service';
import { UpdateUserDto } from '../../domains/user-management/users/dto/update-user.dto';
import {
  UserResponseDto,
  toUserResponse,
} from '../../domains/user-management/users/dto/user-response.dto';

@Injectable()
export class UsersService {
  constructor(
    private readonly domainUsersService: DomainUsersService,
    private readonly emailVerificationService: EmailVerificationService,
  ) {}

  async findById(userId: string): Promise<UserResponseDto> {
    return toUserResponse(await this.domainUsersService.findById(userId));
  }

  async updateAccount(
    userId: string,
    updateDto: UpdateUserDto,
  ): Promise<UserResponseDto> {
    // The only editable field is the email, and it is never swapped here: the
    // new address waits until `confirmEmailChange` receives its code.
    if (!updateDto.email) {
      return this.findById(userId);
    }
    return toUserResponse(
      await this.emailVerificationService.requestEmailChange(
        userId,
        updateDto.email,
        updateDto.currentPassword,
      ),
    );
  }

  async confirmEmailChange(userId: string, code: string): Promise<UserResponseDto> {
    return toUserResponse(
      await this.emailVerificationService.confirmEmailChange(userId, code),
    );
  }

  async deactivateAccount(userId: string): Promise<void> {
    await this.domainUsersService.deleteAccount(userId);
  }
}
