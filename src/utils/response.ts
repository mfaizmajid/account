import { Response } from 'express';

export const ok       = (res: Response, data: unknown, msg = 'Berjaya',       meta?: unknown) =>
  res.json({ success: true,  message: msg, data, ...(meta ? { meta } : {}) });

export const created  = (res: Response, data: unknown, msg = 'Berjaya dicipta') =>
  res.status(201).json({ success: true, message: msg, data });

export const noContent = (res: Response, msg = 'Berjaya dipadam') =>
  res.json({ success: true, message: msg });

export const badRequest   = (res: Response, msg: string, errors?: unknown) =>
  res.status(400).json({ success: false, message: msg, ...(errors ? { errors } : {}) });

export const unauthorized = (res: Response, msg = 'Tidak dibenarkan') =>
  res.status(401).json({ success: false, message: msg });

export const forbidden    = (res: Response, msg = 'Akses ditolak') =>
  res.status(403).json({ success: false, message: msg });

export const notFound     = (res: Response, msg = 'Rekod tidak ditemui') =>
  res.status(404).json({ success: false, message: msg });

export const conflict     = (res: Response, msg: string) =>
  res.status(409).json({ success: false, message: msg });

export const unprocessable = (res: Response, errors: Record<string, string[]>) =>
  res.status(422).json({ success: false, message: 'Data tidak sah', errors });

export const serverError  = (res: Response, msg = 'Ralat pelayan dalaman') =>
  res.status(500).json({ success: false, message: msg });

export function paginate(
  res: Response,
  data: unknown[],
  total: number,
  page: number,
  limit: number,
) {
  return ok(res, data, 'Berjaya', {
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
    hasNext: page < Math.ceil(total / limit),
    hasPrev: page > 1,
  });
}
