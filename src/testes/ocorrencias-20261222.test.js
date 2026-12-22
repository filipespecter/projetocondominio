import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ler = (c) => readFileSync(new URL(c, import.meta.url), "utf8");

test("síndico: Responder envia resposta (não resolve)", () => {
  const t = ler("../pages/sindico/Avisos.jsx");
  const responder = t.slice(t.indexOf("async function responderItem("), t.indexOf("function fecharModal()"));
  assert.match(responder, /occurrenceApi\.reply\(item\.id, texto\)/);
  assert.doesNotMatch(responder, /\.resolve\(/);
  assert.match(ler("../Services/occurrenceApi.js"), /api\.post\(`\/v1\/occurrences\/\$\{id\}\/replies`,\{message\}\)/);
});

test("síndico: ações conforme a situação e Ciente visível", () => {
  const t = ler("../pages/sindico/Avisos.jsx");
  assert.match(t, /ciente: aberta && !aviso\.cienteEm/);
  assert.match(t, /emTratamento: \["NEW", "FORWARDED"\]\.includes\(aviso\.statusCodigo\)/);
  assert.match(t, /if \(!a\.aberta\) \{/);
  assert.match(t, /cienteEm: item\.readByManagerAt/);
  assert.match(t, /respostas: \(item\.replies \?\? \[\]\)/);
  assert.match(t, /<HistoricoOcorrencia aviso=\{aviso\}\/>/);
});

test("tabela de comunicações não corta Origem, Prioridade e Data", () => {
  const css = ler("../pages/sindico/GestaoVisual.css");
  assert.match(css, /\.ic-avisos-table th\{overflow-wrap:normal;word-break:keep-all;white-space:nowrap\}/);
  assert.match(css, /\.ic-avisos-table td\[data-label="Data"\]\{min-width:104px\}/);
  assert.match(ler("../pages/sindico/Avisos.jsx"), /<table className="ic-pkg-table ic-avisos-table">/);
});

test("porteiro vê Ciente, respostas e resolução do síndico", () => {
  const t = ler("../pages/porteiro/OcorrenciasPorteiro.jsx");
  assert.match(t, /IN_REVIEW:"Em Tratamento"/);
  assert.match(t, /respostasSindico:\(i\.replies\?\?\[\]\)\.filter\(r=>!r\.internal\)/);
  assert.match(t, /o síndico está ciente \(desde/);
  assert.match(t, /Respostas do síndico/);
  assert.match(t, /\{item\.resolucao\}/);
});
