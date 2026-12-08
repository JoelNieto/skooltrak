-- PPL-002 cleanup: drop the deprecated columns of "students". Their data moved in earlier migrations:
--   emergencyContactName / emergencyContactPhone -> "emergency_contacts"   (20261213120000_ppl002_emergency_contacts)
--   bloodType / allergies / medicalNotes         -> "student_health"       (20261214120000_ppl002_structured_health)
--   address                                      -> "households"."address" (20261216120000_ppl002_household)

-- Guard: this migration destroys data, so it aborts, changing nothing, if any student still holds an old value that
-- the backfills did not carry over. It is deliberately conservative: it only compares "is there a target row / a
-- non-empty target" and never tries to compare contents, so it may refuse where a person would accept, never the reverse.
--   1. a non-blank contact name or phone but no "emergency_contacts" row;
--   2. a non-blank blood type, allergies or medical notes but no "student_health" row;
--   3. a non-blank address while the household address is blank, unless the household is flagged "addressNeedsReview"
--      (the S06 backfill flags households whose siblings had different addresses, so the school reviews those anyway).
-- Whitespace-only values count as blank, as in the backfills (btrim).
DO $$
DECLARE
  lost_contacts integer;
  lost_health integer;
  lost_addresses integer;
BEGIN
  SELECT COUNT(*) INTO lost_contacts
  FROM "students" s
  WHERE (btrim(s."emergencyContactName") <> '' OR btrim(s."emergencyContactPhone") <> '')
    AND NOT EXISTS (SELECT 1 FROM "emergency_contacts" c WHERE c."studentId" = s."id");

  SELECT COUNT(*) INTO lost_health
  FROM "students" s
  WHERE (btrim(s."bloodType") <> '' OR btrim(s."allergies") <> '' OR btrim(s."medicalNotes") <> '')
    AND NOT EXISTS (SELECT 1 FROM "student_health" h WHERE h."studentId" = s."id");

  SELECT COUNT(*) INTO lost_addresses
  FROM "students" s
  JOIN "households" h ON h."id" = s."householdId"
  WHERE btrim(s."address") <> ''
    AND btrim(h."address") = ''
    AND NOT h."addressNeedsReview";

  IF lost_contacts > 0 OR lost_health > 0 OR lost_addresses > 0 THEN
    RAISE EXCEPTION 'Refusing to drop the deprecated student columns: % student(s) with an emergency contact, % with health data and % with an address were not migrated. Migrate them first.',
      lost_contacts, lost_health, lost_addresses;
  END IF;
END $$;

-- AlterTable
ALTER TABLE "students" DROP COLUMN "address",
DROP COLUMN "allergies",
DROP COLUMN "bloodType",
DROP COLUMN "emergencyContactName",
DROP COLUMN "emergencyContactPhone",
DROP COLUMN "medicalNotes";
