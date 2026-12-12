import type { INestApplication } from '@nestjs/common';
import { raw } from 'express';

/**
 * Avatar uploads arrive as a raw image body rather than JSON. Registered on the
 * exact upload paths so the JSON parser everywhere else is untouched. The 3 MB
 * ceiling lets the controller answer a clean 413 for anything over 2 MB.
 */
export function applyRawBodyParsers(app: INestApplication): void {
  app.use('/api/businesses/:id/avatar', raw({ type: () => true, limit: '3mb' }));
  app.use('/api/users/me/avatar', raw({ type: () => true, limit: '3mb' }));
}
