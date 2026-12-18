// Garante que relatórios, planilhas e históricos não mostrem códigos em inglês.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { values, reportTable } from "../src/utils/reportWorkspaceCatalog.js";
import { ROTULOS, rotulo, traduzirDetalhesAuditoria } from "../src/utils/rotulosPtBr.js";
import { operationEvents, operatorShiftLog } from "../src/services/OperationalReviewService.js";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const schema = fs.readFileSync(path.join(raiz, "prisma/schema.prisma"), "utf8");
const enums = [...schema.matchAll(/enum (\w+) \{([^}]*)\}/g)].flatMap((m) =>
  m[2].split(/\s+/).filter((v) => /^[A-Z][A-Z0-9_]*$/.test(v)).map((v) => [m[1], v]));

function arquivos(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? arquivos(path.join(dir, e.name)) : e.name.endsWith(".js") ? [path.join(dir, e.name)] : []);
}
const codigo = arquivos(path.join(raiz, "src")).map((f) => fs.readFileSync(f, "utf8")).join("\n");
const modulosEAcoes = [...new Set([...codigo.matchAll(/\b(?:module|action)\s*:\s*"([A-Z][A-Z0-9_]+)"/g)].map((m) => m[1]))];

const portugues = (texto) => !/\b[A-Z]{2,}_[A-Z_]+\b/.test(texto) && !/^[A-Z]{3,}$/.test(texto);

test("todo valor de enum do banco tem tradução para os relatórios", () => {
  const faltando = enums.filter(([, v]) => !values[v]).map(([e, v]) => `${e}.${v}`);
  assert.deepEqual(faltando, [], `Sem tradução: ${faltando.join(", ")}`);
});

test("todo módulo e ação gravados na auditoria têm tradução", () => {
  assert.ok(modulosEAcoes.length > 40, "a varredura do código deveria encontrar os módulos e ações");
  const faltando = modulosEAcoes.filter((v) => !values[v]);
  assert.deepEqual(faltando, [], `Sem tradução: ${faltando.join(", ")}`);
});

test("motivos de encerramento de sessão e ações passadas por variável têm tradução", () => {
  const migracoes = fs.readdirSync(path.join(raiz, "prisma/migrations"), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => path.join(raiz, "prisma/migrations", d.name, "migration.sql"))
    .filter((f) => fs.existsSync(f)).map((f) => fs.readFileSync(f, "utf8")).join("\n");
  const codigos = new Set([
    // motivos gravados por migração (ex.: "revokeReason"='SESSION_POLICY_UPGRADE')
    ...[...migracoes.matchAll(/"revokeReason"\s*=\s*'([A-Z_]+)'/g)].map((m) => m[1]),
    // motivos e ações gravados pelo código
    ...[...codigo.matchAll(/(?:revokeReason|reason|Reason)\s*[:=]\s*(?:[^;,{}]*\?\s*)?"([A-Z][A-Z0-9_]+)"(?:\s*:\s*"([A-Z][A-Z0-9_]+)")?/g)].flatMap((m) => [m[1], m[2]]),
    ...[...codigo.matchAll(/revoke\w*\([^)]*?"([A-Z][A-Z0-9_]+)"/g)].map((m) => m[1]),
    ...[...codigo.matchAll(/\baudit\(\s*\w+\s*,\s*"([A-Z][A-Z0-9_]+)"/g)].map((m) => m[1]),
    ...[...codigo.matchAll(/\baction\s*===\s*"([A-Z][A-Z0-9_]+)"/g)].map((m) => m[1]),
  ].filter(Boolean));
  // A T026 deixou de emitir IDLE_TIMEOUT. Registros anteriores continuam traduzidos.
  assert.equal(ROTULOS.IDLE_TIMEOUT,"Encerrada por inatividade");
  assert.ok(values.IDLE_TIMEOUT && portugues(values.IDLE_TIMEOUT));
  assert.doesNotMatch(fs.readFileSync(path.join(raiz,"src/utils/sessionIdle.js"),"utf8"), /"IDLE_TIMEOUT"/);
  for (const esperado of ["SESSION_POLICY_UPGRADE", "ABSOLUTE_EXPIRY", "PASSWORD_RESET_CONFIRMED"]) assert.ok(codigos.has(esperado), `a varredura deveria achar ${esperado}`);
  const faltando = [...codigos].filter((v) => !values[v]);
  assert.deepEqual(faltando, [], `Sem tradução: ${faltando.join(", ")}`);
});

test("nenhuma descrição gravada usa o código do canal sem traduzir", () => {
  assert.doesNotMatch(codigo, /`\$\{(?:before\.)?channel\}[ :]/);
  assert.doesNotMatch(codigo, /message:`\$\{asset\.name\}: \$\{asset\.status\}`/);
});

test("as traduções estão em português (nenhuma repete o código em inglês)", () => {
  const ruins = Object.entries(ROTULOS).filter(([k, v]) => v === k || !portugues(v)).map(([k]) => k);
  assert.deepEqual(ruins, []);
  assert.equal(rotulo("PICKUP_NO_CODE"), "Retirada sem código");
  assert.equal(rotulo("Texto livre"), "Texto livre");
});

test("tabelas dos relatórios trocam todos os códigos por texto em português", () => {
  const linhas = enums.map(([, v]) => ({ status: v, module: v, action: v, role: v, shift: v, endReason: v }));
  const tabela = reportTable("operations", linhas, "America/Recife");
  const ruins = tabela.rows.flat().filter((c) => !portugues(String(c)));
  assert.deepEqual([...new Set(ruins)], []);
  assert.ok(tabela.columns.every((c) => portugues(c)));
});

test("descrições antigas da auditoria são traduzidas na leitura", () => {
  assert.equal(traduzirDetalhesAuditoria("Retirada confirmada via CODE. Retirado por Ana."), "Retirada confirmada via código de 6 dígitos. Retirado por Ana.");
  assert.equal(traduzirDetalhesAuditoria("Retirada confirmada via QR. Retirado por Ana."), "Retirada confirmada via QR Code. Retirado por Ana.");
  assert.equal(traduzirDetalhesAuditoria("Aviso de encomenda confirmado; canais: EMAIL, WHATSAPP. Credenciais omitidas."), "Aviso de encomenda confirmado; canais: e-mail, WhatsApp. Credenciais omitidas.");
  assert.equal(traduzirDetalhesAuditoria("EMAIL enviado com sucesso."), "E-mail enviado com sucesso.");
  assert.equal(traduzirDetalhesAuditoria("WHATSAPP enviado com sucesso."), "WhatsApp enviado com sucesso.");
  assert.equal(traduzirDetalhesAuditoria("WHATSAPP: destinatário ausente ou sem autorização. Nenhum envio neste canal."), "WhatsApp: destinatário ausente ou sem autorização. Nenhum envio neste canal.");
  assert.equal(traduzirDetalhesAuditoria("Login realizado com sucesso."), "Login realizado com sucesso.");
  assert.equal(traduzirDetalhesAuditoria(null), null);
});

test("novas descrições de retirada e de aviso já são gravadas em português", () => {
  const pacote = fs.readFileSync(path.join(raiz, "src/services/PackageService.js"), "utf8");
  const aviso = fs.readFileSync(path.join(raiz, "src/services/DualChannelPackageNoticeService.js"), "utf8");
  assert.doesNotMatch(pacote, /Retirada confirmada via \$\{data\.method\}\./);
  assert.doesNotMatch(aviso, /canais: \$\{channels\.join/);
});

const user = { id: "11111111-1111-4111-8111-111111111111", condominiumId: "22222222-2222-4222-8222-222222222222", role: "CONDOMINIUM_ADMIN", name: "Síndico" };
const porteiro = "33333333-3333-4333-8333-333333333333";
const linhasAuditoria = [
  { id: "a", userId: porteiro, userName: "Ana", createdAt: new Date(), action: "UPDATE", module: "PACKAGE", details: "Retirada confirmada via CODE. Retirado por Ana." },
  { id: "b", userId: porteiro, userName: "Ana", createdAt: new Date(), action: "SEND_REQUEST", module: "COMMUNICATION", details: "Aviso de encomenda confirmado; canais: EMAIL, WHATSAPP. Credenciais omitidas." },
  { id: "c", userId: porteiro, userName: "Ana", createdAt: new Date(), action: "STATUS_CHANGE", module: "VISITOR", details: "Situação alterada." },
  { id: "d", userId: porteiro, userName: "Ana", createdAt: new Date(), action: "SEND", module: "COMMUNICATION", details: "WHATSAPP enviado com sucesso." },
];
const db = {
  condominium: { findUnique: async () => ({ timezone: "America/Recife" }) },
  user: { findMany: async () => [{ id: porteiro, name: "Ana" }] },
  auditLog: {
    findMany: async () => linhasAuditoria, count: async () => linhasAuditoria.length,
    groupBy: async (q) => (q.by[0] === "module" ? [] : []), create: async () => ({}),
  },
};

test("histórico dos operadores e do plantão chegam à tela em português", async () => {
  for (const r of [await operationEvents(user, "packages", {}, db), await operatorShiftLog(user, {}, db, new Date("2026-12-10T12:00:00Z"))]) {
    for (const item of r.items) {
      assert.ok(portugues(item.details), item.details);
      assert.doesNotMatch(item.details, /\b(CODE|EMAIL|WHATSAPP)\b/);
      assert.ok(item.actionLabel && portugues(item.actionLabel), item.actionLabel);
      assert.ok(item.moduleLabel && portugues(item.moduleLabel), item.moduleLabel);
    }
  }
});
