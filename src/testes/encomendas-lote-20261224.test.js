// Recebimento em lote (24/12/2026): leitura HID e rótulo da unidade.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { rotuloUnidade } from "../utils/unidade.js";

const fonte = fs.readFileSync(new URL("../components/RecebimentoLote.jsx", import.meta.url), "utf8");

test("lote: Enter só no campo de leitura, sem captura global de teclas", () => {
  assert.match(fonte, /onKeyDown=\{aoTeclar\}/);
  assert.doesNotMatch(fonte, /(window|document)\.addEventListener\(\s*["']key/);
  assert.match(fonte, />Adicionar</);
});

test("lote: confirmação usa chave única e consulta pela chave após queda", () => {
  assert.match(fonte, /idempotencyKey: chaveAtual/);
  assert.match(fonte, /batchByKey\(chave\)/);
});

test("lote: estilos restritos ao componente", () => {
  const css = fs.readFileSync(new URL("../components/RecebimentoLote.css", import.meta.url), "utf8");
  const seletores = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@media[^{]*\{/g, "").match(/(^|\})\s*([^{}@]+)\{/g) || [];
  for (const s of seletores) for (const parte of s.replace(/[{}]/g, "").split(",")) assert.match(parte.trim(), /^\.ic-lote/, parte);
});

test("lote: unidade sem bloco real não mostra 'Bloco Sem bloco'", () => {
  assert.equal(rotuloUnidade({ block: "Sem bloco", number: "101" }), "Apto 101");
  assert.equal(rotuloUnidade({ block: "A", number: "101" }), "Bloco A · Apto 101");
});
