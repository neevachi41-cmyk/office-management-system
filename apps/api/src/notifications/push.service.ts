import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.module';

export interface PushDispatchPayload {
  userId: string;
  title: string;
  body: string;
  taskId?: string | null;
  driveUrl?: string;
}

@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async sendPushToUser(payload: PushDispatchPayload): Promise<{ sentCount: number }> {
    const tokens = await this.prisma.deviceToken.findMany({
      where: { userId: payload.userId, deletedAt: null },
    });

    if (tokens.length === 0) {
      return { sentCount: 0 };
    }

    const fcmServerKey = this.config.get<string>('FCM_SERVER_KEY');
    const expoTokens = tokens.filter((t) => t.token.startsWith('ExponentPushToken'));

    // Send Expo push notifications if Expo tokens exist
    if (expoTokens.length > 0) {
      const messages = expoTokens.map((t) => ({
        to: t.token,
        sound: 'default',
        title: payload.title,
        body: payload.body,
        data: {
          taskId: payload.taskId,
          driveUrl: payload.driveUrl,
          deepLink: payload.taskId ? `oms://tasks/${payload.taskId}` : 'oms://notifications',
        },
      }));

      if (process.env.NODE_ENV === 'production' || this.config.get('ENABLE_EXPO_PUSH') === 'true') {
        const res = await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(messages),
        });
        if (!res.ok) {
          throw new Error(`Expo push failed with ${res.status}`);
        }
      } else {
        this.logger.log(`[DEV-EXPO-PUSH] userId=${payload.userId} tokens=${expoTokens.length} title="${payload.title}"`);
      }
    }

    // Send FCM tokens if configured
    const nativeTokens = tokens.filter((t) => !t.token.startsWith('ExponentPushToken'));
    if (nativeTokens.length > 0) {
      if (fcmServerKey) {
        await fetch('https://fcm.googleapis.com/fcm/send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `key=${fcmServerKey}`,
          },
          body: JSON.stringify({
            registration_ids: nativeTokens.map((t) => t.token),
            notification: { title: payload.title, body: payload.body },
            data: { taskId: payload.taskId, driveUrl: payload.driveUrl },
          }),
        });
      } else {
        this.logger.log(`[DEV-FCM-PUSH] userId=${payload.userId} tokens=${nativeTokens.length} title="${payload.title}"`);
      }
    }

    return { sentCount: tokens.length };
  }
}
