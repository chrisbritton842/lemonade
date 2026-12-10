-- AlterTable
ALTER TABLE "Membership" ADD COLUMN     "leftAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "reviewFeedback" TEXT;

-- CreateTable
CREATE TABLE "TaskPointAward" (
    "id" TEXT NOT NULL,
    "sourceTaskId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "role" "CoopRole" NOT NULL,
    "points" INTEGER NOT NULL,
    "awardedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskPointAward_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TaskPointAward_sourceTaskId_key" ON "TaskPointAward"("sourceTaskId");

-- CreateIndex
CREATE INDEX "TaskPointAward_membershipId_role_idx" ON "TaskPointAward"("membershipId", "role");

-- AddForeignKey
ALTER TABLE "TaskPointAward" ADD CONSTRAINT "TaskPointAward_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
