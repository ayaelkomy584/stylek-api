-- Platform staff no longer carry business.create: a business is created by its
-- owner, never manufactured on someone's behalf. The route also refuses a
-- platform account, so this grant would be dead either way; taking it off the
-- role keeps the role honest for anyone reading it.
DELETE FROM role_permissions
WHERE role_id = (SELECT id FROM roles WHERE code = 'platform_admin')
  AND permission_id = (SELECT id FROM permissions WHERE code = 'business.create');
