import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { requestRecovery, confirmRecovery } from "../src/services/PasswordRecoveryService.js";

const raiz = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "..");
const ler = (f) => fs.readFileSync(path.join(raiz, f), "utf8");

test("porteiro não recupera senha por e-mail: o síndico redefine", async () => {
  for (const fn of [requestRecovery, confirmRecovery]) {
    await assert.rejects(fn({ portalType: "porteiro", email: "p@example.com" }, null, {}), (e) => e.statusCode === 403 && /síndico/.test(e.message));
  }
  const login = ler("src/pages/login.jsx");
  assert.match(login, /tipo === "porteiro"\) \{ setAvisoSenhaPorteiro\(true\); return; \}/);
  assert.match(login, /Porteiros › Editar/);
});

test("editar apartamento não altera bloco, número e andar", () => {
  const ap = ler("src/pages/sindico/Apartamentos.jsx");
  assert.match(ap, /apartmentApi\.update\(editId, \{ status: payload\.status \}\)/);
  assert.equal((ap.match(/disabled=\{editId !== null\}/g) ?? []).length, 3);
});

test("resumo do desconto fica fora da linha de campos da cobrança", () => {
  const fin = ler("src/pages/platform/PlatformFinance.jsx");
  const grade = fin.slice(fin.indexOf("<div style={styles.formGrid}>"), fin.indexOf("styles.amountSummary"));
  assert.match(grade, /Criar cobrança/);
  assert.match(fin, /amountSummary: \{/);
});

test("pré-cadastro: números informados pelo síndico, aviso para continuar e nada é removido", () => {
  const a = ler("src/components/estrutura/AssistenteEstrutura.jsx");
  assert.match(a, /Estrutura montada! Continue a configuração\./);
  assert.match(a, /removeEmpty: false/);
  assert.match(a, /Estou ciente/);
  assert.doesNotMatch(a, /serão removidos/);
  const m = ler("src/components/CondominiumStructure.jsx");
  // Desde 18/12/2026: o editor manual pode excluir apartamentos VAZIOS que ficaram fora, só com confirmação.
  assert.match(m, /removeEmpty:excluirVazios/);
  assert.doesNotMatch(m, /Remover apartamentos vazios que saírem da estrutura/);
});

test("senha temporária do morador aparece ao gerar e tem o olhinho", () => {
  const r = ler("src/components/ResidentAccess.jsx");
  assert.match(r, /<SenhaInput key=\{gerada\} mostrar=\{done\|\|gerada>0\}/);
  assert.match(ler("src/components/SenhaInput.jsx"), /mostrar = false/);
});
