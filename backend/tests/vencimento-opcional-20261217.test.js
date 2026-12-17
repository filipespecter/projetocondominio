import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createContractSchema } from "../src/validators/contractValidator.js";
import contracts from "../src/services/ContractService.js";

const base = { supplierId: "11111111-1111-4111-8111-111111111111", contractKind: "CONTRACT", serviceType: "Elevadores", description: "Manutenção preventiva mensal", startDate: "2026-09-20" };

test("contrato recorrente sem vencimento (ausente, vazio ou null) é aceito", () => {
  for (const endDate of [undefined, "", null]) {
    const r = createContractSchema.safeParse({ ...base, endDate });
    assert.equal(r.success, true, `endDate=${JSON.stringify(endDate)}`);
    assert.equal(r.data.endDate ?? null, null);
  }
});

test("vencimento preenchido continua sem poder ser antes do início", () => {
  assert.equal(createContractSchema.safeParse({ ...base, endDate: "2027-09-20" }).success, true);
  assert.equal(createContractSchema.safeParse({ ...base, endDate: "2026-09-19" }).success, false);
});

test("contrato sem vencimento fica Ativo, sem prazo e fora dos alertas de vencimento", () => {
  const c = contracts.decorate({ contractKind: "CONTRACT", status: "ACTIVE", endDate: null });
  assert.equal(c.status, "ACTIVE");
  assert.equal(c.daysUntilExpiration, null);
  const svc = fs.readFileSync(new URL("../src/services/ContractService.js", import.meta.url), "utf8");
  assert.doesNotMatch(svc, /Informe o vencimento do contrato/);
  const repo = fs.readFileSync(new URL("../src/repositories/ContractRepository.js", import.meta.url), "utf8");
  assert.match(repo, /endDate: \{ not: null/);
});

test("tela de contratos: vencimento opcional e card mostra 'Sem vencimento'", () => {
  const tela = fs.readFileSync(new URL("../../src/pages/sindico/Contratos.jsx", import.meta.url), "utf8");
  assert.match(tela, /Vencimento \(opcional\)/);
  assert.doesNotMatch(tela, /Informe o vencimento do contrato/);
  assert.match(tela, /Sem vencimento/);
});
