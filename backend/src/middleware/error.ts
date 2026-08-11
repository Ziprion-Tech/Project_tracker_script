import type { Request, Response, NextFunction } from 'express';
import { ApiError } from '../lib/errors.js';
import { Prisma } from '@prisma/client';

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ error: 'API endpoint not found.' });
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      const target = (err.meta?.target as string[]) || [];
      return res.status(409).json({
        error: `A record with this value already exists (${target.join(', ')}). Please use a unique identifier.`,
      });
    }
    if (err.code === 'P2003') {
      const field = String((err.meta as any)?.field_name || (err.meta as any)?.modelName || 'related record');
      return res.status(400).json({
        error: `Invalid operation — ${field} is missing or still referenced by other data.`,
      });
    }
    if (err.code === 'P2025') {
      return res.status(404).json({ error: 'Resource not found.' });
    }
  }
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'An unexpected error occurred. Please try again.' });
}
