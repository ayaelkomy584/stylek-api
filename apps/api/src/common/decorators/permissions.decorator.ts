import { SetMetadata } from '@nestjs/common';

export const PERMISSIONS_KEY = 'permissions';
export const Permissions = (...codes: string[]) => SetMetadata(PERMISSIONS_KEY, codes);

/**
 * At least one of the listed permissions is enough. Used where two different
 * roles reach the same read by different routes: a business role holds
 * business.read, a branch employee holds branch.read.
 */
export const ANY_PERMISSIONS_KEY = 'anyPermissions';
export const AnyPermissions = (...codes: string[]) => SetMetadata(ANY_PERMISSIONS_KEY, codes);
