-- 22/12/2026: preferências de tela de cada usuário (ex.: ordem dos apartamentos escolhida pelo síndico).
-- Só adiciona uma coluna opcional; nenhum dado existente é alterado.
ALTER TABLE "User" ADD COLUMN "uiPreferences" JSONB;
