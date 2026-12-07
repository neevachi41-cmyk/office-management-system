import {
  ArgumentMetadata,
  BadRequestException,
  Injectable,
  PipeTransform,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ZodError, ZodSchema } from 'zod';

@Injectable()
export class ZodValidationPipe implements PipeTransform {
  constructor(
    private readonly schema: ZodSchema,
    private readonly statusCode: 400 | 422 = 400,
  ) {}

  transform(value: unknown, _metadata: ArgumentMetadata) {
    try {
      return this.schema.parse(value);
    } catch (error) {
      if (error instanceof ZodError) {
        const payload = {
          code: 'VALIDATION_ERROR',
          message: error.errors[0]?.message ?? 'Validation failed',
          details: error.errors.map((e) => ({
            path: e.path.join('.'),
            message: e.message,
          })),
        };
        if (this.statusCode === 422) {
          throw new UnprocessableEntityException(payload);
        }
        throw new BadRequestException(payload);
      }
      throw error;
    }
  }
}
