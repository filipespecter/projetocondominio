import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { montarEstruturaDasRespostas, reconciliarComExistentes, unidadesDaEstrutura, respostasPadrao } from "../utils/estruturaAndares.js";

const respostas = (blocos) => ({ ...respostasPadrao(), tipo: "BLOCOS", blocos: { quantidade: blocos, nomeacao: "LETRAS", nomes: [] }, padrao: { ...respostasPadrao().padrao, andares: 2, aptosPorAndar: 2 } });
const existentesDe = (letras, comDados = []) => letras.flatMap((b) => ["101", "102", "201", "202"].map((n) => ({ block: b, number: n, floor: Number(n[0]), hasData: comDados.includes(`${b} ${n}`) })));

test("refazer de 5 para 4 blocos: o bloco E vazio sai da estrutura (será excluído)", () => {
  const r = reconciliarComExistentes(montarEstruturaDasRespostas(respostas(4)), existentesDe(["A", "B", "C", "D", "E"]));
  assert.deepEqual(r.estrutura.blocks.map((b) => b.name), ["A", "B", "C", "D"]);
  assert.deepEqual(r.remover.map((u) => `${u.block} ${u.number}`), ["E 101", "E 102", "E 201", "E 202"]);
  assert.equal(unidadesDaEstrutura(r.estrutura).length, 16);
});

test("refazer de 5 para 4 blocos: apartamento do bloco E com morador continua", () => {
  const r = reconciliarComExistentes(montarEstruturaDasRespostas(respostas(4)), existentesDe(["A", "B", "C", "D", "E"], ["E 101"]));
  assert.deepEqual(r.mantidosComDados.map((u) => `${u.block} ${u.number}`), ["E 101"]);
  assert.deepEqual(r.remover.map((u) => `${u.block} ${u.number}`), ["E 102", "E 201", "E 202"]);
});

test("assistente exclui os vazios com confirmação e manda removeEmpty", () => {
  const a = readFileSync(new URL("../components/estrutura/AssistenteEstrutura.jsx", import.meta.url), "utf8");
  assert.match(a, /reconciliarComExistentes\(m, existentes, \{ manterVazios: false \}\)/);
  assert.match(a, /removeEmpty: resumo\.remover\.length > 0/);
  assert.match(a, /Salvar e excluir/);
  assert.match(a, /resumo\.remover\.some\(\(e\) => e\.hasData\)/);
});
