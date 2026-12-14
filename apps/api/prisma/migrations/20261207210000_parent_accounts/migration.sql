-- CreateEnum
CREATE TYPE "ParentLinkKind" AS ENUM ('AUTHOR', 'LINKED');

-- AlterTable Message : message de parent vérifié
ALTER TABLE "Message" ADD COLUMN "parentId" TEXT;

-- CreateTable
CREATE TABLE "ParentInvite" (
    "id" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "label" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ParentInvite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ParentUser" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "pseudonym" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "accessUntil" TIMESTAMP(3) NOT NULL,
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "inviteId" TEXT NOT NULL,

    CONSTRAINT "ParentUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ParentReportLink" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "parentId" TEXT NOT NULL,
    "kind" "ParentLinkKind" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ParentReportLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ParentInvite_codeHash_key" ON "ParentInvite"("codeHash");
CREATE UNIQUE INDEX "ParentUser_email_key" ON "ParentUser"("email");
CREATE UNIQUE INDEX "ParentUser_pseudonym_key" ON "ParentUser"("pseudonym");
CREATE UNIQUE INDEX "ParentUser_inviteId_key" ON "ParentUser"("inviteId");
CREATE INDEX "ParentReportLink_parentId_idx" ON "ParentReportLink"("parentId");
CREATE UNIQUE INDEX "ParentReportLink_reportId_parentId_key" ON "ParentReportLink"("reportId", "parentId");

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "ParentUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ParentUser" ADD CONSTRAINT "ParentUser_inviteId_fkey" FOREIGN KEY ("inviteId") REFERENCES "ParentInvite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ParentReportLink" ADD CONSTRAINT "ParentReportLink_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ParentReportLink" ADD CONSTRAINT "ParentReportLink_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "ParentUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;
