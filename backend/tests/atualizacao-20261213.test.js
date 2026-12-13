import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { passwordPolicyError, validatePasswordPolicy, PASSWORD_MIN_LENGTH } from "../src/utils/PasswordPolicy.js";
import { passwordField } from "../src/validators/passwordSchema.js";
import { validateStructure, mergeFloors } from "../src/services/CondominiumStructureService.js";
import { deleteClient } from "../src/services/ClientDeletionService.js";

const raiz = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const arquivos = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? arquivos(path.join(dir, e.name)) : e.name.endsWith(".js") ? [path.join(dir, e.name)] : []);

test("regra única de senha: 8 caracteres e 1 especial", () => {
  assert.equal(PASSWORD_MIN_LENGTH, 8);
  assert.match(passwordPolicyError("Ab#1234"), /pelo menos 8/);
  assert.match(passwordPolicyError("Abcd1234"), /caractere especial/);
  assert.match(passwordPolicyError("Senha@123"), /muito comum/);
  assert.match(passwordPolicyError("!!!!!!!!"), /muito comum/);
  assert.equal(passwordPolicyError("Predio#21"), null);
  assert.throws(() => validatePasswordPolicy("curta!"), (e) => e.statusCode === 400);
  assert.equal(validatePasswordPolicy("Portaria-2026"), "Portaria-2026");
  assert.equal(passwordField().safeParse("Abcd1234").success, false);
  assert.equal(passwordField().safeParse("Abcd@1234").success, true);
  assert.equal(passwordField().safeParse(undefined).success, false);
});

test("nenhuma validação do backend exige mais 12 caracteres", () => {
  const achados = arquivos(path.join(raiz, "src")).filter((f) => /12 caracteres|\.min\(\s*12\b|length\s*<\s*12\b|entre 12 e 128/.test(fs.readFileSync(f, "utf8")));
  assert.deepEqual(achados, []);
});

test("todos os fluxos de senha usam a regra única", () => {
  const ler = (f) => fs.readFileSync(path.join(raiz, f), "utf8");
  for (const f of ["src/services/UserService.js", "src/services/PlatformUserService.js", "src/services/PlatformCondominiumApprovalService.js", "src/services/AuthService.js", "src/services/PasswordRecoveryService.js", "src/services/clientPasswordReset.js"]) assert.match(ler(f), /validatePasswordPolicy/, f);
  for (const f of ["src/validators/authValidator.js", "src/validators/platformUserValidator.js", "src/validators/platformCondominiumApprovalValidator.js", "src/validators/residentValidator.js", "src/validators/doormanValidator.js"]) assert.match(ler(f), /passwordField\(/, f);
});

test("estrutura: andar repetido vira um andar só; apartamento repetido continua bloqueado", () => {
  assert.deepEqual(mergeFloors([{ floor: 2, numbers: ["201"] }, { floor: 1, numbers: ["101"] }, { floor: 1, numbers: ["102", "103"] }]), [{ floor: 1, numbers: ["101", "102", "103"] }, { floor: 2, numbers: ["201"] }]);
  const r = validateStructure({ hasBlocks: false, blocks: [{ name: "", floors: [{ floor: 1, numbers: ["100", "101", "102", "103"] }, { floor: 1, numbers: ["104"] }, { floor: 2, numbers: ["201", "202"] }] }] });
  assert.equal(r.total, 7);
  assert.equal(r.blocks[0].floors.length, 2);
  assert.throws(() => validateStructure({ hasBlocks: false, blocks: [{ name: "", floors: [{ floor: 1, numbers: ["101"] }, { floor: 1, numbers: ["101"] }] }] }), /unidades duplicadas/);
});

function fakeDb(condo) {
  const chamadas = [];
  const tx = {
    $executeRaw: async () => {},
    condominium: { findFirst: async () => condo, update: async (q) => { chamadas.push(["condominium.update", q]); return {}; } },
    subscription: { updateMany: async (q) => { chamadas.push(["subscription.updateMany", q]); return { count: 1 }; } },
    charge: { updateMany: async (q) => { chamadas.push(["charge.updateMany", q]); return { count: 2 }; } },
    user: { findMany: async () => [{ id: "u1" }, { id: "u2" }], updateMany: async (q) => { chamadas.push(["user.updateMany", q]); return { count: 2 }; } },
    authSession: { updateMany: async (q) => { chamadas.push(["authSession.updateMany", q]); return { count: 3 }; } },
    auditLog: { create: async (q) => { chamadas.push(["auditLog.create", q]); return {}; } },
  };
  return { chamadas, db: { $transaction: (fn) => fn(tx) } };
}
const ID = "11111111-1111-4111-8111-111111111111";
const admin = { id: "a1", name: "Admin", role: "PLATFORM_ADMIN" };

test("exclusão de cliente exige perfil e o nome exato", async () => {
  const { db, chamadas } = fakeDb({ id: ID, name: "Residencial Sol", status: "ACTIVE" });
  await assert.rejects(deleteClient({ actor: { id: "s", role: "PLATFORM_SUPPORT" }, condominiumId: ID, confirmName: "Residencial Sol" }, { db }), (e) => e.statusCode === 403);
  await assert.rejects(deleteClient({ actor: admin, condominiumId: ID, confirmName: "Residencial" }, { db }), (e) => e.statusCode === 422);
  await assert.rejects(deleteClient({ actor: admin, condominiumId: "x", confirmName: "Residencial Sol" }, { db }), (e) => e.statusCode === 400);
  assert.equal(chamadas.length, 0);
  const vazio = fakeDb(null);
  await assert.rejects(deleteClient({ actor: admin, condominiumId: ID, confirmName: "x" }, { db: vazio.db }), (e) => e.statusCode === 404);
});

test("exclusão de cliente cancela assinatura e cobranças, bloqueia usuários e audita", async () => {
  const { db, chamadas } = fakeDb({ id: ID, name: "Residencial Sol", status: "ACTIVE" });
  const r = await deleteClient({ actor: admin, condominiumId: ID, confirmName: "  residencial   sol ", reason: "Contrato encerrado" }, { db });
  assert.deepEqual(r, { condominiumId: ID, name: "Residencial Sol", canceledSubscriptions: 1, canceledCharges: 2, disabledUsers: 2 });
  const mapa = Object.fromEntries(chamadas.map(([k, v]) => [k, v]));
  assert.equal(mapa["condominium.update"].data.status, "CANCELED");
  assert.ok(mapa["condominium.update"].data.deletedAt instanceof Date);
  assert.deepEqual(mapa["charge.updateMany"].where.status.in, ["PENDING", "OVERDUE"]);
  assert.equal(mapa["user.updateMany"].data.status, "INACTIVE");
  assert.deepEqual(mapa["user.updateMany"].data.securityVersion, { increment: 1 });
  assert.equal(mapa["authSession.updateMany"].data.revokeReason, "CLIENT_DELETED");
  assert.match(mapa["auditLog.create"].data.details, /Contrato encerrado/);
  assert.equal(mapa["auditLog.create"].data.module, "PLATFORM_CLIENT");
});

test("rota de exclusão e troca de plano com valor estão protegidas", () => {
  const rotas = fs.readFileSync(path.join(raiz, "src/routes/platform-condominium.routes.js"), "utf8");
  assert.match(rotas, /\.delete\("\/:id", platformManagementMiddleware, requireTrustedOrigin/);
  const servico = fs.readFileSync(path.join(raiz, "src/services/PlatformCondominiumService.js"), "utf8");
  assert.match(servico, /changeClientPlan\(condominiumId, planId, platformAdmin, requestContext = null, options = \{\}\)/);
  assert.match(servico, /valor mensal válido/);
});

test("cadastro de porteiro não quebra quando o código automático já foi de um porteiro excluído", () => {
  const servico = fs.readFileSync(path.join(raiz, "src/services/DoormanService.js"), "utf8");
  assert.match(servico, /takenByDeleted/);
  assert.match(servico, /Este código pertenceu a um porteiro excluído/);
});
