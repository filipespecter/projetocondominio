import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Password from "../src/utils/Password.js";
import { previewWipe, executeWipe, ultimoBackupCompleto, fraseConfirmacao, ITENS_APAGADOS } from "../src/services/CondominiumWipeService.js";
import { lerPeriodo, MODULOS_EXPORTACAO } from "../src/services/DataExportService.js";

const CID = "11111111-1111-4111-8111-111111111111";
const sindico = { id: "u1", name: "Síndico", role: "CONDOMINIUM_ADMIN", condominiumId: CID };
const raiz = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

async function banco({ backupHorasAtras = 1, completo = true, senha = "Sindico#2026" } = {}) {
  const hash = await Password.hash(senha);
  const chamadas = { raw: [], updateMany: [], audits: [], settings: null, deleteMany: [] };
  const modelo = (nome) => ({
    count: async () => 2,
    updateMany: async (q) => { chamadas.updateMany.push([nome, q]); return { count: 2 }; },
    deleteMany: async (q) => { chamadas.deleteMany.push([nome, q]); return { count: 1 }; },
  });
  const tx = {
    $executeRaw: async (strings, ...vals) => { chamadas.raw.push(strings.join("?")); return 1; },
    condominium: { findUnique: async () => ({ name: "Residencial Sol", settings: { structure: { x: 1 }, structureLastChange: {}, tema: "roxo" } }), update: async ({ data }) => { chamadas.settings = data.settings; } },
    user: {
      count: async () => 3,
      findFirst: async () => ({ username: "andre", email: "andre@sol.com", passwordHash: hash, lockedUntil: null }),
      findMany: async () => [{ id: "r1" }, { id: "d1" }],
    },
    authSession: modelo("authSession"),
    packagePickupSecret: modelo("packagePickupSecret"),
    shiftHandover: modelo("shiftHandover"),
    auditLog: {
      findMany: async () => backupHorasAtras == null ? [] : [{ createdAt: new Date(Date.now() - backupHorasAtras * 3600e3), userName: "Síndico", afterData: { periodo: "tudo", completo } }],
      create: async ({ data }) => { chamadas.audits.push(data); },
    },
  };
  for (const i of ITENS_APAGADOS) tx[i.modelo] = modelo(i.modelo);
  return { chamadas, db: { ...tx, $transaction: (fn) => fn(tx) } };
}
const corpo = (mud = {}) => ({ confirmation: "APAGAR TUDO Residencial Sol", username: "andre", password: "Sindico#2026", backupConfirmed: true, ...mud });

test("exportação aceita 'todo o histórico' e cobre visitantes, ocorrências, prestadores e ativos", () => {
  assert.equal(lerPeriodo("tudo").id, "tudo");
  for (const id of ["visitantes", "ocorrencias", "prestadores", "ativos"]) assert.ok(MODULOS_EXPORTACAO.some((m) => m.id === id), id);
});

test("prévia mostra o que será apagado, o que fica e o backup", async () => {
  const { db } = await banco();
  const p = await previewWipe(sindico, db);
  assert.equal(p.frase, "APAGAR TUDO Residencial Sol");
  assert.equal(p.itens.length, ITENS_APAGADOS.length);
  assert.equal(p.acessos, 3);
  assert.ok(p.backup.valido);
  assert.ok(p.mantidos.some((m) => /assinatura/i.test(m)));
  await assert.rejects(previewWipe({ ...sindico, role: "MANAGER" }, db), (e) => e.statusCode === 403);
});

test("backup: precisa ser completo e das últimas 24 horas", async () => {
  assert.equal((await ultimoBackupCompleto(CID, (await banco({ backupHorasAtras: null })).db)), null);
  assert.equal((await ultimoBackupCompleto(CID, (await banco({ backupHorasAtras: 30 })).db)).valido, false);
  assert.equal((await ultimoBackupCompleto(CID, (await banco({ completo: false })).db)), null);
});

test("apagar é recusado sem confirmação do backup, com senha errada, sem backup ou com frase errada", async () => {
  let b = await banco();
  await assert.rejects(executeWipe(sindico, corpo({ backupConfirmed: false }), null, b.db), (e) => e.statusCode === 422 && /backup/.test(e.message));
  await assert.rejects(executeWipe(sindico, corpo({ password: "errada" }), null, b.db), (e) => e.statusCode === 403);
  assert.equal(b.chamadas.audits.at(-1).action, "DENIED");
  await assert.rejects(executeWipe(sindico, corpo({ username: "outro" }), null, b.db), (e) => e.statusCode === 403);
  await assert.rejects(executeWipe({ ...sindico, role: "MANAGER" }, corpo(), null, b.db), (e) => e.statusCode === 403);
  b = await banco({ backupHorasAtras: 30 });
  await assert.rejects(executeWipe(sindico, corpo(), null, b.db), (e) => e.statusCode === 409 && /backup completo/.test(e.message));
  b = await banco({ backupHorasAtras: null });
  await assert.rejects(executeWipe(sindico, corpo(), null, b.db), (e) => e.statusCode === 409);
  b = await banco();
  await assert.rejects(executeWipe(sindico, corpo({ confirmation: "apagar tudo residencial sol" }), null, b.db), (e) => e.statusCode === 422 && /APAGAR TUDO Residencial Sol/.test(e.message));
  assert.equal(b.chamadas.raw.filter((r) => r.trim().startsWith("UPDATE")).length, 0);
  assert.equal(b.chamadas.updateMany.length, 0);
});

test("apagar com tudo certo: apaga, libera números e logins, encerra sessões e audita", async () => {
  const b = await banco();
  const r = await executeWipe(sindico, corpo({ username: "ANDRE@SOL.COM" }), { ipAddress: "1.2.3.4" }, b.db);
  assert.equal(r.acessos, 2);
  const raw = b.chamadas.raw.join("\n");
  assert.match(raw, /UPDATE "User" SET "username" = "username" \|\| \?/);
  assert.match(raw, /'RESIDENT','DOORMAN'/);
  assert.match(raw, /UPDATE "Apartment" SET "number" = "number" \|\| \?/);
  assert.match(raw, /UPDATE "Doorman" SET "code"/);
  const modelos = b.chamadas.updateMany.map(([m]) => m);
  for (const m of ["package", "visitor", "reservation", "resident", "notice", "occurrence", "expense", "authSession", "shiftHandover"]) assert.ok(modelos.includes(m), m);
  assert.ok(!modelos.includes("apartment") && !modelos.includes("doorman"));
  assert.deepEqual(b.chamadas.deleteMany.map(([m]) => m), ["packagePickupSecret"]);
  assert.deepEqual(b.chamadas.settings, { tema: "roxo" });
  const audit = b.chamadas.audits.at(-1);
  assert.equal(audit.module, "CONDOMINIUM_WIPE"); assert.equal(audit.action, "DELETE"); assert.equal(audit.ipAddress, "1.2.3.4");
  assert.equal(fraseConfirmacao(" Residencial Sol "), "APAGAR TUDO Residencial Sol");
});

test("rotas protegidas: só síndico mestre, origem confiável, limite de tentativas e bloqueio no suporte", () => {
  const rotas = fs.readFileSync(path.join(raiz, "src/routes/configuration.routes.js"), "utf8");
  assert.match(rotas, /routes\.post\("\/wipe",master,requireTrustedOrigin,resetLimiter/);
  assert.match(rotas, /supportSessionId\)throw new ApiError\("Durante o suporte/);
});
