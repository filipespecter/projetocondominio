import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ler = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("COMPESA 30/12: Corrigir e Excluir juntos para quem pode editar (porteiro e síndico)", () => {
  const c = ler("../components/RegistrosOperacionais.jsx");
  assert.match(c, /const pode = modo === "sindico" \|\| o\.podeEditar;/);
  assert.match(c, /ic-cps-btn-corrigir[\s\S]*ic-cps-btn-excluir/);
  assert.doesNotMatch(c, /modo === "sindico" && \(/);
  assert.match(c, /import "\.\/RegistrosOperacionais\.css";/);
});

test("COMPESA 30/12: CSS escopado, cores fixas e responsivo", () => {
  const css = ler("../components/RegistrosOperacionais.css");
  for (const linha of css.split("\n")) {
    const sel = linha.match(/^\s*([^@{}/][^{]*)\{/);
    if (sel && !/^\s*(from|to|\d)/.test(sel[1])) assert.match(sel[1], /^\s*\.ic-cps|^\s*\.ic-operacional/, `seletor fora do escopo: ${sel[1]}`);
  }
  assert.doesNotMatch(css, /var\(--ic-primary/);
  assert.match(css, /minmax\(min\(100%, 340px\), 1fr\)/);
  assert.match(css, /@media \(max-width: 420px\)/);
  assert.match(css, /\.ic-cps-btn \{ margin: 0 !important;/);
});

test("COMPESA 30/12: sem tons de amarelo/laranja (paleta roxa da marca)", () => {
  const css = ler("../components/RegistrosOperacionais.css").toLowerCase();
  for (const cor of ["#fef3c7", "#fde68a", "#fffbeb", "#f59e0b", "#b45309", "#fcd34d", "#92400e", "#78350f", "#facc15", "#eab308", "245, 158, 11"]) {
    assert.ok(!css.includes(cor), `cor amarela/laranja: ${cor}`);
  }
  assert.match(css, /--op-titulo: #4c1d95;/);
});
