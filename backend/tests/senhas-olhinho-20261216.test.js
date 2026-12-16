import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const raiz = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "..");
function arquivos(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? arquivos(p) : /\.jsx$/.test(e.name) ? [p] : [];
  });
}

test("todo campo de senha usa o SenhaInput (com olhinho)", () => {
  const soltos = arquivos(path.join(raiz, "src"))
    .filter((f) => !f.endsWith("SenhaInput.jsx"))
    .filter((f) => /type="password"/.test(fs.readFileSync(f, "utf8")))
    .map((f) => path.relative(raiz, f));
  assert.deepEqual(soltos, []);
  for (const f of ["src/pages/sindico/Porteiros.jsx", "src/pages/sindico/Moradores.jsx", "src/pages/sindico/Configuracoes.jsx", "src/components/CondominiumRequests.jsx"]) {
    assert.match(fs.readFileSync(path.join(raiz, f), "utf8"), /import SenhaInput from/, f);
  }
});
