import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ler = (c) => readFileSync(new URL(c, import.meta.url), "utf8");

test("usuário fora do padrão: aviso no campo e confirmação ao criar (morador e porteiro)", () => {
  const c = ler("../components/UsuarioPadrao.jsx");
  assert.match(c, /export async function confirmarUsuarioPadrao\(usuario, nome\)/);
  assert.match(c, /confirmText: "Criar assim mesmo", cancelText: "Voltar e ajustar"/);
  assert.match(c, /Fora do padrão sugerido/);
  for (const [arq, campo] of [["../pages/sindico/Moradores.jsx", "novoMorador"], ["../pages/sindico/Porteiros.jsx", "novoPorteiro"]]) {
    assert.match(ler(arq), new RegExp(`if \\(!editId && ${campo}\\.usuario\\.trim\\(\\) && !await confirmarUsuarioPadrao\\(`));
  }
  assert.match(ler("../Services/usernameApi.js"), /\/v1\/usernames\/pattern/);
});

test("exclusão mostra se foi definitiva", () => {
  assert.match(ler("../pages/sindico/Moradores.jsx"), /notify\(resultado\?\.message \?\? "Morador excluído\."/);
  assert.match(ler("../pages/sindico/Porteiros.jsx"), /const r = await doormanApi\.remove\(id\); notify\(r\?\.message/);
  assert.match(ler("../Services/residentApi.js"), /return response \?\? null;/);
});

test("Apartamentos: filtros ficam no endereço e sobrevivem ao atualizar (ordem: salva no usuário, ver 22/12 noite)", () => {
  const t = ler("../pages/sindico/Apartamentos.jsx");
  assert.match(t, /useSearchParams/);
  assert.match(t, /params\.get\("andar"\) \|\| ""/);
  assert.match(t, /params\.get\("situacao"\) \|\| "Todos"/);
  assert.match(t, /new URLSearchParams\(window\.location\.search\)/);
  assert.doesNotMatch(t, /localStorage/);
});
