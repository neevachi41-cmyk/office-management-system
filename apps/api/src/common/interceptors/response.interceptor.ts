import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface WrappedResponse<T> {
  success: true;
  data: T;
  message: string;
  meta?: {
    page: number;
    limit: number;
    total: number;
    totalPages?: number;
  };
}

@Injectable()
export class ResponseInterceptor<T>
  implements NestInterceptor<T, WrappedResponse<T>>
{
  intercept(
    _context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<WrappedResponse<T>> {
    return next.handle().pipe(
      map((payload: unknown) => {
        if (
          payload &&
          typeof payload === 'object' &&
          'success' in payload &&
          (payload as { success: boolean }).success === true
        ) {
          return payload as WrappedResponse<T>;
        }

        if (
          payload &&
          typeof payload === 'object' &&
          'data' in payload &&
          ('meta' in payload || 'message' in payload)
        ) {
          const obj = payload as {
            data: T;
            message?: string;
            meta?: WrappedResponse<T>['meta'];
          };
          return {
            success: true,
            data: obj.data,
            message: obj.message ?? 'Success',
            ...(obj.meta ? { meta: obj.meta } : {}),
          };
        }

        return {
          success: true,
          data: payload as T,
          message: 'Success',
        };
      }),
    );
  }
}
