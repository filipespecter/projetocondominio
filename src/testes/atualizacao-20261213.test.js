import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { erroSenha, gerarSenhaTemporaria, SENHA_MIN } from "../utils/senhaPolicy.js";
import { separarNumeros, juntarAndares, gerarAndares } from "../utils/estruturaAndares.js";

const raiz = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const arquivos = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? arquivos(path.join(dir, e.name)) : /\.(jsx?|css)$/.test(e.name) ? [path.join(dir, e.name)] : []);

test("senha: mínimo 8 caracteres com caractere especial", () => {
  assert.equal(SENHA_MIN, 8);
  assert.match(erroSenha("Ab#1234"), /pelo menos 8/);
  assert.match(erroSenha("Abcd1234"), /caractere especial/);
  assert.match(erroSenha("Abcd 1234"), /caractere especial/);
  assert.equal(erroSenha("Abcd@123"), null);
  assert.equal(erroSenha("condomínio!"), null);
  assert.match(erroSenha(""), /Informe/);
  assert.match(erroSenha("a".repeat(120) + "!".repeat(9)), /no máximo/);
  for (let i = 0; i < 200; i++) assert.equal(erroSenha(gerarSenhaTemporaria()), null);
});

test("nenhuma tela exige mais 12 caracteres na senha", () => {
  const achados = arquivos(raiz).filter((f) => !f.includes(`${path.sep}testes${path.sep}`)).filter((f) => fs.readFileSync(f, "utf8").split("\n").some((l) => /senha|password/i.test(l) && /12 caracteres|minLength=\{12\}|minLength="12"|length\s*<\s*12\b|12 a 128/i.test(l)));
  assert.deepEqual(achados, []);
});

test("tela de primeiro acesso e recuperação têm o olhinho para ver a senha", () => {
  const login = fs.readFileSync(path.join(raiz, "pages/login.jsx"), "utf8");
  const bloco = login.slice(login.indexOf("Crie sua nova senha"), login.indexOf("Crie sua nova senha") + 2500);
  assert.equal((bloco.match(/<SenhaInput/g) || []).length, 2);
  assert.ok(!/type="password"/.test(bloco));
  assert.match(fs.readFileSync(path.join(raiz, "components/SenhaInput.jsx"), "utf8"), /Mostrar senha/);
  assert.equal((login.match(/ic-recovery-field">(Nova senha|Confirmar nova senha)<SenhaInput/g) || []).length, 2);
});

test("estrutura aceita vários apartamentos no mesmo andar", () => {
  assert.deepEqual(separarNumeros("100,101, 102;103\n104"), ["100", "101", "102", "103", "104"]);
  const andares = juntarAndares([{ floor: 1, numbers: ["101"] }, { floor: 1, numbers: ["102"] }, { floor: 2, numbers: ["201"] }, { floor: 1, numbers: ["101", "103"] }]);
  assert.deepEqual(andares, [{ floor: 1, numbers: ["101", "102", "103"] }, { floor: 2, numbers: ["201"] }]);
  const r = gerarAndares({ de: 1, ate: 3, porAndar: 4, inicio: 0 });
  assert.equal(r.floors.length, 3);
  assert.equal(r.floors[0].text, "100, 101, 102, 103");
  assert.equal(r.floors[2].text, "300, 301, 302, 303");
  assert.equal(gerarAndares({ de: 1, ate: 1, porAndar: 2, inicio: 1 }).floors[0].text, "101, 102");
  assert.ok(gerarAndares({ de: 3, ate: 1, porAndar: 2, inicio: 1 }).erro);
  assert.ok(gerarAndares({ de: 1, ate: 2, porAndar: 0, inicio: 1 }).erro);
  assert.ok(gerarAndares({ de: 1, ate: 2, porAndar: 100, inicio: 1 }).erro);
  assert.ok(gerarAndares({ de: 1, ate: 2, porAndar: 99, inicio: 2 }).erro);
  assert.ok(gerarAndares({ de: "", ate: 2, porAndar: 2, inicio: 1 }).erro);
  assert.ok(gerarAndares({ de: "a", ate: 2, porAndar: 2, inicio: 1 }).erro);
});

test("telas não usam mais o emoji de calendário que mostra 'July 17'", () => {
  const achados = arquivos(raiz).filter((f) => !f.includes(`${path.sep}testes${path.sep}`) && !f.endsWith("IconeCalendario.jsx")).filter((f) => /📅|🗓/.test(fs.readFileSync(f, "utf8")));
  assert.deepEqual(achados, []);
});

test("ficha do cliente na Central tem troca de plano e exclusão", () => {
  const ficha = fs.readFileSync(path.join(raiz, "pages/platform/PlatformClients.jsx"), "utf8");
  assert.match(ficha, /<ClientPlanEditor/);
  assert.match(ficha, /<ClientDeleteZone/);
  const api = fs.readFileSync(path.join(raiz, "Services/platformApi.js"), "utf8");
  assert.match(api, /async remove\(id, confirmName/);
  assert.match(api, /priceInCents/);
});
