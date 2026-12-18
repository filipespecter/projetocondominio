import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createResidentSchema, updateResidentSchema } from "../src/validators/residentValidator.js";

const base = { name: "Morador Teste", username: "moradorteste01", apartmentId: "11111111-1111-4111-8111-111111111111", createAccess: false };
const futuro = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);

test("cadastro de morador aceita sem data de nascimento (ausente, vazia ou null)", () => {
  for (const birthDate of [undefined, "", "   ", null]) {
    const r = createResidentSchema.safeParse({ ...base, birthDate });
    assert.equal(r.success, true, `birthDate=${JSON.stringify(birthDate)}`);
    assert.ok(r.data.birthDate == null);
  }
});

test("data de nascimento preenchida continua validada", () => {
  assert.equal(createResidentSchema.safeParse({ ...base, birthDate: "1990-05-10" }).data.birthDate, "1990-05-10");
  assert.equal(createResidentSchema.safeParse({ ...base, birthDate: futuro }).success, false);
  assert.equal(createResidentSchema.safeParse({ ...base, birthDate: "1890-01-01" }).success, false);
  assert.equal(createResidentSchema.safeParse({ ...base, birthDate: "2020-02-31" }).success, false);
});

test("edição permite manter (ausente) ou limpar (vazio/null) a data", () => {
  assert.equal(updateResidentSchema.safeParse({ name: "Outro Nome" }).data.birthDate, undefined);
  assert.equal(updateResidentSchema.safeParse({ birthDate: "" }).data.birthDate, null);
  assert.equal(updateResidentSchema.safeParse({ birthDate: null }).data.birthDate, null);
});

test("tela do síndico: campo opcional e envia null quando vazio", () => {
  const tela = fs.readFileSync(new URL("../../src/pages/sindico/Moradores.jsx", import.meta.url), "utf8");
  assert.match(tela, /rotuloCampo\("Data de nascimento", "dataNascimento"\)/);
  assert.match(tela, /\(opcional\)/);
  assert.doesNotMatch(tela, /Informe a data de nascimento do morador/);
  assert.match(tela, /birthDate: novoMorador\.dataNascimento \|\| null/);
});
