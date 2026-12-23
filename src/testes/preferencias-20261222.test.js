import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ler = (c) => readFileSync(new URL(c, import.meta.url), "utf8");

test("Apartamentos: a ordem escolhida fica salva no usuário (servidor)", () => {
  const t = ler("../pages/sindico/Apartamentos.jsx");
  assert.match(t, /api\.get\("\/v1\/auth\/preferences\/apartamentos"\)/);
  assert.match(t, /api\.put\("\/v1\/auth\/preferences\/apartamentos", \{ ordem: v \}\)/);
  assert.match(t, /const ordem = params\.get\("ordem"\) \|\| ordemSalva \|\| "original"/);
  assert.doesNotMatch(t, /localStorage/);
});

test("painel da estrutura: última linha não encosta na borda e respiro igual entre os blocos", () => {
  const css = ler("../components/estrutura/assistenteEstrutura.css");
  assert.match(css, /#ic-condominium-structure>\.ic-estrutura-desfazer:last-child,/);
  assert.match(css, /\{margin-bottom:24px\}/);
  assert.match(css, /#ic-condominium-structure \.ic-estrutura-desfazer\{margin-top:14px;justify-content:space-between/);
});
