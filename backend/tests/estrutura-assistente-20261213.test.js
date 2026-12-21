import test from "node:test";
import assert from "node:assert/strict";
import { saveStructure, undoStructure, readStructure, apartmentsWithData } from "../src/services/CondominiumStructureService.js";

const CID = "11111111-1111-4111-8111-111111111111";
const sindico = { id: "u1", name: "Síndica Ana", role: "CONDOMINIUM_ADMIN", condominiumId: CID };
let seq = 0;

/** Banco em memória com só o que a estrutura usa. */
function banco(aptos = [], settings = {}) {
  const st = { settings, aptos: aptos.map((a) => ({ id: a.id ?? `apt-${++seq}`, condominiumId: CID, status: "UNKNOWN", notes: null, deletedAt: null, counts: {}, contacts: 0, ...a })), audits: [] };
  const casa = (a, w) => Object.entries(w).every(([k, v]) => {
    if (k === "id" && v?.in) return v.in.includes(a.id);
    if (k === "deletedAt" && v === null) return a.deletedAt === null;
    if (k === "deletedAt" && v?.not === null) return a.deletedAt !== null;
    if ((k === "block" || k === "number") && v?.equals) return String(a[k]).toLowerCase() === String(v.equals).toLowerCase();
    if (k === "NOT") return !casa(a, v);
    return a[k] === v;
  });
  const sel = (a, select) => {
    if (!select) return { ...a };
    const o = {};
    for (const k of Object.keys(select)) {
      if (k === "_count") o._count = { residents: 0, visitors: 0, packages: 0, reservations: 0, notices: 0, occurrences: 0, providerAccesses: 0, privateServiceRequests: 0, assemblyRecords: 0, ...a.counts };
      else o[k] = a[k];
    }
    return o;
  };
  const tx = {
    $executeRaw: async () => {},
    condominium: { findUnique: async () => ({ settings: st.settings }), update: async ({ data }) => { st.settings = data.settings; } },
    apartment: {
      findMany: async ({ where, select }) => st.aptos.filter((a) => casa(a, where)).map((a) => sel(a, select)),
      findFirst: async ({ where, select }) => { const a = st.aptos.find((x) => casa(x, where)); return a ? sel(a, select) : null; },
      create: async ({ data }) => { const a = { id: `apt-${++seq}`, deletedAt: null, notes: null, counts: {}, contacts: 0, ...data }; st.aptos.push(a); return { id: a.id }; },
      update: async ({ where, data }) => { const a = st.aptos.find((x) => x.id === where.id); Object.assign(a, data); return a; },
      updateMany: async ({ where, data }) => { const l = st.aptos.filter((a) => casa(a, where)); l.forEach((a) => Object.assign(a, data)); return { count: l.length }; },
    },
    apartmentContact: { groupBy: async ({ where }) => st.aptos.filter((a) => where.apartmentId.in.includes(a.id) && a.contacts > 0).map((a) => ({ apartmentId: a.id, _count: { _all: a.contacts } })) },
    auditLog: { create: async ({ data }) => { st.audits.push(data); } },
    // Morador ativo = counts.residents (morador já removido não conta: counts.removedResidents).
    resident: { findMany: async ({ where }) => st.aptos.filter((a) => where.apartmentId.in.includes(a.id) && (a.counts?.residents ?? 0) > 0).map((a) => ({ apartmentId: a.id })) },
  };
  return { st, db: { ...tx, $transaction: (fn) => fn(tx) } };
}
const estrutura = (andares, extra = {}) => ({ hasBlocks: true, blocks: [{ name: "A", floors: andares }], generate: true, ...extra });
const ativos = (st) => st.aptos.filter((a) => !a.deletedAt).map((a) => a.number).sort();

test("pré-cadastro cria todos os apartamentos e guarda as respostas", async () => {
  const { st, db } = banco();
  const r = await saveStructure(sindico, estrutura([{ floor: 1, numbers: ["101", "102", "103"] }], { mode: "ASSISTANT", assistant: { tipo: "BLOCOS" } }), db);
  assert.deepEqual(ativos(st), ["101", "102", "103"]);
  assert.deepEqual(r.summary, { created: 3, restored: 0, removed: 0 });
  assert.equal(st.settings.structure.assistant.tipo, "BLOCOS");
  assert.equal(r.lastChange.created, 3);
  assert.match(st.audits[0].details, /pré-cadastro com perguntas/);
});

test("estrutura não remove apartamento sem pedir; com removeEmpty só exclui os vazios (regra de 18/12/2026)", async () => {
  // Sem marcar a exclusão: nada sai, nem vazio.
  for (const extra of [{}, { counts: { residents: 1 } }]) {
    const { st, db } = banco([{ block: "A", number: "101", floor: 1 }, { block: "A", number: "102", floor: 1, ...extra }]);
    await assert.rejects(saveStructure(sindico, estrutura([{ floor: 1, numbers: ["101"] }]), db), (e) => e.statusCode === 409 && /manter todas as unidades/.test(e.message) && /A 102/.test(e.message));
    assert.deepEqual(ativos(st), ["101", "102"]);
  }
  // Com removeEmpty: só morador ATIVO barra (regra de 20/12/2026, igual ao "Excluir" da lista).
  {
    const { st, db } = banco([{ block: "A", number: "101", floor: 1 }, { block: "A", number: "102", floor: 1, counts: { residents: 1 } }]);
    await assert.rejects(saveStructure(sindico, estrutura([{ floor: 1, numbers: ["101"] }], { removeEmpty: true }), db), (e) => e.statusCode === 409 && /moradores ativos/.test(e.message) && /A 102/.test(e.message));
    assert.deepEqual(ativos(st), ["101", "102"]);
  }
  // Morador já removido, encomendas, contatos, observações ou status: sai e fica arquivado com o histórico.
  for (const extra of [{ counts: { removedResidents: 1 } }, { counts: { packages: 2 } }, { contacts: 1 }, { notes: "cadeirante" }, { status: "VACANT" }]) {
    const { st, db } = banco([{ block: "A", number: "101", floor: 1 }, { block: "A", number: "102", floor: 1, ...extra }]);
    const r = await saveStructure(sindico, estrutura([{ floor: 1, numbers: ["101"] }], { removeEmpty: true }), db);
    assert.deepEqual(ativos(st), ["101"], JSON.stringify(extra));
    assert.equal(r.summary.removed, 1);
    const arquivado = st.aptos.find((a) => a.number === "102");
    assert.ok(arquivado.deletedAt, "fica arquivado, não apagado");
  }
  // Com removeEmpty e o apartamento vazio: sai da estrutura e é excluído.
  const { st, db } = banco([{ block: "A", number: "101", floor: 1 }, { block: "A", number: "102", floor: 1 }]);
  const r = await saveStructure(sindico, estrutura([{ floor: 1, numbers: ["101"] }], { removeEmpty: true }), db);
  assert.deepEqual(ativos(st), ["101"]);
  assert.equal(r.summary.removed, 1);
});

test("mudar apartamento existente de andar é barrado", async () => {
  const { db } = banco([{ block: "A", number: "101", floor: 1 }]);
  await assert.rejects(saveStructure(sindico, estrutura([{ floor: 2, numbers: ["101"] }], { removeEmpty: true }), db), (e) => e.statusCode === 409 && /mudaria de andar/.test(e.message));
});

test("apartamento removido antes volta reativado (não dá erro de duplicado)", async () => {
  const { st, db } = banco([{ block: "A", number: "101", floor: 1 }, { block: "A", number: "102", floor: 1, deletedAt: new Date() }]);
  const r = await saveStructure(sindico, estrutura([{ floor: 1, numbers: ["101", "102"] }]), db);
  assert.deepEqual(ativos(st), ["101", "102"]);
  assert.equal(r.summary.restored, 1);
  const { db: db2 } = banco([{ block: "A", number: "101", floor: 1 }, { block: "A", number: "102", floor: 1, deletedAt: new Date(), counts: { residents: 1 } }]);
  await assert.rejects(saveStructure(sindico, estrutura([{ floor: 1, numbers: ["101", "102"] }]), db2), (e) => e.statusCode === 409 && /arquivada com histórico/.test(e.message));
});

test("adição rápida cria só o que foi pedido", async () => {
  const { st, db } = banco([{ block: "A", number: "101", floor: 1 }], { structure: { hasBlocks: true, blocks: [{ name: "A", floors: [{ floor: 1, numbers: ["101", "102"] }] }], total: 2 } });
  await saveStructure(sindico, estrutura([{ floor: 1, numbers: ["101", "102", "103"] }], { mode: "QUICK_ADD", onlyCreate: [{ block: "A", number: "103" }] }), db);
  assert.deepEqual(ativos(st), ["101", "103"]);
  await assert.rejects(saveStructure(sindico, estrutura([{ floor: 1, numbers: ["101", "102", "103"] }], { mode: "QUICK_ADD", onlyCreate: [{ block: "A", number: "999" }] }), db), (e) => e.statusCode === 422);
});

test("desfazer volta a estrutura anterior e remove o que foi criado", async () => {
  const anterior = { hasBlocks: true, blocks: [{ name: "A", floors: [{ floor: 1, numbers: ["101", "102"] }] }], total: 2 };
  const { st, db } = banco([{ block: "A", number: "101", floor: 1 }, { block: "A", number: "102", floor: 1 }], { structure: anterior });
  await saveStructure(sindico, estrutura([{ floor: 1, numbers: ["101", "102"] }, { floor: 2, numbers: ["201", "202"] }]), db);
  assert.deepEqual(ativos(st), ["101", "102", "201", "202"]);
  const r = await undoStructure(sindico, db);
  assert.deepEqual(ativos(st), ["101", "102"]);
  assert.deepEqual(st.settings.structure, anterior);
  assert.equal(r.lastChange, null);
  assert.deepEqual(r.summary, { removed: 2, restored: 0 });
  await assert.rejects(undoStructure(sindico, db), (e) => e.statusCode === 409);
});

test("desfazer é bloqueado quando um apartamento novo já recebeu morador", async () => {
  const { st, db } = banco([{ block: "A", number: "101", floor: 1 }]);
  await saveStructure(sindico, estrutura([{ floor: 1, numbers: ["101", "102"] }]), db);
  st.aptos.find((a) => a.number === "102").counts = { residents: 1 };
  await assert.rejects(undoStructure(sindico, db), (e) => e.statusCode === 409 && /A 102/.test(e.message));
  assert.deepEqual(ativos(st), ["101", "102"]);
});

test("somente o síndico desfaz; leitura marca apartamentos com morador ativo", async () => {
  // 103 só tem visitas (histórico): não trava mais a exclusão pela estrutura.
  const { db } = banco([{ block: "A", number: "101", floor: 1, counts: { residents: 1 } }, { block: "A", number: "102", floor: 1 }, { block: "A", number: "103", floor: 1, counts: { visitors: 1 } }]);
  await assert.rejects(undoStructure({ ...sindico, role: "MANAGER" }, db), (e) => e.statusCode === 403);
  const r = await readStructure(sindico, db);
  assert.deepEqual(r.existingUnits.map((u) => [u.number, u.hasData]), [["101", true], ["102", false], ["103", false]]);
  assert.equal((await apartmentsWithData([], db)).size, 0);
});
