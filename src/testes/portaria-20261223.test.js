import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ler = (c) => readFileSync(new URL(c, import.meta.url), "utf8");

test("Livro de Ocorrências: plantão, editar durante o plantão e aviso de texto não salvo", () => {
  const t = ler("../pages/porteiro/OcorrenciasPorteiro.jsx");
  assert.match(t, /function editavel\(item\)\{return Boolean\(plantao\?\.open&&inicioPlantao&&meuId&&item\.createdByUserId===meuId/);
  assert.match(t, /occurrenceApi\.update\(editandoId,/);
  assert.match(t, /Salvar alterações/);
  assert.match(t, /Texto ainda não salvo/);
  assert.match(t, /window\.addEventListener\("beforeunload",f\)/);
  assert.match(t, /<option>\{PASSAGEM\}<\/option>/);
  assert.match(t, /params\.get\("passagem"\)!=="1"/);
});

test("Encerrar plantão no menu do porteiro leva à passagem de plantão", () => {
  const t = ler("../layout/DashboardPorteiroLayout.jsx");
  assert.match(t, /className="ic-encerrar-plantao" onClick=\{encerrarPlantao\}/);
  assert.match(t, /navigate\("\/dashboard\/porteiro\/ocorrencias\?passagem=1"\)/);
  assert.match(t, /await portariaApi\.encerrarPlantao\(\);/);
});

test("Encomendas de saída no porteiro e no síndico", () => {
  const c = ler("../components/SaidaEncomendas.jsx");
  assert.match(c, /portariaApi\.registrarSaida\(/);
  assert.match(c, /portariaApi\.entregarSaida\(item\.id,/);
  assert.match(c, /Quem vem buscar \*/);
  assert.match(ler("../pages/porteiro/EncomendasPorteiro.jsx"), /<SaidaEncomendas \/>/);
  assert.match(ler("../pages/sindico/Encomendas.jsx"), /<SaidaEncomendas\/>/);
  assert.match(ler("../Services/portariaApi.js"), /\/v1\/portaria\/saidas/);
});
