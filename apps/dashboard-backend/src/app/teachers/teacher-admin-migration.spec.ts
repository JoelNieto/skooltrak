import { readFileSync } from 'fs';
import { join } from 'path';

/**
 * PPL-003-S03: the hand-written migration keeps the data (renames, not drop and add), makes the employee code
 * unique per organization and reports the bios it cuts. The behaviour on a real database is replayed on PGlite
 * by the script in the scratchpad; these checks keep the statements from drifting.
 */
const ROOT = join(__dirname, '../../../../..');
const sql = readFileSync(join(ROOT, 'prisma/migrations/20261219120000_ppl003_teacher_admin_form/migration.sql'), 'utf8');
const schema = readFileSync(join(ROOT, 'prisma/schema.prisma'), 'utf8');
const statements = sql
  .split('\n')
  .filter((line) => !line.trim().startsWith('--'))
  .join('\n');

describe('PPL-003-S03 migration', () => {
  it('renames about and memberSince, so the data stays', () => {
    expect(statements).toContain('RENAME COLUMN "about" TO "bio"');
    expect(statements).toContain('RENAME COLUMN "memberSince" TO "hiredAt"');
    expect(statements).not.toMatch(/DROP COLUMN/i);
  });

  it('makes the middle and mother names optional', () => {
    expect(statements).toMatch(/ALTER COLUMN "middleName" DROP NOT NULL/);
    expect(statements).toMatch(/ALTER COLUMN "motherName" DROP NOT NULL/);
  });

  it('adds the title and the employee code, unique per organization (NULLs allowed)', () => {
    expect(statements).toMatch(/ADD COLUMN "title" TEXT,\s*ADD COLUMN "employeeCode" TEXT/);
    expect(statements).toContain('CREATE UNIQUE INDEX "teachers_organizationId_employeeCode_key" ON "teachers"("organizationId", "employeeCode")');
    expect(statements).not.toMatch(/"employeeCode" TEXT NOT NULL/);
  });

  it('creates the education table, deleted with the teacher', () => {
    expect(statements).toContain('CREATE TABLE "teacher_education"');
    for (const column of ['"degree" TEXT NOT NULL', '"institution" TEXT NOT NULL', '"year" INTEGER', '"position" INTEGER NOT NULL']) {
      expect(statements).toContain(column);
    }
    expect(statements).toMatch(/"teacher_education_teacherId_fkey"[^;]*ON DELETE CASCADE/);
  });

  it('copies the long bios to the report before cutting them to 280', () => {
    expect(statements).toContain('CREATE TABLE "teacher_bio_truncations"');
    const report = statements.indexOf('INSERT INTO "teacher_bio_truncations"');
    const cut = statements.indexOf('UPDATE "teachers" SET "bio" = left("bio", 280)');
    expect(report).toBeGreaterThan(-1);
    expect(cut).toBeGreaterThan(report);
    expect(statements).toMatch(/INSERT INTO "teacher_bio_truncations"[^;]*WHERE char_length\("bio"\) > 280/);
    expect(statements).toMatch(/UPDATE "teachers" SET "bio" = left\("bio", 280\) WHERE char_length\("bio"\) > 280/);
  });

  it('matches the Prisma schema', () => {
    expect(schema).toMatch(/model Teacher \{[\s\S]*?\n\s+bio\s+String\s+@default\(""\)/);
    expect(schema).toMatch(/model Teacher \{[\s\S]*?\n\s+hiredAt\s+DateTime\?/);
    expect(schema).toMatch(/model Teacher \{[\s\S]*?@@unique\(\[organizationId, employeeCode\]\)/);
    expect(schema).toMatch(/@@map\("teacher_education"\)/);
    expect(schema).toMatch(/@@map\("teacher_bio_truncations"\)/);
  });
});
