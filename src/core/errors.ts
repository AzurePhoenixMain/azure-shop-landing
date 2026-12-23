import type { NextFunction, Request, Response } from 'express';
import { MulterError } from 'multer';
import { ZodError } from 'zod';
import type { AppLogger } from './logger.js';

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly fields?: Record<string, string>;

  constructor(statusCode: number, code: string, message: string, fields?: Record<string, string>) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.fields = fields;
  }
}

function getPgErrorCode(err: unknown): string | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const direct = (err as { code?: unknown }).code;
  if (typeof direct === 'string') return direct;
  const cause = (err as { cause?: { code?: unknown } }).cause;
  if (cause && typeof cause.code === 'string') return cause.code;
  return undefined;
}

export function formatZodErrors(err: ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = issue.path.join('.') || '_form';
    if (!fields[key]) {
      fields[key] = issue.message;
    }
  }
  return fields;
}

export function createErrorHandler(logger: AppLogger) {
  return (err: unknown, req: Request, res: Response, _next: NextFunction): void => {
    const isApi = req.path.startsWith('/api/');

    if (err instanceof AppError) {
      if (isApi) {
        res.status(err.statusCode).json({
          error: {
            code: err.code,
            message: err.message,
            ...(err.fields ? { fields: err.fields } : {}),
          },
        });
        return;
      }
      res.status(err.statusCode).type('text/plain; charset=utf-8').send(err.message);
      return;
    }

    if (err instanceof ZodError) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Проверьте заполнение полей',
          fields: formatZodErrors(err),
        },
      });
      return;
    }

    if (err instanceof MulterError) {
      const isSize = err.code === 'LIMIT_FILE_SIZE';
      res.status(isSize ? 413 : 400).json({
        error: {
          code: isSize ? 'FILE_TOO_LARGE' : 'UPLOAD_ERROR',
          message: isSize
            ? 'Размер файла превышает допустимый лимит 5 МБ'
            : 'Ошибка загрузки файла',
        },
      });
      return;
    }

    const pgCode = getPgErrorCode(err);
    if (pgCode === '23505') {
      res.status(409).json({
        error: {
          code: 'CONFLICT',
          message: 'Запись с таким уникальным значением уже существует',
        },
      });
      return;
    }

    if (pgCode === '23503') {
      res.status(409).json({
        error: {
          code: 'RESOURCE_IN_USE',
          message: 'Нельзя удалить запись, пока на неё ссылаются другие разделы сайта',
        },
      });
      return;
    }

    logger.error({ err, reqId: req.id, path: req.path, method: req.method }, 'Unhandled error');
    if (isApi) {
      res.status(500).json({
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Внутренняя ошибка сервера',
        },
      });
      return;
    }
    res.status(500).type('text/plain; charset=utf-8').send('Внутренняя ошибка сервера');
  };
}
