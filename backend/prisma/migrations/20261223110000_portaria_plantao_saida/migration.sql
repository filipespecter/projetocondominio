-- 23/12/2026: plantão do porteiro e encomendas de saída.
-- Só ADICIONA: duas colunas opcionais no porteiro e uma tabela nova. Nenhum dado existente muda.

-- Plantão atual do porteiro: começa no login e vale 12h, ou até "Encerrar plantão".
ALTER TABLE "Doorman" ADD COLUMN "dutyStartedAt" TIMESTAMP(3);
ALTER TABLE "Doorman" ADD COLUMN "dutyEndedAt" TIMESTAMP(3);

-- Encomendas de saída: o morador deixa na portaria para alguém de fora buscar.
CREATE TABLE "PackageDispatch" (
    "id" UUID NOT NULL,
    "condominiumId" UUID NOT NULL,
    "apartmentId" UUID NOT NULL,
    "residentId" UUID,
    "description" VARCHAR(300) NOT NULL,
    "recipientName" VARCHAR(120) NOT NULL,
    "recipientInfo" VARCHAR(160),
    "notes" VARCHAR(500),
    "status" VARCHAR(16) NOT NULL DEFAULT 'WAITING',
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "pickedUpAt" TIMESTAMP(3),
    "pickedUpByName" VARCHAR(120),
    "pickedUpDocument" VARCHAR(40),
    "pickedUpRegisteredByUserId" UUID,
    "canceledAt" TIMESTAMP(3),
    "cancelReason" VARCHAR(300),
    CONSTRAINT "PackageDispatch_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PackageDispatch_condominiumId_status_createdAt_idx" ON "PackageDispatch"("condominiumId", "status", "createdAt");
CREATE INDEX "PackageDispatch_apartmentId_idx" ON "PackageDispatch"("apartmentId");

ALTER TABLE "PackageDispatch" ADD CONSTRAINT "PackageDispatch_condominiumId_fkey" FOREIGN KEY ("condominiumId") REFERENCES "Condominium"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PackageDispatch" ADD CONSTRAINT "PackageDispatch_apartmentId_fkey" FOREIGN KEY ("apartmentId") REFERENCES "Apartment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PackageDispatch" ADD CONSTRAINT "PackageDispatch_residentId_fkey" FOREIGN KEY ("residentId") REFERENCES "Resident"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PackageDispatch" ADD CONSTRAINT "PackageDispatch_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
