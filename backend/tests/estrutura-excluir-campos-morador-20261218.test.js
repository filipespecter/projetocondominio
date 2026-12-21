import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { camposFaltandoMorador, normalizarPreferencias, validarPreferenciasNovas } from "../src/utils/condominiumPreferences.js";
import { clearStructure } from "../src/services/CondominiumStructureService.js";

const ler = (f) => fs.readFileSync(new URL(f, import.meta.url), "utf8");
const sindico = { id: "u1", name: "Síndico", role: "CONDOMINIUM_ADMIN", condominiumId: "c1" };

test("morador: nome, telefone e e-mail sempre obrigatórios; dependente dispensado de telefone/e-mail", () => {
  const f = (d, p) => camposFaltandoMorador(d, p).map((x) => x.campo);
  assert.deepEqual(f({ name: "Ana" }), ["phone", "email"]);
  assert.deepEqual(f({ name: "Ana", phone: "81999990000", email: "a@b.com" }), []);
  assert.deepEqual(f({ name: "Ana", residentType: "DEPENDENT" }), []);
  assert.deepEqual(f({ name: " " , phone: "1", email: "a@b.com" }), ["name"]);
});

test("morador: documento e data de nascimento conforme as preferências do síndico", () => {
  const prefs = { camposObrigatoriosMorador: { documento: true, dataNascimento: true } };
  const f = (d) => camposFaltandoMorador(d, prefs).map((x) => x.campo);
  assert.deepEqual(f({ name: "Ana", phone: "1", email: "a@b.com" }), ["document", "birthDate"]);
  assert.deepEqual(f({ name: "Ana", phone: "1", email: "a@b.com", document: "123", birthDate: "1990-01-01" }), []);
  assert.deepEqual(normalizarPreferencias({}).camposObrigatoriosMorador, { documento: false, dataNascimento: false });
  assert.deepEqual(validarPreferenciasNovas({ camposObrigatoriosMorador: { documento: true, extra: true } }).saida.camposObrigatoriosMorador, { documento: true, dataNascimento: false });
  assert.ok(validarPreferenciasNovas({ camposObrigatoriosMorador: "sim" }).erros.length);
});

test("morador: backend confere a regra ao criar e não trava cadastro antigo incompleto na edição", () => {
  const s = ler("../src/services/ResidentService.js");
  assert.match(s, /await this\.validateRequiredFields\(condominiumId, \{ \.\.\.data, residentType: data\.residentType \?\? "OWNER" \}\)/);
  assert.match(s, /await this\.validateRequiredFields\(condominiumId, atual, before\)/);
  assert.match(ler("../src/routes/configuration.routes.js"), /routes\.get\("\/resident-rules"/);
  const c = ler("../../src/pages/sindico/Configuracoes.jsx");
  assert.match(c, /Cadastro de moradores: campos obrigatórios/);
  assert.match(c, /camposObrigatoriosMorador/);
});

function banco({ apartamentos, usados = [] }) {
  const estado = { settings: { structure: { total: 16, blocks: [] } }, removidos: [] };
  const tx = {
    $executeRaw: async () => 1,
    condominium: { findUnique: async () => ({ settings: estado.settings }), update: async ({ data }) => { estado.settings = data.settings; } },
    apartment: {
      count: async () => apartamentos.length,
      findMany: async ({ select }) => select?._count ? apartamentos.map((a) => ({ id: a.id, status: usados.includes(a.id) ? "OCCUPIED" : "UNKNOWN", notes: "", _count: {} })) : apartamentos,
      update: async ({ where }) => estado.removidos.push(where.id),
    },
    auditLog: { create: async () => {} },
    // "usados" = apartamentos com morador ativo.
    resident: { findMany: async ({ where }) => where.apartmentId.in.filter((id) => usados.includes(id)).map((apartmentId) => ({ apartmentId })) },
  };
  return { estado, db: { ...tx, $transaction: async (fn) => fn(tx) } };
}
const aptos = Array.from({ length: 16 }, (_, i) => ({ id: `a${i}`, block: "Sem bloco", number: String(101 + i) }));

test("estrutura: excluir tudo só com apartamentos vazios, e o desfazer guarda os excluídos", async () => {
  const ok = banco({ apartamentos: aptos });
  await clearStructure(sindico, ok.db, { removeEmpty: true });
  assert.equal(ok.estado.removidos.length, 16);
  assert.equal(ok.estado.settings.structureLastChange.removedIds.length, 16);
  const ocupado = banco({ apartamentos: aptos, usados: ["a3"] });
  await assert.rejects(clearStructure(sindico, ocupado.db, { removeEmpty: true }), /Com moradores ativos/);
  assert.equal(ocupado.estado.removidos.length, 0);
  await assert.rejects(clearStructure(sindico, banco({ apartamentos: aptos }).db), /exclua também os apartamentos vazios/);
});

test("estrutura: prévia lista o que ficou fora e permite excluir os vazios", () => {
  const t = ler("../../src/components/CondominiumStructure.jsx");
  assert.match(t, /ficaram fora da estrutura/);
  assert.match(t, /Excluir os \{foraVazios\.length\} apartamento\(s\) vazio\(s\) que ficaram fora da estrutura/);
  assert.match(t, /api\.delete\("\/v1\/apartments\/structure\?removeEmpty=1"\)/);
  const s = ler("../src/services/CondominiumStructureService.js");
  assert.match(s, /if\(missing\.length&&!data\.removeEmpty\)/);
  assert.match(s, /apartmentsWithActiveResidents\(missing\.map\(a=>a\.id\),tx\)/);
});
