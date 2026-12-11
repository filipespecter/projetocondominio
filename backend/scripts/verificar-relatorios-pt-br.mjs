// Verificação com dados reais: gera todos os relatórios e exportações de um
// condomínio e procura códigos em inglês no resultado.
// Não grava nada no banco (os registros de auditoria das exportações são ignorados).
//
// Uso (dentro do container do backend):
//   node scripts/verificar-relatorios-pt-br.mjs <usuario-do-sindico> [AAAA-MM-DD-inicio] [AAAA-MM-DD-fim]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import prisma from "../src/config/prisma.js";
import { previewWorkspaceReport } from "../src/services/ReportWorkspaceService.js";
import { subjects, groups, datasets } from "../src/utils/reportWorkspaceCatalog.js";
import exportService, { MODULOS_EXPORTACAO } from "../src/services/DataExportService.js";
import { operatorShiftLog, manualPickups, operationEvents } from "../src/services/OperationalReviewService.js";
import AuditLogService from "../src/services/AuditLogService.js";

const [usuario, inicioArg, fimArg] = process.argv.slice(2);
if (!usuario) { console.error("Informe o usuário do síndico. Ex.: node scripts/verificar-relatorios-pt-br.mjs joao.sindico"); process.exit(2); }
const hoje = new Date().toISOString().slice(0, 10);
const fim = fimArg || hoje;
const inicio = inicioArg || new Date(Date.parse(fim) - 89 * 86400000).toISOString().slice(0, 10);

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const schema = fs.readFileSync(path.join(raiz, "prisma/schema.prisma"), "utf8");
const CODIGOS = new Set([...schema.matchAll(/enum \w+ \{([^}]*)\}/g)].flatMap((m) => m[1].split(/\s+/).filter((v) => /^[A-Z][A-Z0-9_]+$/.test(v))));

// Banco "somente leitura": ignora a gravação da auditoria das exportações.
AuditLogService.createLog = async () => ({});
const db = new Proxy(prisma, { get(alvo, nome) {
  if (nome === "auditLog") return new Proxy(alvo.auditLog, { get(a, m) { return ["create", "createMany", "upsert", "update", "updateMany", "delete", "deleteMany"].includes(m) ? async () => ({}) : a[m].bind(a); } });
  const v = alvo[nome]; return typeof v === "function" ? v.bind(alvo) : v;
} });

// Campos técnicos que a tela traduz ou não mostra.
const IGNORAR = new Set(["id", "userId", "referenceId", "condominiumId", "apartmentId", "config", "subject", "signature", "number", "schemaVersion", "timeZone", "generatedAt", "createdAt", "emittedDay", "logoUrl", "start", "end", "module", "action", "userRole", "group", "content", "expiresAt", "pickupPersonType", "pickupMethod", "status"]);
const achados = new Map();
function olhar(onde, v) {
  if (v == null || typeof v === "number" || typeof v === "boolean" || v instanceof Date) return;
  if (typeof v === "string") {
    for (const t of v.match(/\b[A-Z][A-Z0-9_]{2,}\b/g) || []) if (CODIGOS.has(t) || /^[A-Z]+_[A-Z_]+$/.test(t)) achados.set(`${onde} → ${t}`, v.slice(0, 120));
    if (/^(true|false|null|undefined|NaN|Invalid Date)$/i.test(v.trim())) achados.set(`${onde} → ${v.trim()}`, v);
    return;
  }
  if (Array.isArray(v)) return v.forEach((x) => olhar(onde, x));
  for (const [k, x] of Object.entries(v)) if (!IGNORAR.has(k)) olhar(onde, x);
}

const user = await prisma.user.findFirst({ where: { username: usuario, role: "CONDOMINIUM_ADMIN" }, select: { id: true, condominiumId: true, role: true, name: true } });
if (!user) { console.error(`Síndico "${usuario}" não encontrado.`); process.exit(2); }
const unidade = await prisma.package.findFirst({ where: { condominiumId: user.condominiumId }, select: { apartmentId: true } });
const base = { start: inicio, end: fim, content: "detailed" };
const falhas = []; let gerados = 0;
const rodar = async (nome, fn) => { try { const r = await fn(); gerados++; olhar(nome, r?.model ?? r); } catch (e) { if (e.statusCode && e.statusCode < 500) return; falhas.push(`${nome}: ${e.message}`); } };

for (const [s] of subjects) {
  await rodar(`Relatório ${s}`, () => previewWorkspaceReport(user, { ...base, subject: s, ...(s === "custom" ? { datasets } : {}) }, db));
  if (["executive", "custom"].includes(s)) await rodar(`Relatório ${s} + métricas`, () => previewWorkspaceReport(user, { ...base, subject: s, groups: groups.map(([k]) => k) }, db));
}
if (unidade?.apartmentId) for (const s of ["executive", "residents", "packages", "visitors", "reservations", "occurrences"])
  await rodar(`Relatório ${s} da unidade`, () => previewWorkspaceReport(user, { ...base, subject: s, apartmentId: unidade.apartmentId }, db));
await rodar("Exportação em Excel (6 meses)", () => exportService.exportar(user, { periodo: "180d", modulos: MODULOS_EXPORTACAO.map((m) => m.id) }, null, db));
await rodar("Histórico do plantão", () => operatorShiftLog(user, { from: inicio, to: fim, all: "true" }, db));
await rodar("Retiradas sem código", () => manualPickups(user, {}, db));
for (const k of ["packages", "visitors"]) await rodar(`Histórico dos operadores (${k})`, () => operationEvents(user, k, {}, db));

console.log(`Relatórios gerados: ${gerados} · período ${inicio} a ${fim}`);
if (falhas.length) console.log("\nFalhas ao gerar:\n" + falhas.join("\n"));
if (achados.size) {
  console.log(`\nTextos em inglês encontrados (${achados.size}):`);
  for (const [k, v] of [...achados].sort()) console.log(`- ${k}   "${v}"`);
  console.log("\nObs.: textos digitados pelos usuários (títulos, descrições) aparecem como foram digitados.");
} else console.log("\nNenhum código em inglês encontrado. ✓");
await prisma.$disconnect();
process.exit(falhas.length ? 1 : 0);
