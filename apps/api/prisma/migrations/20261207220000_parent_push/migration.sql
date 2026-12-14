-- CreateTable
CREATE TABLE "ParentPushSubscription" (
    "id" TEXT NOT NULL,
    "parentId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ParentPushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ParentPushSubscription_endpoint_key" ON "ParentPushSubscription"("endpoint");

-- CreateIndex
CREATE INDEX "ParentPushSubscription_parentId_idx" ON "ParentPushSubscription"("parentId");

-- AddForeignKey
ALTER TABLE "ParentPushSubscription" ADD CONSTRAINT "ParentPushSubscription_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "ParentUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;
