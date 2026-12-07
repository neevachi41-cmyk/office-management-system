import { Global, Module } from '@nestjs/common';
import { EmailService } from './email.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { PushService } from './push.service';
import { WhatsappService } from './whatsapp.service';

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, EmailService, WhatsappService, PushService],
  exports: [NotificationsService, EmailService, WhatsappService, PushService],
})
export class NotificationsModule {}
