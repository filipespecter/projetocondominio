-- 28/12/2026: morador com várias unidades.
-- Nenhum dado é apagado ou alterado. Muda só a regra de unicidade:
--   antes: um cadastro de morador por usuário (um apartamento só);
--   agora: um vínculo por usuário E apartamento (o mesmo login pode estar em várias unidades).
-- Os cadastros atuais continuam válidos (cada um já tem um usuário e um apartamento).

-- 1) Troca a regra "userId único" por "userId + apartamento único".
DROP INDEX "Resident_userId_key";
CREATE UNIQUE INDEX "Resident_userId_apartmentId_key" ON "Resident"("userId", "apartmentId");
CREATE INDEX "Resident_userId_idx" ON "Resident"("userId");

-- 2) Unidade escolhida no login fica na sessão (coluna opcional).
ALTER TABLE "AuthSession" ADD COLUMN "activeResidentId" UUID;
