import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { clearStructure } from "../src/services/CondominiumStructureService.js";

const ler = (f) => fs.readFileSync(new URL(f, import.meta.url), "utf8");
const sindico = { id: "u1", name: "Síndico", role: "CONDOMINIUM_ADMIN", condominiumId: "c1" };

function banco({ settings, apartamentos = 0 }) {
  const estado = { settings: structuredClone(settings), logs: [] };
  const tx = {
    $executeRaw: async () => 1,
    condominium: { findUnique: async () => ({ settings: estado.settings }), update: async ({ data }) => { estado.settings = data.settings; } },
    apartment: { count: async () => apartamentos, findMany: async () => [] },
    auditLog: { create: async ({ data }) => estado.logs.push(data) },
  };
  return { estado, db: { ...tx, $transaction: async (fn) => fn(tx) } };
}
const antiga = { hasBlocks: true, total: 64, blocks: [{ name: "Bloco 1andar", floors: [{ floor: 1, numbers: ["101"] }, { floor: 2, numbers: ["102", "201", "202", "203", "204"] }] }] };

test("EVANDRO_3: estrutura salva com numeração errada pode ser limpa quando não há apartamentos", async () => {
  const { estado, db } = banco({ settings: { structure: antiga, unitDraft: { total: 4 } } });
  const r = await clearStructure(sindico, db);
  assert.equal(r.structure, null);
  assert.equal(estado.settings.structure, undefined);
  assert.equal(estado.settings.unitDraft, null);
  assert.equal(estado.settings.structureLastChange.mode, "CLEAR");
  assert.deepEqual(estado.settings.structureLastChange.previousStructure, antiga, "o Desfazer traz a estrutura de volta");
  assert.equal(estado.logs.length, 1);
});

test("EVANDRO_3: com apartamentos cadastrados a estrutura não é limpa", async () => {
  const { estado, db } = banco({ settings: { structure: antiga }, apartamentos: 3 });
  await assert.rejects(clearStructure(sindico, db), /3 apartamento\(s\) cadastrado\(s\)/);
  assert.deepEqual(estado.settings.structure, antiga);
});

test("EVANDRO_3: só o síndico limpa, e sem estrutura salva não há o que limpar", async () => {
  await assert.rejects(clearStructure({ ...sindico, role: "MANAGER" }, banco({ settings: { structure: antiga } }).db), /Somente o síndico/);
  await assert.rejects(clearStructure(sindico, banco({ settings: {} }).db), /Não há estrutura salva/);
});

test("EVANDRO_2/3: tela explica o botão inativo e oferece Limpar estrutura salva", () => {
  const t = ler("../../src/components/CondominiumStructure.jsx");
  assert.match(t, /Limpar estrutura salva/);
  assert.match(t, /api\.delete\("\/v1\/apartments\/structure"\)/);
  assert.match(t, /Nenhum apartamento na prévia, então não há o que salvar/);
  assert.match(ler("../src/routes/apartment.routes.js"), /apartmentRoutes\.delete\("\/structure"/);
});

test("EVANDRO_1: áreas comuns têm campo de itens e observações (síndico) e o morador vê ao reservar", () => {
  const s = ler("../../src/pages/sindico/AreasComuns.jsx");
  assert.match(s, /Itens e observações da área/);
  assert.match(s, /maxLength=\{1000\}/);
  assert.match(s, /String\(novaArea\.description \?\? ""\)\.trim\(\) \|\|/);
  assert.match(ler("../../src/pages/morador/ReservasMorador.jsx"), /Itens e observações:/);
});
