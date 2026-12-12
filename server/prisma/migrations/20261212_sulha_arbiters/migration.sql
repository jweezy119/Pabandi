-- CreateTable
CREATE TABLE "SulhaArbiter" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "expertise" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "stakePab" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SulhaArbiter_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SulhaArbiter_userId_key" ON "SulhaArbiter"("userId");

-- CreateIndex
CREATE INDEX "SulhaArbiter_active_idx" ON "SulhaArbiter"("active");

-- AddForeignKey
ALTER TABLE "SulhaArbiter" ADD CONSTRAINT "SulhaArbiter_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

