import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const raiz = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "..");
const ler = (f) => fs.readFileSync(path.join(raiz, f), "utf8");

test("T016: trava de login simultâneo declarada antes do retorno de rota inválida (ordem dos hooks)", () => {
  const s = ler("src/pages/login.jsx");
  const ref = s.indexOf("const loginEmCurso = useRef(false);");
  assert.ok(ref > 0 && ref < s.indexOf("if (!perfil) {"));
  assert.match(s, /if \(loginEmCurso\.current \|\| carregando/);
  assert.match(s, /finally \{\s*loginEmCurso\.current = false;/);
});

test("T017: estatísticas de homologação só são pedidas quando o backend autoriza", () => {
  assert.match(ler("backend/src/controllers/PlatformOperationsController.js"), /canReadHomologationStats: process\.env\.NODE_ENV !== "production"\s*&& req\.user\?\.role === "PLATFORM_OWNER" && !req\.user\?\.condominiumId/);
  const op = ler("src/pages/platform/PlatformOperations.jsx");
  assert.match(op, /jobData\?\.canReadHomologationStats === true/);
  assert.doesNotMatch(op.slice(op.indexOf("Promise.all(["), op.indexOf("]);", op.indexOf("Promise.all(["))), /databaseStatistics/);
});

test("T018: /assets/ inexistente responde 404 em vez de index.html", () => {
  const n = ler("docker/nginx.production.conf");
  assert.match(n, /location \^~ \/assets\/ \{\s*try_files \$uri =404;\s*\}/);
  assert.ok(n.indexOf("location ^~ /assets/") < n.indexOf("location / {"));
});

test("T019: gráficos da Central montam só com dimensões válidas", () => {
  for (const f of ["src/pages/platform/PlatformDashboard.jsx", "src/pages/platform/PlatformFinance.jsx"]) {
    const s = ler(f);
    assert.match(s, /import PlatformResponsiveContainer from "\.\/PlatformResponsiveContainer\.jsx"/, f);
    assert.doesNotMatch(s, /<ResponsiveContainer/, f);
  }
  assert.match(ler("src/pages/platform/PlatformResponsiveContainer.jsx"), /ResizeObserver/);
});

test("T020: meta mobile-web-app-capable mantendo a da Apple", () => {
  const h = ler("index.html");
  assert.match(h, /<meta name="mobile-web-app-capable" content="yes" \/>/);
  assert.match(h, /<meta name="apple-mobile-web-app-capable" content="yes" \/>/);
});
