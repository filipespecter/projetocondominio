import test from "node:test";
import assert from "node:assert/strict";
import {
  respostasPadrao, montarEstruturaDasRespostas, montarNumeracao, sugerirNumeracao, alterarVaga,
  validarNumeracao, vagasEmBranco, unidadesDaEstrutura, rotulosDoTipo,
} from "../utils/estruturaAndares.js";

const R = (mud = {}) => { const b = respostasPadrao(); return { ...b, ...mud, padrao: { ...b.padrao, ...(mud.padrao || {}) }, blocos: { ...b.blocos, ...(mud.blocos || {}) } }; };
const nums = (e) => unidadesDaEstrutura(e).map((u) => `${u.block}:${u.number}@${u.floor}`).sort();
const preencher = (g, valores) => { let x = g; let i = 0; x.blocks.forEach((b, bi) => b.floors.forEach((f, fi) => f.vagas.forEach((v, vi) => { if (!v.fixo) x = alterarVaga(x, bi, fi, vi, valores[i++]); }))); return x; };

test("térreo segue a mesma numeração dos andares (00 → 00, 01; 01 → 01, 02)", () => {
  const z = montarEstruturaDasRespostas(R({ padrao: { andares: 1, aptosPorAndar: 2, terreo: true, inicio: 0 } }));
  assert.deepEqual(z.blocks[0].floors, [{ floor: 0, numbers: ["00", "01"] }, { floor: 1, numbers: ["100", "101"] }]);
});

test("pré-cadastro gera as vagas sem números; o síndico preenche", () => {
  const g = montarNumeracao(montarEstruturaDasRespostas(R({ tipo: "BLOCOS", padrao: { andares: 2, aptosPorAndar: 2 } })), []);
  assert.equal(vagasEmBranco(g), 8);
  assert.match(validarNumeracao(g, "BLOCOS").erro, /Bloco A, 1º andar: faltam 2 números/);
  const cheia = preencher(g, ["11", "12", "21", "22", "11", "12", "21", "22"]);
  const v = validarNumeracao(cheia, "BLOCOS");
  assert.ok(!v.erro, v.erro);
  assert.ok(nums(v.estrutura).includes("B:11@1"), "mesmo número em blocos diferentes é permitido");
});

test("não deixa repetir número no mesmo bloco (no mesmo andar ou em outro)", () => {
  const g = montarNumeracao(montarEstruturaDasRespostas(R({ tipo: "BLOCOS", blocos: { quantidade: 1 }, padrao: { andares: 2, aptosPorAndar: 2 } })), []);
  assert.match(validarNumeracao(preencher(g, ["1", "1", "3", "4"]), "BLOCOS").erro, /já foi usado no bloco A/);
  assert.match(validarNumeracao(preencher(g, ["1", "2", "2", "4"]), "BLOCOS").erro, /já foi usado no bloco A/);
  assert.match(validarNumeracao(preencher(g, ["1", "2", "3", "4 4"]), "BLOCOS").erro, /não é válido/);
});

test("sugestão preenche só o que está em branco", () => {
  let g = montarNumeracao(montarEstruturaDasRespostas(R({ padrao: { andares: 1, aptosPorAndar: 3 } })), []);
  g = alterarVaga(g, 0, 0, 0, "1A");
  const s = sugerirNumeracao(g);
  assert.deepEqual(s.blocks[0].floors[0].vagas.map((v) => v.valor), ["1A", "102", "103"]);
});

test("já cadastrados ficam travados no andar e nada sai da estrutura", () => {
  const existentes = [
    { block: "A", number: "101", floor: 1, hasData: true },
    { block: "A", number: "105", floor: 1, hasData: false },
    { block: "A", number: "999", floor: 9, hasData: false },
    { block: "C", number: "1", floor: 1, hasData: true },
  ];
  const g = montarNumeracao(montarEstruturaDasRespostas(R({ tipo: "BLOCOS", padrao: { andares: 1, aptosPorAndar: 3 } })), existentes);
  assert.deepEqual(g.blocks[0].floors[0].vagas.map((v) => [v.valor, v.fixo]), [["101", true], ["105", true], ["", false]]);
  assert.deepEqual(g.fora.map((e) => e.number).sort(), ["1", "999"]);
  const fixa = alterarVaga(g, 0, 0, 0, "XXX");
  assert.equal(fixa.blocks[0].floors[0].vagas[0].valor, "101", "vaga travada não muda");
  assert.match(validarNumeracao(preencher(g, ["999", "1", "2", "3"]), "BLOCOS").erro, /999 já foi usado no bloco A/);
  const v = validarNumeracao(preencher(g, ["102", "1", "2", "3"]), "BLOCOS");
  assert.ok(!v.erro, v.erro);
  for (const e of existentes) assert.ok(nums(v.estrutura).includes(`${e.block}:${e.number}@${e.floor}`), `${e.block} ${e.number} mantido`);
});

test("migrar de apartamentos para casas: bloco A andar 1 vira Quadra A, Rua 1", () => {
  const existentes = [{ block: "A", number: "101", floor: 1, hasData: true }, { block: "A", number: "201", floor: 2, hasData: false }];
  const forma = montarEstruturaDasRespostas(R({ tipo: "CASAS", quadras: true, blocos: { quantidade: 1 }, padrao: { ruas: 2, casas: 2 } }));
  const g = montarNumeracao(forma, existentes);
  assert.equal(g.fora.length, 0);
  assert.equal(g.blocks[0].floors[0].vagas[0].valor, "101");
  assert.equal(g.blocks[0].floors[1].vagas[0].valor, "201");
  const v = validarNumeracao(preencher(g, ["102", "202"]), "CASAS");
  assert.ok(!v.erro, v.erro);
  const t = rotulosDoTipo("CASAS");
  assert.equal(`${t.bloco} A, ${t.nomeAndar(1)}`, "Quadra A, Rua 1");
  assert.match(montarNumeracao(montarEstruturaDasRespostas(R({ tipo: "CASAS", padrao: { casas: 2 } })), existentes).erro, /quadras/);
});
