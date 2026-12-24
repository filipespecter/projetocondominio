-- 24/12/2026: recebimento de encomendas em lote.
-- Só ADICIONA: uma tabela nova e duas colunas opcionais em "Package". Nenhum dado existente muda.

CREATE TABLE "PackageBatch" (
    "id" UUID NOT NULL,
    "condominiumId" UUID NOT NULL,
    "createdByUserId" UUID NOT NULL,
    "idempotencyKey" VARCHAR(64) NOT NULL,
    "contentHash" VARCHAR(64) NOT NULL,
    "totalItems" INTEGER NOT NULL,
    "totalUnits" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PackageBatch_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PackageBatch_condominiumId_idempotencyKey_key" ON "PackageBatch"("condominiumId", "idempotencyKey");
CREATE INDEX "PackageBatch_condominiumId_createdAt_idx" ON "PackageBatch"("condominiumId", "createdAt");

ALTER TABLE "PackageBatch" ADD CONSTRAINT "PackageBatch_condominiumId_fkey" FOREIGN KEY ("condominiumId") REFERENCES "Condominium"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PackageBatch" ADD CONSTRAINT "PackageBatch_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Package" ADD COLUMN "batchId" UUID;
ALTER TABLE "Package" ADD COLUMN "batchSequence" INTEGER;
CREATE INDEX "Package_batchId_idx" ON "Package"("batchId");
ALTER TABLE "Package" ADD CONSTRAINT "Package_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "PackageBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
