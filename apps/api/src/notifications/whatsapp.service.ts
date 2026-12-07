import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type WhatsAppTemplateName =
  | 'task_assigned'
  | 'task_reminder'
  | 'task_overdue'
  | 'task_update';

export interface WhatsAppDispatchPayload {
  toPhone: string;
  template: WhatsAppTemplateName;
  taskTitle: string;
  assignedBy: string;
  deadline: string;
  status: string;
  driveUrl: string;
}

@Injectable()
export class WhatsappService {
  private readonly logger = new Logger(WhatsappService.name);

  constructor(private readonly config: ConfigService) {}

  async sendTemplateMessage(payload: WhatsAppDispatchPayload): Promise<{ externalId: string }> {
    const apiUrl = this.config.get<string>('WHATSAPP_API_URL');
    const token = this.config.get<string>('WHATSAPP_ACCESS_TOKEN');
    const phoneNumberId = this.config.get<string>('WHATSAPP_PHONE_NUMBER_ID');

    if (!apiUrl && !token) {
      this.logger.log(
        `[DEV-WHATSAPP] To=${payload.toPhone} Template=${payload.template} Task="${payload.taskTitle}" Drive=${payload.driveUrl}`,
      );
      return { externalId: `mock-wa-${Date.now()}` };
    }

    const endpoint = apiUrl ?? `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: payload.toPhone,
        type: 'template',
        template: {
          name: payload.template,
          language: { code: 'en' },
          components: [
            {
              type: 'body',
              parameters: [
                { type: 'text', text: payload.taskTitle },
                { type: 'text', text: payload.assignedBy },
                { type: 'text', text: payload.status },
                { type: 'text', text: payload.deadline },
                { type: 'text', text: payload.driveUrl },
              ],
            },
          ],
        },
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`WhatsApp API error (${response.status}): ${text}`);
    }

    const json = (await response.json().catch(() => ({}))) as {
      messages?: Array<{ id: string }>;
    };
    return { externalId: json.messages?.[0]?.id ?? `wa-${Date.now()}` };
  }
}
