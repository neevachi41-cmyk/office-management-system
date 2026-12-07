import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Role } from '@prisma/client';
import { z } from 'zod';
import { AuditService } from '../audit/audit.module';
import { AuthenticatedUser, CurrentUser } from '../common/decorators/auth.decorators';
import { JwtAuthGuard } from '../common/guards/auth.guards';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { PrismaService } from '../prisma/prisma.module';

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip',
]);
const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

const createPresignSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().min(3).max(120),
  size: z.number().int().min(1).max(MAX_FILE_SIZE_BYTES),
});

const confirmAttachmentSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().min(3).max(120),
  size: z.number().int().min(1).max(MAX_FILE_SIZE_BYTES),
  fileUrl: z.string().url(),
});

@Injectable()
export class AttachmentsService {
  private readonly s3: S3Client | null = null;
  private readonly bucket: string;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {
    this.bucket = this.config.get<string>('S3_BUCKET') ?? 'oms-attachments';
    const endpoint = this.config.get<string>('S3_ENDPOINT');
    const accessKeyId = this.config.get<string>('S3_ACCESS_KEY');
    const secretAccessKey = this.config.get<string>('S3_SECRET_KEY');

    if (accessKeyId && secretAccessKey) {
      this.s3 = new S3Client({
        region: this.config.get<string>('S3_REGION') ?? 'us-east-1',
        ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
        credentials: { accessKeyId, secretAccessKey },
      });
    }
  }

  private async verifyTaskAccess(actor: AuthenticatedUser, taskId: string) {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, companyId: actor.companyId, deletedAt: null },
      include: { assignee: { select: { parentId: true } } },
    });
    if (!task) {
      throw new NotFoundException({ code: 'TASK_NOT_FOUND', message: 'Task not found' });
    }
    if (actor.role === Role.INTERN && task.assignedTo !== actor.id) {
      throw new ForbiddenException({ code: 'FORBIDDEN_TASK', message: 'Access denied' });
    }
    if (
      actor.role === Role.EMPLOYEE &&
      task.assignedTo !== actor.id &&
      task.createdBy !== actor.id &&
      task.assignee.parentId !== actor.id
    ) {
      throw new ForbiddenException({ code: 'FORBIDDEN_TASK', message: 'Access denied' });
    }
    return task;
  }

  async getUploadUrl(
    actor: AuthenticatedUser,
    taskId: string,
    input: z.infer<typeof createPresignSchema>,
  ) {
    await this.verifyTaskAccess(actor, taskId);

    if (!ALLOWED_MIME_TYPES.has(input.mimeType)) {
      throw new BadRequestException({
        code: 'UNSUPPORTED_FILE_TYPE',
        message: `MIME type ${input.mimeType} is not allowed`,
      });
    }

    const safeName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const key = `${actor.companyId}/tasks/${taskId}/${Date.now()}-${safeName}`;

    if (this.s3) {
      const command = new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ContentType: input.mimeType,
        ContentLength: input.size,
      });
      const uploadUrl = await getSignedUrl(this.s3, command, { expiresIn: 300 });
      const fileUrl = `s3://${this.bucket}/${key}`;
      return { uploadUrl, fileUrl, key, expiresIn: 300 };
    }

    // Local dev fallback when S3 credentials are not configured
    return {
      uploadUrl: `${this.config.get('API_PUBLIC_URL') ?? 'http://localhost:4000'}/api/v1/mock-s3/${key}`,
      fileUrl: `https://storage.local/${this.bucket}/${key}`,
      key,
      expiresIn: 300,
    };
  }

  async attachFile(
    actor: AuthenticatedUser,
    taskId: string,
    input: z.infer<typeof confirmAttachmentSchema>,
    ipAddress?: string,
  ) {
    await this.verifyTaskAccess(actor, taskId);

    if (!ALLOWED_MIME_TYPES.has(input.mimeType)) {
      throw new BadRequestException({
        code: 'UNSUPPORTED_FILE_TYPE',
        message: `MIME type ${input.mimeType} is not allowed`,
      });
    }

    const attachment = await this.prisma.attachment.create({
      data: {
        taskId,
        uploadedBy: actor.id,
        fileName: input.fileName,
        mimeType: input.mimeType,
        size: input.size,
        fileUrl: input.fileUrl,
      },
    });

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      action: 'ATTACHMENT_ADDED',
      entityType: 'TASK',
      entityId: taskId,
      after: { attachmentId: attachment.id, fileName: attachment.fileName },
      ipAddress,
    });

    return attachment;
  }

  async getDownloadUrl(actor: AuthenticatedUser, taskId: string, attachmentId: string) {
    await this.verifyTaskAccess(actor, taskId);
    const attachment = await this.prisma.attachment.findFirst({
      where: { id: attachmentId, taskId, deletedAt: null },
    });
    if (!attachment) {
      throw new NotFoundException({ code: 'ATTACHMENT_NOT_FOUND', message: 'Attachment not found' });
    }

    if (this.s3 && attachment.fileUrl.startsWith(`s3://${this.bucket}/`)) {
      const key = attachment.fileUrl.replace(`s3://${this.bucket}/`, '');
      const command = new GetObjectCommand({ Bucket: this.bucket, Key: key });
      const downloadUrl = await getSignedUrl(this.s3, command, { expiresIn: 300 });
      return { downloadUrl, expiresIn: 300 };
    }

    return { downloadUrl: attachment.fileUrl, expiresIn: 300 };
  }
}

@ApiTags('Attachments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('tasks/:id/attachments')
export class AttachmentsController {
  constructor(private readonly attachmentsService: AttachmentsService) {}

  @Post('presign')
  presignUpload(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') taskId: string,
    @Body(new ZodValidationPipe(createPresignSchema)) body: any,
  ) {
    return this.attachmentsService.getUploadUrl(user, taskId, body);
  }

  @Post()
  attachFile(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') taskId: string,
    @Body(new ZodValidationPipe(confirmAttachmentSchema)) body: any,
  ) {
    return this.attachmentsService.attachFile(user, taskId, body);
  }

  @Get(':attachmentId/download')
  download(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') taskId: string,
    @Param('attachmentId') attachmentId: string,
  ) {
    return this.attachmentsService.getDownloadUrl(user, taskId, attachmentId);
  }
}

@Module({
  controllers: [AttachmentsController],
  providers: [AttachmentsService],
  exports: [AttachmentsService],
})
export class AttachmentsModule {}
