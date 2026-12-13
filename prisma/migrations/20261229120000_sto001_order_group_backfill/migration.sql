-- STO-001-S17 BR .13: every child order keeps the class group the child had. S08 only stored it on classroom orders,
-- so fill the child orders placed since from the child's current group. A child without a group stays without one.
-- No schema change.
UPDATE "store_orders" o
SET "classGroupName" = g."name"
FROM "students" s
JOIN "class_groups" g ON g."id" = s."classGroupId"
WHERE o."studentId" = s."id" AND o."classGroupName" IS NULL;
