-- 28/12/2026: só ADICIONA colunas opcionais. Nenhum dado existente muda.

-- Documentos: vínculo opcional com um serviço de prestador.
ALTER TABLE "CondominiumDocument" ADD COLUMN "providerAccessId" UUID;
CREATE INDEX "CondominiumDocument_providerAccessId_idx" ON "CondominiumDocument"("providerAccessId");

-- Ativos e equipamentos: último serviço realizado.
ALTER TABLE "Asset" ADD COLUMN "lastServiceAt" DATE;
ALTER TABLE "Asset" ADD COLUMN "lastServiceDescription" TEXT;
