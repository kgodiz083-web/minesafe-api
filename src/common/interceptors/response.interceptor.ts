import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface PaginatedResult<T> {
  items: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
  };
}

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const response = context.switchToHttp().getResponse();

    return next.handle().pipe(
      map((payload) => {
        // Bypass wrapping for raw file/CSV downloads
        const contentType = response.getHeader('content-type');
        if (typeof contentType === 'string' && contentType.includes('text/csv')) {
          return payload;
        }

        if (
          payload &&
          typeof payload === 'object' &&
          'items' in payload &&
          'meta' in payload &&
          Array.isArray((payload as PaginatedResult<unknown>).items)
        ) {
          const paginated = payload as PaginatedResult<unknown>;
          return {
            data: paginated.items,
            meta: paginated.meta,
          };
        }

        if (payload && typeof payload === 'object' && 'data' in payload && Object.keys(payload).length === 1) {
          return payload;
        }

        return { data: payload };
      }),
    );
  }
}
