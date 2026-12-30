import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ler = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("COMPESA 30/12: porteiro pode chamar a exclusão", () => {
  const r = ler("../src/routes/operational-record.routes.js");
  assert.match(r, /\.delete\("\/:id",portaria,validateOperationalRecordId/);
});

test("COMPESA 30/12: excluir segue a mesma regra de corrigir (próprios, plantão aberto)", () => {
  const s = ler("../src/services/OperationalRecordService.js");
  assert.match(s, /async garantirDoPlantao\(before, user, acao\)/);
  assert.match(s, /await this\.garantirDoPlantao\(before, user, "corrigir"\)/);
  assert.match(s, /await this\.garantirDoPlantao\(before, user, "excluir"\);\n\s*const ok = await operationalRecordRepository\.softDelete/);
  assert.match(s, /AuditLogService\.logDelete/);
});
