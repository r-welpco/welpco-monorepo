import { ApiProperty, PickType } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { RegisterDto } from '../../auth/dto/register.dto';

export class CreateAdminUserDto extends PickType(RegisterDto, ['email', 'password'] as const) {
  @ApiProperty({ description: 'Password of the admin creating the account' })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  currentPassword!: string;
}
