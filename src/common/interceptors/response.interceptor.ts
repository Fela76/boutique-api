import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { isSuccessEnvelope, type SuccessResponse } from '../http/api-response';
import { isPaginatedResult } from '../pagination/paginated-result';

/**
 * Enveloppe toute réponse réussie : `{ success: true, data, meta }`.
 * Un `PaginatedResult` donne `data = items` et `meta = { page, limit, total,
 * totalPages }`. Un fichier (`StreamableFile`, ex. PDF) passe tel quel.
 */
@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<
  T,
  SuccessResponse<unknown> | T
> {
  intercept(
    _context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<SuccessResponse<unknown> | T> {
    return next.handle().pipe(map((data) => wrap(data)));
  }
}

export function wrap<T>(data: T): SuccessResponse<unknown> | T {
  if (data instanceof StreamableFile || isSuccessEnvelope(data)) {
    return data;
  }
  if (isPaginatedResult(data)) {
    return {
      success: true,
      data: data.items,
      meta: {
        page: data.page,
        limit: data.limit,
        total: data.total,
        totalPages: data.totalPages,
      },
    };
  }
  return { success: true, data: data ?? null, meta: {} };
}
