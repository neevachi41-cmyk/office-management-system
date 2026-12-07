import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser, CurrentUser } from '../common/decorators/auth.decorators';
import { JwtAuthGuard } from '../common/guards/auth.guards';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@Controller()
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get('notifications')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  listNotifications(
    @CurrentUser() user: AuthenticatedUser,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('unreadOnly') unreadOnly?: string,
  ) {
    return this.notificationsService.listUserNotifications(
      user.id,
      page ? Number(page) : 1,
      limit ? Number(limit) : 30,
      unreadOnly === 'true',
    );
  }

  @Patch('notifications/:id/read')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  markRead(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.notificationsService.markAsRead(user.id, id);
  }

  @Patch('notifications/read-all')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  markAllRead(@CurrentUser() user: AuthenticatedUser) {
    return this.notificationsService.markAllAsRead(user.id);
  }

  @Get('webhooks/whatsapp')
  verifyWhatsappWebhook(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
  ) {
    const expected = process.env.WHATSAPP_VERIFY_TOKEN ?? 'oms-whatsapp-verify';
    if (mode === 'subscribe' && token === expected) {
      return challenge;
    }
    return { verified: false };
  }

  @Post('webhooks/whatsapp')
  receiveWhatsappWebhook(@Body() body: Record<string, unknown>) {
    return this.notificationsService.handleWhatsappWebhookReceipt(body);
  }
}
