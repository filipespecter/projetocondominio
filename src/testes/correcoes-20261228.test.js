// Correções 28/12/2026 (telas).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const ler = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");

test("prestadores: aba Manutenção do condomínio, coluna Data e finalizar com confirmação", () => {
  const s = ler("../pages/sindico/Prestadores.jsx");
  assert.match(s, /\["condominio","Manutenção do condomínio",FiHome\]/);
  assert.match(s, /<th>Data<\/th>/);
  assert.match(s, /Você está marcando este serviço como finalizado/);
  assert.match(s, /Comentário da finalização \(opcional\)/);
  assert.match(s, /situation:"EXITED"/);
});

test("prestadores: estilos de alinhamento ficam restritos à tela", () => {
  const css = ler("../pages/sindico/GestaoVisual.css").split("28/12/2026")[1];
  for (const linha of css.split("\n").filter((l) => l.includes("{") && !l.startsWith("@") && !l.startsWith("}"))) assert.match(linha.trim(), /^\.ic-gestao-visual /);
});

test("visitantes: reaproveitar dados de quem já visitou", () => {
  const s = ler("../pages/porteiro/VisitantesPorteiro.jsx");
  assert.match(s, /Nova visita com estes dados/);
  assert.match(s, /Já visitou o condomínio/);
});

test("ativos: Funcionamento normal e campos do último serviço", () => {
  const s = ler("../pages/sindico/Ativos.jsx");
  assert.match(s, /OPERATIONAL:"Funcionamento normal"/);
  assert.match(s, /Data do último serviço/);
  assert.match(s, /Serviço realizado/);
});

test("documentos: vínculo opcional com serviço de prestador", () => {
  assert.match(ler("../pages/shared/DocumentosCondominio.jsx"), /Serviço de prestador \(opcional\)/);
});
