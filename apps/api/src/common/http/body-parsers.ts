import type { INestApplication } from '@nestjs/common';
import { raw } from 'express';

/**
 * Avatar uploads arrive as a raw image body rather than JSON. Registered on the
 * exact upload paths so the JSON parser everywhere else is untouched. The 3 MB
 * ceiling lets the controller answer a clean 413 for anything over 2 MB.
 */
export function applyRawBodyParsers(app: INestApplication): void {
  app.use('/api/businesses/:id/avatar', raw({ type: () => true, limit: '3mb' }));
  // ID card photos are larger than an avatar and arrive the same way.
  app.use('/api/businesses/:id/id-card', raw({ type: () => true, limit: '6mb' }));
  app.use('/api/users/me/avatar', raw({ type: () => true, limit: '3mb' }));
  // Shop photos arrive the same way; the 6 MB parser lets the service answer 413.
  app.use('/api/businesses/:id/photos', raw({ type: () => true, limit: '6mb' }));
  // Ad images arrive as the raw body, exactly like avatars.
  app.use('/api/platform/ads/:id/image', raw({ type: () => true, limit: '3mb' }));
}
