-- Motivo da retirada sem código, para o relatório e o filtro do síndico.
ALTER TABLE "Package" ADD COLUMN "pickupReason" TEXT;

-- Retiradas sem código já feitas: recupera o motivo gravado na auditoria.
UPDATE "Package" p
SET "pickupReason" = substring(a."details" from 'Motivo: (.*)$')
FROM "AuditLog" a
WHERE p."pickupMethod" = 'MANUAL'
  AND p."pickupReason" IS NULL
  AND a."referenceId" = p."id"::text
  AND a."module" = 'PACKAGE'
  AND a."details" LIKE 'Retirada SEM CÓDIGO%';

-- A ação da auditoria passa a identificar a retirada sem código.
UPDATE "AuditLog"
SET "action" = 'PICKUP_NO_CODE'
WHERE "module" = 'PACKAGE'
  AND "action" = 'UPDATE'
  AND "details" LIKE 'Retirada SEM CÓDIGO%';
