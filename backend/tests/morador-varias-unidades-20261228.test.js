// Morador com várias unidades (28/12/2026).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { comUnidadeAtiva, vinculoAtivo, filtroVinculo } from "../src/utils/unidadeAtiva.js";
const ler = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");

test("unidade ativa vale só para o usuário da sessão", async () => {
  await comUnidadeAtiva({ userId: "u1", residentId: "r104" }, async () => {
    await Promise.resolve();
    assert.equal(vinculoAtivo("u1"), "r104");
    assert.deepEqual(filtroVinculo("u1"), { id: "r104" });
    assert.equal(vinculoAtivo("u2"), null);
    assert.deepEqual(filtroVinculo("u2"), {});
  });
  assert.equal(vinculoAtivo("u1"), null);
});

test("consultas do morador logado usam a unidade escolhida", () => {
  assert.match(ler("../src/repositories/ResidentRepository.js"), /\.\.\.filtroVinculo\(userId\)/);
  assert.match(ler("../src/services/GlobalSearchService.js"), /filtroVinculo\(user\.id\)/);
  assert.match(ler("../src/services/SearchRecordService.js"), /filtroVinculo\(user\.id\)/);
  assert.match(ler("../src/middlewares/authMiddleware.js"), /comUnidadeAtiva\(\{ userId: user\.id, residentId: vinculo\.id \}/);
});

test("login pede a unidade quando há mais de uma e recusa vínculo de outra pessoa", () => {
  const s = ler("../src/services/AuthService.js");
  assert.match(s, /unitSelectionRequired: true/);
  assert.match(s, /!vinculos\.some\(\(v\) => v\.id === residentId\)\) throw new ApiError\("Usuário ou senha inválidos\.", 401\)/);
});

test("remover morador com outras unidades remove só o vínculo", () => {
  const s = ler("../src/services/ResidentService.js");
  assert.match(s, /outrasUnidades > 0/);
  assert.match(s, /O morador continua nas outras unidades/);
});

test("migração: troca a unicidade sem apagar dados", () => {
  const sql = ler("../prisma/migrations/20261228130000_morador_varias_unidades/migration.sql");
  assert.doesNotMatch(sql, /^\s*(UPDATE|DELETE|TRUNCATE|DROP TABLE|DROP COLUMN)\b/im);
  assert.match(sql, /DROP INDEX "Resident_userId_key";/);
  assert.match(sql, /CREATE UNIQUE INDEX "Resident_userId_apartmentId_key"/);
  assert.match(sql, /ADD COLUMN "activeResidentId" UUID;/);
});

test("retirada: aviso por WhatsApp/e-mail com quem retirou, sem código", async () => {
  const { formatPickupNotice } = await import("../src/services/PackagePickupNoticeService.js");
  const wa = formatPickupNotice({ channel: "WHATSAPP", condominiumName: "Residencial Teste", apartmentLabel: "Apto 302", recipientName: "Ana", withdrawnBy: "Carlos", deliveredAt: "2026-12-28T19:40:00Z", packageType: "Caixa" });
  assert.match(wa, /\*Encomenda retirada\*/);
  assert.match(wa, /retirada na portaria por \*Carlos\* em 28\/12\/2026 às 16:40/);
  assert.doesNotMatch(wa, /\b\d{6}\b/);
  const s = ler("../src/services/PackageService.js");
  assert.equal((s.match(/PackagePickupNoticeService\.later\(/g) || []).length, 2);
});

test("COMPESA/Poço: portaria vê, registra e corrige os próprios no plantão (30/12: também exclui os próprios)", () => {
  const r = ler("../src/routes/operational-record.routes.js");
  assert.match(r, /const portaria=authorizeRoles\("CONDOMINIUM_ADMIN","MANAGER","DOORMAN"\)/);
  assert.match(r, /\.get\("\/",portaria/);
  assert.match(r, /\.post\("\/",portaria/);
  assert.match(r, /\.patch\("\/:id",portaria/);
  assert.match(r, /\.delete\("\/:id",portaria/);
  const s = ler("../src/services/OperationalRecordService.js");
  assert.match(s, /before\.createdByUserId !== user\.id \|\| new Date\(before\.createdAt\) < inicio/);
});
