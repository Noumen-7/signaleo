-- AlterTable StaffUser : validation admin + traçabilité créateur
ALTER TABLE "StaffUser" ADD COLUMN IF NOT EXISTS "approvedAt" TIMESTAMP(3);
ALTER TABLE "StaffUser" ADD COLUMN IF NOT EXISTS "createdById" TEXT;
