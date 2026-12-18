import test from "node:test";
import assert from "node:assert/strict";
import {
  respostasPadrao, nomesDosBlocos, montarEstruturaDasRespostas, reconciliarComExistentes, situacaoDasUnidades,
  renomearUnidade, removerUnidade, proximoNumeroDoAndar, sugerirAndarNovo, adicionarUnidades, unidadesDaEstrutura,
} from "../utils/estruturaAndares.js";

const R = (mud = {}) => { const b = respostasPadrao(); return { ...b, ...mud, padrao: { ...b.padrao, ...(mud.padrao || {}) }, blocos: { ...b.blocos, ...(mud.blocos || {}) } }; };
const nums = (e) => unidadesDaEstrutura(e).map((u) => `${u.block}:${u.number}@${u.floor}`);

test("prédio sem blocos: andares x aptos com numeração 01 ou 00 e térreo opcional", () => {
  const e = montarEstruturaDasRespostas(R({ padrao: { andares: 2, aptosPorAndar: 3, inicio: 0 } }));
  assert.equal(e.hasBlocks, false);
  assert.deepEqual(e.blocks[0].floors.map((f) => f.numbers.join(",")), ["100,101,102", "200,201,202"]);
  const t = montarEstruturaDasRespostas(R({ padrao: { andares: 1, aptosPorAndar: 2, terreo: true } }));
  assert.deepEqual(t.blocks[0].floors, [{ floor: 0, numbers: ["01", "02"] }, { floor: 1, numbers: ["101", "102"] }]);
});

test("blocos: letras, números, nomes livres, letra no número e padrão por bloco", () => {
  assert.deepEqual(nomesDosBlocos({ quantidade: 28, nomeacao: "LETRAS" }).nomes.slice(24), ["Y", "Z", "AA", "AB"]);
  assert.deepEqual(nomesDosBlocos({ quantidade: 3, nomeacao: "NUMEROS" }).nomes, ["1", "2", "3"]);
  assert.match(nomesDosBlocos({ quantidade: 2, nomeacao: "LIVRE", nomes: ["Torre", "torre"] }).erro, /mais de um bloco/);
  assert.match(nomesDosBlocos({ quantidade: 2, nomeacao: "LIVRE", nomes: ["Torre", ""] }).erro, /nome para cada/);
  assert.ok(nomesDosBlocos({ quantidade: 0 }).erro);
  const e = montarEstruturaDasRespostas(R({ tipo: "BLOCOS", padrao: { andares: 1, aptosPorAndar: 2, letraNoNumero: true } }));
  assert.deepEqual(nums(e), ["A:A101@1", "A:A102@1", "B:B101@1", "B:B102@1"]);
  const livre = montarEstruturaDasRespostas(R({ tipo: "BLOCOS", blocos: { quantidade: 1, nomeacao: "LIVRE", nomes: ["Torre Norte"] }, padrao: { letraNoNumero: true } }));
  assert.match(livre.erro, /não pode entrar no número/);
  const pb = montarEstruturaDasRespostas({ ...R({ tipo: "BLOCOS", padrao: { andares: 1, aptosPorAndar: 2 } }), mesmoPadrao: false, porBloco: { B: { aptosPorAndar: 4, andares: undefined } } });
  assert.equal(pb.blocks[0].floors[0].numbers.length, 2);
  assert.equal(pb.blocks[1].floors[0].numbers.length, 4);
});

test("casas com e sem quadras", () => {
  const c = montarEstruturaDasRespostas(R({ tipo: "CASAS", padrao: { casas: 3 } }));
  assert.deepEqual(c.blocks[0].floors, [{ floor: 1, numbers: ["1", "2", "3"] }]);
  const q = montarEstruturaDasRespostas(R({ tipo: "CASAS", quadras: true, blocos: { quantidade: 2, nomeacao: "LETRAS" }, padrao: { casas: 2, letraNoNumero: true } }));
  assert.deepEqual(nums(q), ["A:A1@1", "A:A2@1", "B:B1@1", "B:B2@1"]);
  const ruas = montarEstruturaDasRespostas(R({ tipo: "CASAS", quadras: true, blocos: { quantidade: 1 }, padrao: { ruas: 2, casas: 2 } }));
  assert.deepEqual(nums(ruas), ["A:1@1", "A:2@1", "A:3@2", "A:4@2"]);
});

test("respostas inválidas mostram erro claro", () => {
  assert.match(montarEstruturaDasRespostas(R({ padrao: { andares: 0 } })).erro, /andares/);
  assert.match(montarEstruturaDasRespostas(R({ padrao: { andares: "" } })).erro, /andares/);
  assert.match(montarEstruturaDasRespostas(R({ padrao: { aptosPorAndar: 100 } })).erro, /por andar/);
  assert.equal(montarEstruturaDasRespostas(R({ padrao: { andares: 1, aptosPorAndar: 99, inicio: 1 } })).total, 99);
  assert.match(montarEstruturaDasRespostas(R({ padrao: { aptosPorAndar: 99, inicio: 2 } })).erro, /passaria de 99/);
  assert.match(montarEstruturaDasRespostas(R({ tipo: "BLOCOS", blocos: { quantidade: 100 }, padrao: { andares: 50, aptosPorAndar: 2 } })).erro, /5 mil/);
});

test("conferência mantém apartamentos com dados, remove vazios e respeita o andar atual", () => {
  const e = montarEstruturaDasRespostas(R({ tipo: "BLOCOS", padrao: { andares: 1, aptosPorAndar: 2 } }));
  const existentes = [{ block: "A", number: "101", floor: 1, hasData: true }, { block: "A", number: "999", floor: 9, hasData: true }, { block: "B", number: "777", floor: 1, hasData: false }, { block: "B", number: "102", floor: 3, hasData: false }];
  const r = reconciliarComExistentes(e, existentes);
  assert.deepEqual(r.mantidosComDados.map((u) => u.number), ["999"]);
  assert.deepEqual(r.remover.map((u) => u.number), ["777"]);
  assert.deepEqual(r.movidos.map((u) => u.number), ["102"]);
  assert.ok(nums(r.estrutura).includes("A:999@9"));
  assert.ok(nums(r.estrutura).includes("B:102@3") && !nums(r.estrutura).includes("B:102@1"));
  const sit = situacaoDasUnidades(r.estrutura, existentes);
  assert.equal(sit.get("a|101"), "com-dados"); assert.equal(sit.get("a|102"), "nova");
  assert.deepEqual(reconciliarComExistentes(e, existentes, { manterVazios: true }).remover, []);
  const semBlocos = montarEstruturaDasRespostas(R());
  // Desde 18/12/2026: bloco só com unidades vazias pode sair; com moradores ou registros, não.
  assert.match(reconciliarComExistentes(semBlocos, [{ block: "A", number: "101", floor: 1, hasData: true }]).erro, /Vários prédios ou blocos/);
  assert.deepEqual(reconciliarComExistentes(semBlocos, [{ block: "A", number: "101", floor: 1, hasData: false }]).remover.map((u) => u.number), ["101"]);
});

test("edição no desenho: renomear, remover, +1 no andar, + andar e adição rápida", () => {
  const e = montarEstruturaDasRespostas(R({ tipo: "BLOCOS", padrao: { andares: 2, aptosPorAndar: 2 } }));
  assert.match(renomearUnidade(e, "A", "101", "102").erro, /já existe/);
  assert.match(renomearUnidade(e, "A", "101", "1 01").erro, /letras, números/);
  assert.ok(nums(renomearUnidade(e, "A", "101", "101A").estrutura).includes("A:101A@1"));
  assert.ok(!nums(removerUnidade(e, "A", "101")).includes("A:101@1"));
  assert.equal(proximoNumeroDoAndar(e, "A", 1), "103");
  assert.equal(proximoNumeroDoAndar(e, "A", 7), "701");
  assert.deepEqual(sugerirAndarNovo(e, "A"), { andar: 3, numeros: ["301", "302"] });
  assert.deepEqual(sugerirAndarNovo(e, "A", 3).numeros, ["301", "302", "303"]);
  assert.ok(sugerirAndarNovo(e, "A", 0).erro);
  assert.match(adicionarUnidades(e, [{ block: "A", floor: 1, number: "101" }]).erro, /já existe no bloco A/);
  assert.match(adicionarUnidades(e, [{ block: "A", floor: 1, number: "a#1" }]).erro, /não é um número válido/);
  assert.match(adicionarUnidades(e, [{ block: "C", floor: 1, number: "1" }, { block: "C", floor: 1, number: "1" }]).erro, /já existe/);
  const r = adicionarUnidades(e, [{ block: "C", floor: 1, number: "C101" }]);
  assert.equal(r.estrutura.blocks.length, 3);
  assert.equal(unidadesDaEstrutura(r.estrutura).length, 9);
});
