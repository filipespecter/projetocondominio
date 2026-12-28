// Morador com várias unidades (telas, 28/12/2026).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const ler = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");

test("login: escolha da unidade", () => {
  const s = ler("../pages/login.jsx");
  assert.match(s, /Em qual unidade deseja entrar\?/);
  assert.match(ler("../Services/authApi.js"), /unitSelectionRequired/);
});

test("síndico: vincular um por um, selo Também em e remover só desta unidade", () => {
  const s = ler("../pages/sindico/Moradores.jsx");
  assert.match(s, /Vincular a outras unidades/);
  assert.match(s, /Também em: /);
  assert.match(s, /Remover desta unidade/);
});

test("portal: trocar unidade sai e volta ao login", () => {
  assert.match(ler("../layout/DashboardMoradorLayout.jsx"), /navigate\("\/login\/morador"/);
});

test("alinhamento: botões do rodapé do porteiro e da escolha de unidade sem deslocamento", () => {
  const l = ler("../layout/DashboardPorteiroLayout.jsx");
  assert.match(l, /className="ic-por-rodape-acoes"/);
  const css = ler("../styles/porteiroAjustes.css");
  assert.match(css, /\.ic-por-rodape-acoes>button\.ic-encerrar-plantao,\.ic-por-rodape-acoes>button\.ic-por-sair\{[^}]*margin:0!important/);
  assert.match(ler("../pages/login.jsx"), /background: perfil\.gradient, margin: 0, boxSizing: "border-box"/);
});

test("COMPESA/Poço: menu da portaria e síndico só acompanha", () => {
  assert.match(ler("../layout/DashboardPorteiroLayout.jsx"), /to="\/dashboard\/porteiro\/operacional"/);
  assert.match(ler("../App.jsx"), /path="operacional" element=\{<OperacionalPorteiro \/>\}/);
  assert.match(ler("../pages/sindico/Prestadores.jsx"), /<RegistrosOperacionais modo="sindico" \/>/);
  const c = ler("../components/RegistrosOperacionais.jsx");
  assert.match(c, /const mostrarFormulario = modo === "porteiro" \|\| Boolean\(editandoId\)/);
});
