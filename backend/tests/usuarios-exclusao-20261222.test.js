import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ler = (c) => readFileSync(new URL(`../${c}`, import.meta.url), "utf8");
const { seguePadrao, usuarioEmUso, contaExcluida } = await import("../src/services/UsernameService.js");
const { excluirCadastroEUsuario, usuarioAposentado } = await import("../src/services/UserPurgeService.js");

test("padrão de usuário: js1 fica fora; nome + outro + sigla + número segue", () => {
  assert.equal(seguePadrao("js1", { nome: "José Suárez", sigla: "ret" }), false);
  assert.equal(seguePadrao("linhares", { nome: "Maria Linhares", sigla: "ret" }), false);
  assert.equal(seguePadrao("josesuaret01", { nome: "José Suárez", sigla: "ret" }), true);
  assert.equal(seguePadrao("carlosferrrvi01", { nome: "Carlos Eduardo Ferreira", sigla: "vi" }), true);
  assert.equal(seguePadrao("joaoret01", { nome: "Maria Linhares", sigla: "ret" }), false);
});

function bancoFalso({ contas, cadastros }) {
  return {
    user: {
      findMany: async ({ where }) => contas.filter((c) => c.username === where.username.equals && c.id !== where.id?.not).map(({ id }) => ({ id })),
      findUnique: async ({ where }) => contas.find((c) => c.id === where.id) ?? null,
    },
    resident: { count: async ({ where }) => cadastros.filter((c) => c.userId === where.userId && (where.deletedAt === undefined || (where.deletedAt === null ? !c.deletedAt : true))).length },
    doorman: { count: async () => 0 },
  };
}

test("nome de conta excluída fica livre; conta ativa continua bloqueando", async () => {
  const db = bancoFalso({
    contas: [{ id: "u1", username: "linhares", role: "RESIDENT", deletedAt: null }, { id: "u2", username: "ativo01", role: "RESIDENT", deletedAt: null }],
    cadastros: [{ userId: "u1", deletedAt: new Date() }, { userId: "u2", deletedAt: null }],
  });
  assert.equal(await contaExcluida("u1", db), true);
  assert.equal(await usuarioEmUso("linhares", { db }), false);
  assert.equal(await usuarioEmUso("ativo01", { db }), true);
});

test("exclusão: sem histórico apaga cadastro e usuário; com histórico arquiva e libera o acesso", async () => {
  const feito = [];
  const base = (historico) => ({
    $queryRaw: async () => (historico ? [{ tabela: "Package", coluna: "expectedByResidentId", regra: "SET NULL" }] : []),
    $queryRawUnsafe: async () => [{ total: historico ? 1 : 0 }],
    $transaction: async (fn) => fn(base(historico)),
    resident: { count: async () => 0, delete: async () => feito.push("apaga morador"), update: async () => feito.push("arquiva morador") },
    doorman: { count: async () => 0 },
    user: { delete: async () => feito.push("apaga usuário"), update: async ({ data }) => { feito.push(`libera ${data.username}`); return data; } },
    authSession: { deleteMany: async () => feito.push("sessões") },
  });
  const r1 = await excluirCadastroEUsuario({ tabela: "Resident", cadastroId: "r1", userId: "11111111-2222-3333-4444-555555555555", db: base(false) });
  assert.equal(r1.definitivo, true);
  assert.deepEqual(feito.splice(0), ["apaga morador", "apaga usuário"]);
  const r2 = await excluirCadastroEUsuario({ tabela: "Resident", cadastroId: "r1", userId: "11111111-2222-3333-4444-555555555555", db: base(true) });
  assert.equal(r2.definitivo, false);
  assert.deepEqual(feito, ["arquiva morador", "sessões", `libera ${usuarioAposentado("11111111-2222-3333-4444-555555555555")}`]);
  assert.equal(usuarioAposentado("11111111-2222-3333-4444-555555555555").length, 15);
});

test("morador e porteiro usam a exclusão definitiva; e-mail de conta excluída fica livre", () => {
  for (const [arq, tabela] of [["src/services/ResidentService.js", "Resident"], ["src/services/DoormanService.js", "Doorman"]]) {
    const s = ler(arq);
    assert.match(s, new RegExp(`excluirCadastroEUsuario\\(\\{\\s*tabela: "${tabela}"`));
    assert.match(s, /excluído definitivamente/);
  }
  const u = ler("src/services/UserService.js");
  assert.match(u, /await contaExcluida\(existingEmail\.id\)/);
  assert.match(u, /await liberarAcesso\(existingEmail\.id\)/);
  assert.match(ler("src/routes/username.routes.js"), /usernameRoutes\.get\("\/pattern"/);
});
