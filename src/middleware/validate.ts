import { Request, Response, NextFunction } from 'express';
import { ZodSchema, ZodError } from 'zod';

export function validate(schema: ZodSchema) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const errors: Record<string, string[]> = {};
      for (const issue of result.error.issues) {
        const key = issue.path.join('.') || 'general';
        (errors[key] ??= []).push(issue.message);
      }
      res.status(422).json({ success: false, message: 'Data tidak sah', errors });
      return;
    }
    req.body = result.data;
    next();
  };
}
