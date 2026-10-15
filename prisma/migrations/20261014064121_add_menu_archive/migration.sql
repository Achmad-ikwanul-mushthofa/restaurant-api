-- AlterTable
ALTER TABLE "MenuItem" ADD COLUMN     "isDeleted" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "MenuItem_isDeleted_idx" ON "MenuItem"("isDeleted");
