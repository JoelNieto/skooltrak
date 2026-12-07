-- PPL-002-S06: organization-level households (BR .4). The family address and home phone move off the student.

-- CreateTable
CREATE TABLE "households" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "addressNeedsReview" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "households_pkey" PRIMARY KEY ("id")
);

-- AlterTable: `students.householdId` is nullable until the backfill below has given every student a household.
ALTER TABLE "students" ADD COLUMN "householdId" TEXT,
ALTER COLUMN "address" SET DEFAULT '';

-- AlterTable
ALTER TABLE "parents" ADD COLUMN "householdId" TEXT;

-- AlterTable
ALTER TABLE "family_accounts" ADD COLUMN "householdId" TEXT;

-- Backfill: one household per group of students that are linked, directly or through other students, by a family
-- account or a guardian, within an organization (so the grouping is transitive and crosses schools). A student with
-- neither link is a group of one. Groups are the connected components of that graph, found by label propagation:
-- every student starts with their own id as label and repeatedly takes the smallest label among their neighbours.
DO $$
DECLARE
  changed integer;
BEGIN
  -- Student pairs, in both directions, never across organizations.
  CREATE TEMP TABLE hh_edge AS
  SELECT DISTINCT e."a" AS "s", e."b" AS "t"
  FROM (
    SELECT x."studentId" AS "a", y."studentId" AS "b"
    FROM "family_account_students" x
    JOIN "family_account_students" y ON y."accountId" = x."accountId" AND y."studentId" <> x."studentId"
    UNION ALL
    SELECT x."B", y."B"
    FROM "_ParentToStudent" x
    JOIN "_ParentToStudent" y ON y."A" = x."A" AND y."B" <> x."B"
  ) e
  JOIN "students" sa ON sa."id" = e."a"
  JOIN "students" sb ON sb."id" = e."b" AND sb."organizationId" = sa."organizationId";
  CREATE INDEX ON hh_edge ("s");
  CREATE INDEX ON hh_edge ("t");

  CREATE TEMP TABLE hh_label AS SELECT "id" AS "student_id", "id" AS "label" FROM "students";
  CREATE UNIQUE INDEX ON hh_label ("student_id");
  LOOP
    UPDATE hh_label l SET "label" = m."label"
    FROM (
      SELECT e."s" AS "student_id", MIN(n."label") AS "label"
      FROM hh_edge e
      JOIN hh_label n ON n."student_id" = e."t"
      GROUP BY e."s"
    ) m
    WHERE m."student_id" = l."student_id" AND m."label" < l."label";
    GET DIAGNOSTICS changed = ROW_COUNT;
    EXIT WHEN changed = 0;
  END LOOP;

  -- One row per group. Name: "Familia {fatherName} {motherName}" of the group's first student (oldest, then by id).
  -- Address: the most recently updated sibling's non-empty address (decided 2026-12-07); the home phone likewise.
  -- Review flag: the siblings' non-empty addresses differ (ignoring case and spacing).
  CREATE TEMP TABLE hh_group AS
  SELECT
    l."label",
    gen_random_uuid()::text AS "household_id",
    first_student."organizationId",
    btrim(concat_ws(' ', 'Familia', nullif(btrim(first_student."fatherName"), ''), nullif(btrim(first_student."motherName"), ''))) AS "name",
    COALESCE((
      SELECT btrim(s."address") FROM "students" s JOIN hh_label g ON g."student_id" = s."id"
      WHERE g."label" = l."label" AND btrim(s."address") <> ''
      ORDER BY s."updatedAt" DESC, s."createdAt" DESC, s."id" LIMIT 1
    ), '') AS "address",
    COALESCE((
      SELECT btrim(s."phone") FROM "students" s JOIN hh_label g ON g."student_id" = s."id"
      WHERE g."label" = l."label" AND btrim(COALESCE(s."phone", '')) <> ''
      ORDER BY s."updatedAt" DESC, s."createdAt" DESC, s."id" LIMIT 1
    ), '') AS "phone",
    (
      SELECT COUNT(DISTINCT lower(regexp_replace(btrim(s."address"), '\s+', ' ', 'g')))
      FROM "students" s JOIN hh_label g ON g."student_id" = s."id"
      WHERE g."label" = l."label" AND btrim(s."address") <> ''
    ) > 1 AS "needs_review"
  FROM (SELECT DISTINCT "label" FROM hh_label) l
  JOIN "students" first_student ON first_student."id" = (
    SELECT s."id" FROM "students" s JOIN hh_label g ON g."student_id" = s."id"
    WHERE g."label" = l."label"
    ORDER BY s."createdAt", s."id" LIMIT 1
  );

  INSERT INTO "households" ("id", "organizationId", "name", "address", "phone", "addressNeedsReview", "createdAt", "updatedAt")
  SELECT "household_id", "organizationId", "name", "address", "phone", "needs_review", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
  FROM hh_group;

  UPDATE "students" s SET "householdId" = g."household_id"
  FROM hh_label l JOIN hh_group g ON g."label" = l."label"
  WHERE l."student_id" = s."id";

  -- A family account and a guardian point at the household of their students in their own organization.
  UPDATE "family_accounts" a SET "householdId" = h."householdId"
  FROM (
    SELECT DISTINCT ON (fa."accountId") fa."accountId", s."householdId"
    FROM "family_account_students" fa
    JOIN "family_accounts" acc ON acc."id" = fa."accountId"
    JOIN "students" s ON s."id" = fa."studentId" AND s."organizationId" = acc."organizationId"
    ORDER BY fa."accountId", s."householdId"
  ) h
  WHERE h."accountId" = a."id";

  UPDATE "parents" p SET "householdId" = h."householdId"
  FROM (
    SELECT DISTINCT ON (ps."A") ps."A" AS "parentId", s."householdId"
    FROM "_ParentToStudent" ps
    JOIN "parents" par ON par."id" = ps."A"
    JOIN "students" s ON s."id" = ps."B" AND s."organizationId" = par."organizationId"
    ORDER BY ps."A", s."householdId"
  ) h
  WHERE h."parentId" = p."id";

  DROP TABLE hh_group;
  DROP TABLE hh_label;
  DROP TABLE hh_edge;
END $$;

-- Every student now has a household, so the column is required (BR .4). This fails the migration if one was missed.
ALTER TABLE "students" ALTER COLUMN "householdId" SET NOT NULL;

-- CreateIndex
CREATE INDEX "households_organizationId_idx" ON "households"("organizationId");

-- CreateIndex
CREATE INDEX "students_householdId_idx" ON "students"("householdId");

-- CreateIndex
CREATE INDEX "parents_householdId_idx" ON "parents"("householdId");

-- CreateIndex
CREATE INDEX "family_accounts_householdId_idx" ON "family_accounts"("householdId");

-- AddForeignKey
ALTER TABLE "households" ADD CONSTRAINT "households_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "students" ADD CONSTRAINT "students_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "households"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parents" ADD CONSTRAINT "parents_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "households"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_accounts" ADD CONSTRAINT "family_accounts_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "households"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- "students"."address" stays for now but is no longer read or written (the household holds it); a later migration drops it.
