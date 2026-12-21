import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { montarEstruturaDasRespostas, respostasPadrao } from "../utils/estruturaAndares.js";

const ler = (f) => readFileSync(new URL(f, import.meta.url), "utf8");
const predio = (padrao) => ({ ...respostasPadrao(), tipo: "PREDIO", padrao: { ...respostasPadrao().padrao, andares: 2, aptosPorAndar: 4, ...padrao } });

test("numeração digitada: começa no número informado em cada andar", () => {
  const m = montarEstruturaDasRespostas(predio({ inicio: 5, inicioLivre: true }));
  assert.deepEqual(m.blocks[0].floors.find((f) => f.floor === 1).numbers, ["105", "106", "107", "108"]);
  assert.deepEqual(m.blocks[0].floors.find((f) => f.floor === 2).numbers, ["205", "206", "207", "208"]);
  assert.deepEqual(montarEstruturaDasRespostas(predio({ inicio: 11 })).blocks[0].floors[0].numbers, ["111", "112", "113", "114"]);
});

test("numeração digitada: limites continuam valendo", () => {
  assert.match(montarEstruturaDasRespostas(predio({ inicio: 97 })).erro, /passaria de 99/);
  assert.match(montarEstruturaDasRespostas(predio({ inicio: 120 })).erro, /entre 00 e 98/);
  assert.match(montarEstruturaDasRespostas(predio({ inicio: 2.5 })).erro, /entre 00 e 98/);
  assert.deepEqual(montarEstruturaDasRespostas(predio({ inicio: 1 })).blocks[0].floors[0].numbers, ["101", "102", "103", "104"]);
});

test("numeração digitada: casas começam no número informado", () => {
  const m = montarEstruturaDasRespostas({ ...respostasPadrao(), tipo: "CASAS", padrao: { ...respostasPadrao().padrao, casas: 3, ruas: 1, inicio: 10 } });
  assert.deepEqual(m.blocks[0].floors[0].numbers, ["10", "11", "12"]);
});

test("tela: opção Outro (digitar) e campo do número inicial", () => {
  const a = ler("../components/estrutura/AssistenteEstrutura.jsx");
  assert.match(a, /<option value="outro">Outro \(digitar\)<\/option>/);
  assert.match(a, /aria-label="Número inicial digitado"/);
});

test("apartamento arquivado com histórico: tela oferece reativar ou criar novo nos dois editores", () => {
  const e = ler("../components/estrutura/EscolhaArquivados.jsx");
  assert.match(e, /onEscolher\("REACTIVATE"\)/);
  assert.match(e, /onEscolher\("NEW"\)/);
  for (const f of ["../components/estrutura/AssistenteEstrutura.jsx", "../components/CondominiumStructure.jsx"]) {
    const t = ler(f);
    assert.match(t, /ARCHIVED_WITH_HISTORY/, f);
    assert.match(t, /archivedAction/, f);
    assert.match(t, /<EscolhaArquivados /, f);
  }
});

test("estrutura: Limpar e Retomar rascunho ficam no grupo de ações (sem botão solto)", () => {
  const t = ler("../components/CondominiumStructure.jsx");
  assert.doesNotMatch(t, /\n {3}\{podeLimpar&&<button/);
  assert.match(t, /Adição rápida<\/button>\{data\?\.draft&&/);
  assert.match(ler("../components/estrutura/assistenteEstrutura.css"), /@media \(max-width:900px\)/);
});

test("fechar a configuração descarta o que não foi salvo e reabre com a estrutura salva", () => {
  const t = ler("../components/CondominiumStructure.jsx");
  assert.match(t, /onClick=\{\(\)=>open\?fecharEditor\(\):abrirEditor\(\)\}/);
  assert.match(t, /async function fecharEditor\(\)\{[^}]*if\(alterado&&!await confirmDialog\(/);
  assert.match(t, /carregarEditor\(data\);setPreview\(false\)/);
  assert.match(t, /const editorDe=d=>/);
});

test("painel da estrutura recarrega quando a lista de apartamentos muda e ao abrir o editor", () => {
  const t = ler("../components/CondominiumStructure.jsx");
  assert.match(t, /versaoLista=0/);
  assert.match(t, /useEffect\(\(\)=>\{if\(primeiraVersao\.current\)[^\n]*recarregarDados\(\);\},\[versaoLista\]\)/);
  assert.match(t, /async function abrirEditor\(\)\{const d=await recarregarDados\(\)/);
  assert.match(t, /async function conferir\(\)\{await recarregarDados\(\);/);
  const a = ler("../pages/sindico/Apartamentos.jsx");
  assert.match(a, /versaoLista=\{versaoLista\}/);
  assert.match(a, /await carregar\(\); setVersaoLista\(\(v\) => v \+ 1\);/);
});
