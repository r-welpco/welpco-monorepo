import { PickType } from '@nestjs/swagger';
import { RegisterDto } from '../../auth/dto/register.dto';

export class CreateAdminUserDto extends PickType(RegisterDto, ['email', 'password'] as const) {}
