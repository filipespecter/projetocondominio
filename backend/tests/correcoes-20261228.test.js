// Correções 28/12/2026: serviço já realizado, finalizar com comentário, documento ligado a serviço, último serviço do ativo.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ProviderAccessService from "../src/services/ProviderAccessService.js";
import { documentLinks } from "../src/services/DocumentService.js";

test("prestador: serviço realizado no passado é aceito com entrada e saída", () => {
  const d = ProviderAccessService.situationData({ situation: "EXITED", scheduledDate: "2026-12-18", scheduledStartTime: "14:00", exitDate: "2026-12-18", exitTime: "16:30", completionNotes: "Troca da grelha", notes: "Ok", userId: "u1" });
  assert.equal(d.status, "EXITED");
  assert.equal(d.enteredAt.toISOString(), "2026-12-18T17:00:00.000Z");
  assert.equal(d.exitedAt.toISOString(), "2026-12-18T19:30:00.000Z");
  assert.equal(d.notes, "Ok\nFinalização: Troca da grelha");
});

test("prestador: saída antes da entrada, saída futura e entrada futura são recusadas", () => {
  const base = { situation: "EXITED", scheduledDate: "2026-12-18", scheduledStartTime: "14:00", userId: "u1" };
  assert.throws(() => ProviderAccessService.situationData({ ...base, exitTime: "13:00" }), /antes da entrada/);
  assert.throws(() => ProviderAccessService.situationData({ ...base, exitDate: "2999-01-01", exitTime: "13:00" }), /futuro/);
  assert.throws(() => ProviderAccessService.situationData({ ...base, situation: "INSIDE", scheduledDate: "2999-01-01" }), /Pendente/);
});

test("prestador: agendamento pendente continua exigindo data futura", () => {
  assert.throws(() => ProviderAccessService.validateFutureSchedule(new Date("2026-12-18T00:00:00"), "14:00"), /após o momento atual/);
});

test("prestador: comentário de finalização é opcional", () => {
  assert.equal(ProviderAccessService.appendCompletionNote("Obs", ""), "Obs");
  assert.equal(ProviderAccessService.appendCompletionNote(null, "Feito"), "Finalização: Feito");
});

test("prestador: rota de finalizar existe e exige perfil operacional", () => {
  const r = fs.readFileSync(new URL("../src/routes/provider-access.routes.js", import.meta.url), "utf8");
  assert.match(r, /"\/:id\/finish",\s*operationalRoles,\s*validateProviderAccessId,\s*validateFinishProviderAccess/);
});

test("documento: serviço vinculado precisa ser do mesmo condomínio", async () => {
  const nada = { providerAccess: { findFirst: async () => null } };
  const tem = { providerAccess: { findFirst: async () => ({ id: "s" }) } };
  const S = "33333333-3333-4333-8333-333333333333";
  await assert.rejects(documentLinks("c", { providerAccessId: S, visibility: "ALL" }, {}, nada), /indisponível/);
  assert.equal((await documentLinks("c", { providerAccessId: S, visibility: "ALL" }, {}, tem)).providerAccessId, S);
  assert.equal((await documentLinks("c", { providerAccessId: null }, { providerAccessId: S, visibility: "ALL" }, nada)).providerAccessId, null);
});

test("migração 28/12 só adiciona colunas", () => {
  const sql = fs.readFileSync(new URL("../prisma/migrations/20261228120000_documento_servico_e_ultimo_servico_ativo/migration.sql", import.meta.url), "utf8");
  assert.doesNotMatch(sql, /^\s*(UPDATE|DELETE|DROP|TRUNCATE)\b/im);
  assert.equal((sql.match(/ADD COLUMN/g) || []).length, 3);
});
