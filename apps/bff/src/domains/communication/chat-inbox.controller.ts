import { ArrayMaxSize, ArrayNotEmpty, IsUUID } from 'class-validator';
import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  JwtAuthGuard,
  CurrentUser,
  SignupCompletedGuard,
} from '../../common/auth';
import { CommunicationService } from './communication.service';
import { ChatInboxItemDto } from './dto/chat-inbox-item.dto';

class ReadMessagesDto {
  @ArrayNotEmpty()
  @ArrayMaxSize(100)
  @IsUUID(undefined, { each: true })
  ids!: string[];
}

interface AuthUser {
  userId: string;
  email: string;
  accountType: string;
  effectiveRole: string;
}

@ApiTags('Chat')
@Controller('chat')
@UseGuards(JwtAuthGuard, SignupCompletedGuard)
@ApiBearerAuth('JWT-auth')
export class ChatInboxController {
  constructor(private readonly communicationService: CommunicationService) {}

  @Post('read')
  async read(@CurrentUser() user: AuthUser, @Body() body: ReadMessagesDto) {
    await this.communicationService.readMessages(user.userId, body.ids);
    return { ok: true };
  }

  @Get('conversations')
  @ApiOperation({ summary: 'One conversation per customer and Welper' })
  @ApiResponse({ status: 200, type: [ChatInboxItemDto] })
  conversations(@CurrentUser() user: AuthUser) {
    return this.communicationService.listChatInbox(user.userId, user.effectiveRole, true);
  }

  @Get('inbox')
  @ApiOperation({ summary: 'Chat inbox: participant bookings with last message preview' })
  @ApiResponse({ status: 200, type: [ChatInboxItemDto] })
  async listInbox(@CurrentUser() user: AuthUser): Promise<ChatInboxItemDto[]> {
    return this.communicationService.listChatInbox(
      user.userId,
      user.effectiveRole,
    );
  }
}
