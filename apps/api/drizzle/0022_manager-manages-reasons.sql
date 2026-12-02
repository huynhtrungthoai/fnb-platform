-- M3-40 (D-57): `order.manage_reasons` became a branch permission of the default Manager group.
-- New permission codes reach the default groups when the API starts (06 section 8), but this
-- code already existed, so an existing Manager group gets it here. A fresh database has no
-- groups yet: the seed gives it from `defaultRoles`.
INSERT INTO "role_permissions" ("role_id", "permission_code")
SELECT r."id", p."code"
FROM "roles" AS r
JOIN "permissions" AS p ON p."code" = 'order.manage_reasons'
WHERE r."code" = 'manager'
ON CONFLICT DO NOTHING;--> statement-breakpoint
UPDATE "roles" SET "version" = "version" + 1, "updated_at" = now() WHERE "code" = 'manager';
