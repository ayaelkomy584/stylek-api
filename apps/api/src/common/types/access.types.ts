import { RoleScope } from '@prisma/client';

export type AccessEntry = {
  roleCode: string;
  scope: RoleScope;
  businessId: string | null;
  branchId: string | null;
  permissions: string[];
};

export type Access = {
  userId: string;
  isPlatform: boolean;
  entries: AccessEntry[];
  permissions: Set<string>;
  roleCodes: string[];
};
