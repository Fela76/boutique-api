import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import * as Sentry from '@sentry/node';
import type { Request, Response } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { isAppException } from '../errors/app-exception';
import type { ApiErrorBody, ErrorResponse } from '../http/api-response';

export const INTERNAL_ERROR_MESSAGE = 'Erreur interne du serveur';

interface ResolvedError {
  statusCode: number;
  message: string | string[];
  error: string;
}

/**
 * Transforme toute exception en `{ success: false, error: { … } }`.
 * Une 5xx inattendue ne révèle jamais son détail : message générique, trace
 * dans les journaux Pino et envoi à Sentry si `SENTRY_DSN` est défini.
 */
@Catch()
@Injectable()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(private readonly logger: PinoLogger) {
    this.logger.setContext(AllExceptionsFilter.name);
  }

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const body = buildErrorBody(exception, request.url);

    if (body.statusCode >= Number(HttpStatus.INTERNAL_SERVER_ERROR)) {
      this.logger.error(
        { err: exception },
        `Exception non gérée sur ${request.method} ${request.url}`,
      );
      Sentry.captureException(exception);
    }

    const payload: ErrorResponse = { success: false, error: body };
    response.status(body.statusCode).json(payload);
  }
}

export function buildErrorBody(exception: unknown, path: string): ApiErrorBody {
  const resolved = resolve(exception);
  const body: ApiErrorBody = {
    ...resolved,
    path,
    timestamp: new Date().toISOString(),
  };
  if (isAppException(exception)) {
    body.code = exception.code;
    if (exception.details !== undefined) {
      body.details = exception.details;
    }
  }
  return body;
}

function resolve(exception: unknown): ResolvedError {
  if (!(exception instanceof HttpException)) {
    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: INTERNAL_ERROR_MESSAGE,
      error: 'InternalServerError',
    };
  }
  const statusCode = exception.getStatus();
  const payload = exception.getResponse();
  if (typeof payload === 'string') {
    return { statusCode, message: payload, error: exception.name };
  }
  if (isStructuredPayload(payload)) {
    return {
      statusCode,
      message: payload.message,
      error: typeof payload.error === 'string' ? payload.error : exception.name,
    };
  }
  return { statusCode, message: exception.message, error: exception.name };
}

function isStructuredPayload(
  payload: object,
): payload is { message: string | string[]; error?: unknown } {
  if (!('message' in payload)) {
    return false;
  }
  const { message } = payload;
  return (
    typeof message === 'string' ||
    (Array.isArray(message) && message.every((m) => typeof m === 'string'))
  );
}
