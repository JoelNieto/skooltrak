import { apiError } from '@/auth/errors';
import {
  BadRequestException,
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  PayloadTooLargeException,
} from '@nestjs/common';
import { catchError, Observable, throwError } from 'rxjs';

/**
 * An upload that multer stops itself (too big, more than one file) gets the cover's rule, with the status it
 * had. Listed before the file interceptor, so that it sees its errors.
 */
@Injectable()
export class CoverUploadRefusal implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      catchError((error: unknown) =>
        throwError(() => {
          if (error instanceof PayloadTooLargeException) {
            return new PayloadTooLargeException(apiError('courses.coverInvalid'));
          }
          if (error instanceof BadRequestException) return new BadRequestException(apiError('courses.coverInvalid'));
          return error;
        }),
      ),
    );
  }
}
