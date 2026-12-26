-- TEAM-1: per-section permissions for platform admins + forced password change.
ALTER TABLE "platform_users" ADD COLUMN "permissions" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "platform_users" ADD COLUMN "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;

-- Existing SUPPORT accounts were read-everything before permissions existed:
-- keep that by granting view access to every section.
UPDATE "platform_users"
SET "permissions" = ARRAY[
  'dashboard.view', 'organizations.view', 'plans.view', 'users.view', 'attributes.view',
  'catalog.view', 'content.view', 'ai.view', 'email.view'
]::TEXT[]
WHERE "role" = 'SUPPORT';
