-- LOC-001-S01: a person's own interface language, and the organization default they fall back to.
ALTER TABLE "users" ADD COLUMN "language" TEXT;
ALTER TABLE "organizations" ADD COLUMN "defaultLanguage" TEXT NOT NULL DEFAULT 'es';
