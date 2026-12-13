import test from "node:test";
import assert from "node:assert/strict";
import DataExportService, {
  PERIODOS_EXPORTACAO,
  MODULOS_EXPORTACAO,
  lerPeriodo,
  lerModulos,
  filtroPeriodo,
} from "../src/services/DataExportService.js";
import AuditLogService from "../src/services/AuditLogService.js";

const CONDO = "11111111-1111-4111-8111-111111111111";
const sindico = { id: "u1", name: "Síndico", role: "CONDOMINIUM_ADMIN", condominiumId: CONDO };
const horasAtras = (h) => new Date(Date.now() - h * 3600 * 1000);

test("períodos, tipos e validações", () => {
  assert.deepEqual(PERIODOS_EXPORTACAO.map((p) => p.id), ["24h", "3d", "7d", "30d", "90d", "180d", "tudo"]);
  assert.equal(MODULOS_EXPORTACAO.length, 15);
  assert.throws(() => lerPeriodo("1ano"), /período válido/);
  assert.throws(() => lerModulos([]), /pelo menos um/);
  assert.throws(() => lerModulos(["senhas"]), /inválido/);
  assert.deepEqual(lerModulos(["avisos", "apartamentos"]).map((m) => m.id), ["apartamentos", "avisos"]);
});

test("filtro pega o que foi criado, alterado ou excluído no período, só deste condomínio", () => {
  const desde = new Date("2026-11-25T00:00:00Z");
  const ate = new Date("2026-12-02T00:00:00Z");
  const f = filtroPeriodo(CONDO, desde, ate);
  assert.equal(f.condominiumId, CONDO);
  assert.deepEqual(f.OR.map((o) => Object.keys(o)[0]), ["createdAt", "updatedAt", "deletedAt"]);
  assert.deepEqual(f.OR[0].createdAt, { gte: desde, lte: ate });
});

test("somente o síndico mestre exporta", async () => {
  await assert.rejects(() => DataExportService.exportar({ ...sindico, role: "MANAGER" }, { periodo: "7d", modulos: ["avisos"] }), /síndico mestre/);
});

test("linhas trazem o movimento e não expõem CPF nem caminho de arquivo", async (t) => {
  t.mock.method(AuditLogService, "createLog", async () => ({}));
  const db = {
    supplier: {
      findMany: async () => [
        { legalName: "Joana", entityType: "INDIVIDUAL", document: "52998224725", status: "ACTIVE", createdAt: horasAtras(2), updatedAt: horasAtras(2), deletedAt: null },
        { legalName: "Limpa LTDA", entityType: "COMPANY", document: "11222333000181", status: "INACTIVE", createdAt: horasAtras(500), updatedAt: horasAtras(1), deletedAt: horasAtras(1) },
      ],
    },
    contract: {
      findMany: async () => [
        { contractKind: "CONTRACT", serviceType: "Limpeza", description: "x", valueInCents: 150050, startDate: new Date("2026-12-01"), status: "ACTIVE", autoRenew: false, documentFilePath: "uploads/contracts/a.pdf", supplier: { legalName: "Limpa LTDA" }, createdAt: horasAtras(500), updatedAt: horasAtras(3), deletedAt: null },
      ],
    },
    condominium: { findFirst: async () => ({ name: "Residencial Teste" }) },
  };
  const r = await DataExportService.exportar(sindico, { periodo: "24h", modulos: ["fornecedores", "contratos"] }, null, db);
  const [fornecedores, contratos] = r.abas;
  const mov = fornecedores.colunas.indexOf("Movimento");
  const doc = fornecedores.colunas.indexOf("CNPJ");
  assert.equal(fornecedores.linhas[0][mov], "Novo");
  assert.equal(fornecedores.linhas[0][doc], "", "CPF de pessoa física não sai");
  assert.equal(fornecedores.linhas[1][mov], "Excluído");
  assert.equal(fornecedores.linhas[1][doc], "11222333000181");
  assert.equal(contratos.linhas[0][contratos.colunas.indexOf("Movimento")], "Alterado");
  assert.equal(contratos.linhas[0][contratos.colunas.indexOf("Valor (R$)")], 1500.5);
  assert.equal(contratos.linhas[0][contratos.colunas.indexOf("Documento anexado")], "Sim");
  const texto = JSON.stringify(r);
  assert.ok(!texto.includes("52998224725") && !texto.includes("uploads/"));
  assert.equal(r.total, 3);
});
