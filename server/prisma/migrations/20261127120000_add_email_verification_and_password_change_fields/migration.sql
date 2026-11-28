-- AlterEnum
ALTER TYPE "TokenType" ADD VALUE 'VERIFICATION';

-- AlterTable
-- Existing accounts are treated as already verified; new accounts start unverified.
ALTER TABLE "users" ADD COLUMN "is_verified" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "users" ADD COLUMN "email_verified_at" TIMESTAMP(3);
ALTER TABLE "users" ADD COLUMN "must_change_password" BOOLEAN NOT NULL DEFAULT false;
