import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  montarUsuario, opcoesDoNome, siglaPadrao, normalizarSigla, siglaDoCondominio, validarFormato, partesDoNome, USUARIO_MAX, MENSAGEM_USUARIO_EM_USO,
} from "../src/services/UsernameService.js";

const raiz = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "..");
const ler = (f) => fs.readFileSync(path.join(raiz, f), "utf8");

test("nome: minúsculo, sem acento e sem de/da/dos", () => {
  assert.deepEqual(partesDoNome("José da Silva Lima"), ["jose", "silva", "lima"]);
  const o = opcoesDoNome("Carlos Eduardo Ferreira");
  assert.deepEqual([o.primeiro, o.outro, o.opcoes], ["carlos", "eduardo", ["eduardo", "ferreira"]]);
  assert.equal(opcoesDoNome("Carlos Eduardo Ferreira", "Ferreira").outro, "ferreira", "quem cadastra escolhe o outro nome");
  assert.equal(opcoesDoNome("Carlos Eduardo Ferreira", "inventado").outro, "eduardo");
});

test("sigla: iniciais (até 5), 3 letras para nome único, editável pela Central", () => {
  assert.equal(siglaPadrao("Residencial Vila dos Ipês"), "rvi");
  assert.equal(siglaPadrao("Bosque"), "bos");
  assert.equal(normalizarSigla("Ipês!"), "ipes");
  assert.equal(normalizarSigla("x"), null);
  assert.equal(siglaDoCondominio({ name: "Residencial Vila dos Ipês", settings: { usernameSigla: "ipes" } }), "ipes");
  assert.equal(siglaDoCondominio({ name: "Residencial Vila dos Ipês", settings: null }), "rvi");
});

test("até 15 caracteres: encurta o outro nome, sigla e número inteiros", () => {
  assert.equal(montarUsuario({ primeiro: "carlos", outro: "ferreira", sigla: "rvi", numero: 1 }), "carlosferrrvi01");
  assert.equal(montarUsuario({ primeiro: "ana", outro: "lima", sigla: "rbe", numero: 2 }), "analimarbe02");
  const longo = montarUsuario({ primeiro: "maximiliano", outro: "albuquerque", sigla: "ipes", numero: 12 });
  assert.equal(longo.length, USUARIO_MAX); assert.ok(longo.endsWith("ipes12")); assert.match(longo, /^maximilia?n?o?a/);
  assert.equal(montarUsuario({ primeiro: "pedro", outro: "", sigla: "rbe", numero: 1 }), "pedrorbe01");
});

test("formato do usuário digitado à mão", () => {
  assert.equal(validarFormato("  CarlosF.RVI01 "), "carlosf.rvi01");
  assert.throws(() => validarFormato("carlosferreirarvi01"), /3 a 15/);
  assert.throws(() => validarFormato("joão"), /sem acento/);
  assert.equal(MENSAGEM_USUARIO_EM_USO, "Já existe usuário cadastrado no sistema, use outro.");
});

test("checagem global ligada em todos os pontos que criam ou trocam usuário", () => {
  assert.match(ler("backend/src/services/UserService.js"), /await validarNovoUsuario\(username, \{ ignorarUserId: ignoredUserId \}\)/);
  assert.match(ler("backend/src/services/PlatformCondominiumApprovalService.js"), /await garantirDisponivel\(username\)/);
  assert.match(ler("backend/src/services/ClientProfileService.js"), /validarNovoUsuario\(administrator\.username/);
  assert.match(ler("backend/src/services/PlatformUserService.js"), /await garantirDisponivel\(username\);/);
  for (const f of ["src/pages/sindico/Porteiros.jsx", "src/pages/sindico/Moradores.jsx", "src/pages/sindico/Configuracoes.jsx", "src/pages/platform/PlatformCondominiums.jsx"]) {
    assert.match(ler(f), /<UsuarioPadrao/, f);
  }
});

test("Central › Aprovar condomínio: campos alinhados (rótulos com altura fixa e campos no topo)", () => {
  const s = ler("src/pages/platform/PlatformCondominiums.jsx");
  assert.match(s, /approvalField: \{[^}]*gridTemplateRows: "minmax\(28px, auto\) auto",\s*alignContent: "start"/);
  assert.match(s, /<span style=\{styles\.approvalLabel\}>Confirmar senha \*<\/span>/);
});
