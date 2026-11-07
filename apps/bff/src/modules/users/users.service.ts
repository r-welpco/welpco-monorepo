import { Injectable } from '@nestjs/common';
import { UsersService as DomainUsersService } from '../../domains/user-management/users/users.service';
import { UpdateUserDto } from '../../domains/user-management/users/dto/update-user.dto';
import {
  UserResponseDto,
  toUserResponse,
} from '../../domains/user-management/users/dto/user-response.dto';

@Injectable()
export class UsersService {
  constructor(
    private readonly domainUsersService: DomainUsersService,
  ) {}

  async findById(userId: string): Promise<UserResponseDto> {
    return toUserResponse(await this.domainUsersService.findById(userId));
  }

  async updateAccount(
    userId: string,
    updateDto: UpdateUserDto,
  ): Promise<UserResponseDto> {
    return toUserResponse(
      await this.domainUsersService.updateAccount(userId, updateDto),
    );
  }

  async deactivateAccount(userId: string): Promise<void> {
    await this.domainUsersService.deleteAccount(userId);
  }
}
