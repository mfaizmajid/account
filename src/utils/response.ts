import { Response } from 'express';

interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data?: T;
  error?: string;
  meta?: Record<string, unknown>;
}

export function sendSuccess<T>(
  res: Response,
  data: T,
  message = 'Berjaya',
  statusCode = 200,
  meta?: Record<string, unknown>
): Response {
  const response: ApiResponse<T> = { success: true, message, data };
  if (meta) response.meta = meta;
  return res.status(statusCode).json(response);
}

export function sendCreated<T>(res: Response, data: T, message = 'Berjaya dicipta'): Response {
  return sendSuccess(res, data, message, 201);
}

export function sendError(
  res: Response,
  message: string,
  statusCode = 400,
  error?: string
): Response {
  const response: ApiResponse = { success: false, message };
  if (error) response.error = error;
  return res.status(statusCode).json(response);
}

export function sendUnauthorized(res: Response, message = 'Tidak dibenarkan'): Response {
  return sendError(res, message, 401);
}

export function sendForbidden(res: Response, message = 'Akses ditolak'): Response {
  return sendError(res, message, 403);
}

export function sendNotFound(res: Response, message = 'Rekod tidak ditemui'): Response {
  return sendError(res, message, 404);
}

export function sendValidationError(
  res: Response,
  errors: Record<string, string[]>
): Response {
  return res.status(422).json({
    success: false,
    message: 'Data tidak sah',
    errors,
  });
}

export function buildPaginationMeta(
  total: number,
  page: number,
  limit: number
): Record<string, unknown> {
  return {
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
    hasNextPage: page < Math.ceil(total / limit),
    hasPrevPage: page > 1,
  };
}
