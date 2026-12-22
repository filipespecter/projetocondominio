import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ler = (caminho) => readFileSync(new URL(`../${caminho}`, import.meta.url), "utf8");
const { default: PackageService } = await import("../src/services/PackageService.js");
const { DualChannelPackageNoticeService } = await import("../src/services/DualChannelPackageNoticeService.js");
const { default: env } = await import("../src/config/env.js");

const moradores = [
  { id: "r1", name: "Patricia Feitosa", document: "12345678909", isPrimary: false },
  { id: "r2", name: "Carlos Feitosa", document: "98765432100", isPrimary: false },
];

test("retirada: qualquer morador ativo da unidade pode retirar, mesmo sem morador principal", () => {
  const p = PackageService.resolvePickupPerson(moradores, { pickupResidentId: "r2" });
  assert.equal(p.pickupResidentId, "r2");
  assert.equal(p.withdrawnBy, "Carlos Feitosa");
  assert.equal(p.pickupPersonType, "DEPENDENT_RESIDENT");
  const principal = PackageService.resolvePickupPerson([{ ...moradores[0], isPrimary: true }], { pickupResidentId: "r1" });
  assert.equal(principal.pickupPersonType, "PRIMARY_RESIDENT");
  assert.throws(() => PackageService.resolvePickupPerson(moradores, { pickupResidentId: "outro" }), (e) => e.statusCode === 422);
});

test("retirada: telas antigas com isPrimary não travam quando não há principal e há um só morador", () => {
  const p = PackageService.resolvePickupPerson([moradores[0]], { isPrimary: true });
  assert.equal(p.pickupResidentId, "r1");
  assert.throws(() => PackageService.resolvePickupPerson(moradores, { isPrimary: true }), /Escolha qual morador/);
});

test("retirada por outra pessoa: com código o documento é opcional; sem código é obrigatório", () => {
  const comCodigo = PackageService.resolvePickupPerson(moradores, { withdrawnBy: "João Vizinho" });
  assert.equal(comCodigo.pickupPersonType, "OTHER_PERSON");
  assert.equal(comCodigo.withdrawnDocument, null);
  assert.throws(() => PackageService.resolvePickupPerson(moradores, { withdrawnBy: "João Vizinho" }, { requireDocument: true }), /documento/);
  assert.throws(() => PackageService.resolvePickupPerson(moradores, { withdrawnBy: "João" }), /sobrenome/);
  assert.throws(() => PackageService.resolvePickupPerson(moradores, { withdrawnBy: "João Vizinho", withdrawnDocument: "12" }), /documento válido/);
  const s = ler("src/services/PackageService.js");
  assert.match(s, /resolvePickupPerson\(info\.residents, data, \{ requireDocument: true \}\)/);
  const v = ler("src/validators/packageValidator.js");
  assert.equal((v.match(/isPrimary:\s*\n\s*z\.boolean\(\)\.optional\(\)\.default\(false\)/g) || []).length, 2);
});

test("excluir encomenda pendente exige justificativa (mín. 10) e registra na auditoria", () => {
  const s = ler("src/services/PackageService.js");
  assert.match(s, /before\.status === "RECEIVED" && justificativa\.length < 10/);
  assert.match(s, /excluída SEM BAIXA por .*Justificativa:/);
  assert.match(s, /packagePickupSecret\.deleteMany/);
  const c = ler("src/controllers/PackageController.js");
  assert.match(c, /req\.body\?\.justification/);
});

test("prévia do aviso informa canais: WhatsApp desconectado e morador sem autorização", async () => {
  const data = { fingerprint: "x", pkg: { id: "p1", apartmentId: "a1", type: "Caixa", description: "Teste", receivedAt: new Date(), apartment: { block: "A", number: "101" } },
    residents: [
      { id: "r1", userId: "u1", whatsappOptIn: true, user: { name: "Carlos", email: "c@x.com", phone: "81999990000" } },
      { id: "r2", userId: "u2", whatsappOptIn: false, user: { name: "Patricia", email: "", phone: "81999990001" } },
    ], contacts: [] };
  const db = { condominium: { findUnique: async () => ({ name: "Condo" }) } };
  const user = { id: "u9", condominiumId: "c1", role: "DOORMAN" };
  env.JWT_ACCESS_SECRET ||= "test-only-encomendas-confirmation-secret-0123456789";
  const conectado = new DualChannelPackageNoticeService(db, {}, async () => data, { operationalStatus: async () => ({ channel: "WHATSAPP", ready: true }) });
  const p = await conectado.preview(user, "p1");
  assert.equal(p.whatsappConnected, true);
  const carlos = p.availability.find((x) => x.name === "Carlos"), patricia = p.availability.find((x) => x.name === "Patricia");
  assert.equal(carlos.whatsapp, true);
  assert.equal(patricia.whatsapp, false);
  assert.equal(patricia.whatsappStatus, "NOT_AUTHORIZED");
  assert.equal(patricia.emailStatus, "NO_EMAIL");
  const desligado = new DualChannelPackageNoticeService(db, {}, async () => data, { operationalStatus: async () => ({ channel: "EMAIL", ready: true }) });
  assert.equal((await desligado.preview(user, "p1")).whatsappConnected, false);
  const semConsulta = new DualChannelPackageNoticeService(db, {}, async () => data);
  assert.equal((await semConsulta.preview(user, "p1")).whatsappConnected, null);
});
