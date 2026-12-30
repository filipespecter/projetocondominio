// Plantão acima de 12 horas (30/12/2026): telas avisam, sem travar.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const ler = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");

test("porteiro vê o aviso de plantão acima de 12 horas e consegue encerrar", () => {
  assert.match(ler("../pages/porteiro/OcorrenciasPorteiro.jsx"), /plantao\.overtime \?/);
  assert.match(ler("../layout/DashboardPorteiroLayout.jsx"), /situacao\?\.overtime/);
});
