import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

export interface EmailDispatchPayload {
  to: string;
  subject: string;
  taskTitle: string;
  assignedBy: string;
  deadline: string;
  status: string;
  driveUrl: string;
  appUrl: string;
  messageBody: string;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private transporter: nodemailer.Transporter | null = null;

  constructor(private readonly config: ConfigService) {
    const host = this.config.get<string>('SMTP_HOST');
    if (host) {
      this.transporter = nodemailer.createTransport({
        host,
        port: Number(this.config.get<string>('SMTP_PORT') ?? 587),
        secure: this.config.get<string>('SMTP_SECURE') === 'true',
        auth: this.config.get<string>('SMTP_USER')
          ? {
              user: this.config.get<string>('SMTP_USER'),
              pass: this.config.get<string>('SMTP_PASS'),
            }
          : undefined,
      });
    }
  }

  buildHtmlTemplate(payload: EmailDispatchPayload): string {
    return `
      <div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
        <h2 style="margin:0 0 12px;color:#0f172a;">${payload.subject}</h2>
        <p style="color:#334155;font-size:15px;line-height:1.6;">${payload.messageBody}</p>
        <div style="background:#f8fafc;padding:16px;border-radius:8px;margin:16px 0;">
          <p style="margin:4px 0;"><strong>Task:</strong> ${payload.taskTitle}</p>
          <p style="margin:4px 0;"><strong>Assigned By:</strong> ${payload.assignedBy}</p>
          <p style="margin:4px 0;"><strong>Status:</strong> ${payload.status}</p>
          <p style="margin:4px 0;"><strong>Deadline:</strong> ${payload.deadline}</p>
        </div>
        <div style="margin-top:20px;display:flex;gap:12px;">
          <a href="${payload.driveUrl}" style="background:#2563eb;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block;">
            Open Task Details (Google Drive)
          </a>
          <a href="${payload.appUrl}" style="background:#0f172a;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block;">
            Open in OMS
          </a>
        </div>
      </div>
    `;
  }

  async sendEmail(payload: EmailDispatchPayload): Promise<{ messageId: string }> {
    const html = this.buildHtmlTemplate(payload);
    if (!this.transporter) {
      this.logger.log(`[DEV-EMAIL] To=${payload.to} Subject="${payload.subject}" Drive=${payload.driveUrl}`);
      return { messageId: `dev-email-${Date.now()}` };
    }

    const from = this.config.get<string>('EMAIL_FROM') ?? 'OMS Notifications <noreply@oms.company>';
    const info = await this.transporter.sendMail({
      from,
      to: payload.to,
      subject: payload.subject,
      html,
    });
    return { messageId: info.messageId };
  }
}
