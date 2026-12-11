// Garante que as telas de síndico, porteiro e morador não mostrem códigos em inglês.
// Rodar: node --test src/testes/   (ou, no Docker: docker compose exec -T frontend node --test src/testes/)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ROTULOS, rotulo, traduzirDetalhesAuditoria } from "../utils/rotulosPtBr.js";
import { reportLabel, reportValue } from "../utils/reportLabels.js";

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
function jsx(dir) {
  const d = path.join(src, dir);
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? jsx(path.join(dir, e.name)) : e.name.endsWith(".jsx") ? [path.join(dir, e.name)] : []);
}
const telas = ["pages/sindico", "pages/porteiro", "pages/morador", "components"].flatMap(jsx).concat(["pages/CadastroCondominio.jsx"]);
const conteudo = Object.fromEntries(telas.map((f) => [f, fs.readFileSync(path.join(src, f), "utf8")]));

test("o dicionário do frontend é igual ao do backend", (t) => {
  const backend = path.resolve(src, "../backend/src/utils/rotulosPtBr.js");
  if (!fs.existsSync(backend)) return t.skip("backend fora deste ambiente (container do frontend)");
  assert.equal(fs.readFileSync(path.join(src, "utils/rotulosPtBr.js"), "utf8"), fs.readFileSync(backend, "utf8"),
    "Copie backend/src/utils/rotulosPtBr.js para src/utils/rotulosPtBr.js");
});

test("as traduções estão em português", () => {
  const ruins = Object.entries(ROTULOS).filter(([k, v]) => v === k || /\b[A-Z]{2,}_[A-Z_]+\b/.test(v)).map(([k]) => k);
  assert.deepEqual(ruins, []);
  for (const [codigo, texto] of [["ACTIVE", "Ativo"], ["FORWARDED", "Encaminhada"], ["COMPLAINT", "Reclamação"], ["SHIFT_LOG", "Histórico do plantão"], ["DADOS_CADASTRAIS", "Dados cadastrais"], ["EMAIL", "E-mail"]])
    assert.equal(rotulo(codigo), texto);
  assert.equal(traduzirDetalhesAuditoria("Retirada confirmada via CODE. Retirado por Ana."), "Retirada confirmada via código de 6 dígitos. Retirado por Ana.");
});

test("filtros e valores dos painéis de BI usam o dicionário", () => {
  for (const m of ["PACKAGE", "VISITOR", "RESERVATION", "OCCURRENCE", "ASSET", "CONTRACT", "ASSEMBLY", "AUTH", "SHIFT_HANDOVER", "PENDING", "DELIVERED"]) {
    assert.doesNotMatch(reportLabel(m), /^[a-z_ ]+$/, `${m} ficou "${reportLabel(m)}"`);
    assert.notEqual(reportValue(m), m);
  }
});

test("nenhuma tela mostra módulo, ação, canal ou categoria sem traduzir", () => {
  const permitidos = new Set(["pages/sindico/Ativos.jsx::x.category"]); // categoria digitada pelo síndico
  const padrao = /(?<![=\w])\{\s*([A-Za-z_]\w*(?:\??\.\w+)*)\??\.(module|action|channel|category|role|endReason|shift|tipoRegistro)\s*\}/g;
  const achados = [];
  for (const [f, s] of Object.entries(conteudo))
    for (const m of s.matchAll(padrao)) {
      const chave = `${f}::${m[1]}.${m[2]}`;
      if (!permitidos.has(chave)) achados.push(chave);
    }
  assert.deepEqual(achados, [], "Use rotulo(...) de utils/rotulosPtBr.js para mostrar esses campos");
});

test("nenhuma tela usa a palavra status como texto visível", () => {
  // Textos entre aspas ou entre tags que tenham espaço (frases e rótulos), não chaves do código.
  const padrao = /"[^"\n]{0,80}(?<![-\w])[Ss]tatus(?![-\w])[^"\n]{0,80}"|>[^<{}\n]*(?<![-\w])[Ss]tatus(?![-\w])[^<{}\n]*</g;
  const plataforma = /^components\/(Client|Platform)/;
  const achados = Object.entries(conteudo).filter(([f]) => !plataforma.test(f)).flatMap(([f, s]) => [...s.matchAll(padrao)]
    .map((m) => m[0]).filter((t) => t.startsWith(">") || (/\s/.test(t) && /[a-zà-ú]{3,} [a-zà-ú]/i.test(t) && !/[=&|?:(){}]/.test(t)))
    .map((t) => `${f}: ${t.slice(0, 70)}`));
  assert.deepEqual(achados, [], "Use \"Situação\"");
});

test("as correções encontradas na varredura das telas continuam aplicadas", () => {
  const regras = [
    ["pages/morador/SugestoesMorador.jsx", "{item.tipo || rotulo(item.tipoRegistro)}"],
    ["pages/sindico/DashboardSindico.jsx", "rotulo(a.action || a.acao)"],
    ["pages/sindico/DashboardSindico.jsx", "rotulo(a.module || a.modulo)"],
    ["pages/sindico/DashboardSindico.jsx", "rotulo(me.condominium?.status)"],
    ["pages/sindico/Configuracoes.jsx", "{rotulo(config.statusComercial)}"],
    ["pages/sindico/Avisos.jsx", "rotulo(item.status)"],
    ["pages/sindico/Porteiros.jsx", "traduzirDetalhesAuditoria(log.details)"],
    ["pages/sindico/Suporte.jsx", "{rotulo(i.category)}"],
    ["components/SearchRecord.jsx", "{rotulo(row.status)}"],
    ["components/PlantaoPorteiros.jsx", "traduzirDetalhesAuditoria(e.details)"],
    ["components/PlantaoPorteiros.jsx", "rotulo(e.action)"],
  ];
  for (const [f, trecho] of regras) assert.ok(conteudo[f]?.includes(trecho), `${f} deveria conter ${trecho}`);
});
