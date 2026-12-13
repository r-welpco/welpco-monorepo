import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class UpdateUserDto {
  @ApiProperty({ required: false, description: 'New email address. It replaces the current one only after the code sent to it is confirmed.' })
  @IsOptional()
  @IsEmail({}, { message: 'Invalid email format' })
  email?: string;

  @ApiProperty({ required: false, description: 'Current password. Required when the email changes.' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  currentPassword?: string;
}

export class ConfirmEmailChangeDto {
  @ApiProperty({ description: 'The 6-digit code sent to the new address', example: '123456' })
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Enter the 6-digit code' })
  code!: string;
}
