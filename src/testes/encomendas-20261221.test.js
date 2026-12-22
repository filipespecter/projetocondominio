import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ler = (caminho) => readFileSync(new URL(caminho, import.meta.url), "utf8");

test("retirada não pergunta mais pelo morador principal: escolhe qualquer morador ou outra pessoa", () => {
  const t = ler("../components/Porteiro/PackagePickupModal.jsx");
  assert.doesNotMatch(t, /Retirado pelo morador principal\?/);
  assert.doesNotMatch(t, /Morador principal não encontrado/);
  assert.match(t, /Quem está retirando\?/);
  assert.match(t, /Outra pessoa \(não cadastrada\)/);
  assert.match(t, /payload\.pickupResidentId = quemRetira/);
  assert.match(t, /manual \? "Documento \(CPF\/RG\) \*" : "Documento \(opcional\)"/);
  assert.doesNotMatch(t, /isPrimary/);
});

test("aviso mostra a situação de cada canal e o motivo quando não pode usar", async () => {
  const t = ler("../components/PackageNoticeButton.jsx");
  assert.match(t, /o síndico não cadastrou \$\{nomes\(semAutorizacao\)\} para receber WhatsApp/);
  assert.match(t, /o WhatsApp do condomínio não está conectado/);
  assert.match(t, /<option value="WHATSAPP" disabled=\{!canais\.whatsapp\}>/);
  assert.match(t, /autoOpen/);
  assert.match(t, /showStatus/);
});

test("bolinha do aviso: verde quando enviado, laranja quando não", async () => {
  const t = ler("../components/PackageNoticeButton.jsx");
  assert.match(t, /SENT" \|\| n\.status === "DELIVERED"\)\) return \{ ok: true, texto: "Aviso enviado" \}/);
  assert.match(t, /return \{ ok: false, texto: "Aviso não enviado" \}/);
  const css = ler("../components/PackageMessaging.css");
  assert.match(css, /\.ic-notice-dot \{[^}]*#f59e0b/);
  assert.match(css, /#16a34a/);
  assert.match(ler("../pages/porteiro/EncomendasPorteiro.jsx"), /<PackageNoticeButton id=\{e\.id\} compact showStatus \/>/);
  assert.match(ler("../pages/sindico/Encomendas.jsx"), /<AvisoStatus notices=\{e\.notices\}\/>/);
});

test("registrar a encomenda já abre a conferência do aviso (síndico e porteiro)", () => {
  assert.match(ler("../pages/sindico/Encomendas.jsx"), /<PackageNoticeButton key=\{avisoNovo\} id=\{avisoNovo\} autoOpen hideButton/);
  const m = ler("../components/Porteiro/PackageModal.jsx");
  assert.match(m, /<PackageNoticeButton key=\{avisoNovo\} id=\{avisoNovo\} autoOpen hideButton/);
  assert.doesNotMatch(m, /Encomenda registrada e morador notificado/);
});

test("excluir encomenda pendente pede confirmação e justificativa", () => {
  const t = ler("../pages/sindico/Encomendas.jsx");
  assert.match(t, /Sim, excluir sem baixa/);
  assert.match(t, /String\(justificativa\)\.trim\(\)\.length < 10/);
  assert.match(ler("../Services/packageApi.js"), /justification \? \{ body: \{ justification \} \} : undefined/);
});

test("cadastro de morador sem 1º/2º responsável", () => {
  const t = ler("../pages/sindico/Moradores.jsx");
  assert.doesNotMatch(t, /Responsabilidade na unidade/);
  assert.doesNotMatch(t, /"1º responsável"/);
});

test("tablet: tabela vira cartão pela largura da própria tabela e o plantão não espreme o período", () => {
  const css = ler("../pages/sindico/EncomendasReferencia.css");
  assert.match(css, /\.ic-pkg-table-wrap\{container-type:inline-size\}/);
  assert.match(css, /@container \(max-width: 860px\)/);
  assert.match(css, /\.ic-pkg-table th\{overflow-wrap:normal;word-break:keep-all;white-space:nowrap\}/);
  const plt = ler("../styles/plantaoPorteiros.css");
  assert.match(plt, /\.ic-plt \{ container-type: inline-size; \}/);
  assert.match(plt, /@container \(max-width: 1100px\)/);
});
