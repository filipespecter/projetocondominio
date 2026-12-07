import test from "node:test";
import assert from "node:assert/strict";
import { validarPreferenciasNovas, normalizarPreferencias, EVENTOS_ALERTA } from "../src/utils/condominiumPreferences.js";
import { validarAntecedencia, rotuloAntecedencia } from "../src/utils/antecedencia.js";
import AdminAlertService, { montarEmail } from "../src/services/AdminAlertService.js";
import EmailProvider from "../src/services/providers/EmailProvider.js";

const morador = { role: "RESIDENT" };
const prefs = (horas) => ({ antecedenciaReservaHoras: horas, timezone: "America/Sao_Paulo" });
// "Agora" fixo: 04/12/2026 12:00 em São Paulo (15:00 UTC).
const agora = new Date("2026-12-04T15:00:00Z");
const dia = (iso) => new Date(`${iso}T00:00:00Z`);

test("preferências: valida antecedência, e-mails e alertas", () => {
  assert.equal(validarPreferenciasNovas({ antecedenciaReservaHoras: 5 }).erros.length, 1);
  assert.equal(validarPreferenciasNovas({ emailsAlerta: ["x"] }).erros.length, 1);
  assert.equal(validarPreferenciasNovas({ emailsAlerta: Array.from({ length: 11 }, (_, i) => `a${i}@x.com`) }).erros.length, 1);
  const ok = validarPreferenciasNovas({ antecedenciaReservaHoras: 72, emailsAlerta: ["A@X.com", "a@x.com"], alertasEmail: { reservaCriada: true, outro: true } });
  assert.deepEqual(ok.erros, []);
  assert.equal(ok.saida.antecedenciaReservaHoras, 72);
  assert.deepEqual(ok.saida.emailsAlerta, ["a@x.com"]);
  assert.equal(ok.saida.alertasEmail.reservaCriada, true);
  assert.equal("outro" in ok.saida.alertasEmail, false);
  assert.equal(normalizarPreferencias({}).antecedenciaReservaHoras, 0);
  assert.equal(Object.keys(EVENTOS_ALERTA).length, 7);
});

test("antecedência: recusa pedido em cima da hora só para morador", async () => {
  await assert.rejects(
    () => validarAntecedencia({ user: morador, date: dia("2026-12-05"), hora: "10:00", agora, preferencias: prefs(24) }),
    /24 horas de antecedência/
  );
  await validarAntecedencia({ user: morador, date: dia("2026-12-05"), hora: "12:00", agora, preferencias: prefs(24) });
  await validarAntecedencia({ user: { role: "CONDOMINIUM_ADMIN" }, date: dia("2026-12-04"), hora: "13:00", agora, preferencias: prefs(168) });
  await validarAntecedencia({ user: morador, date: dia("2026-12-04"), hora: "13:00", agora, preferencias: prefs(0) });
  await assert.rejects(
    () => validarAntecedencia({ user: morador, date: dia("2026-12-06"), hora: "11:00", agora, preferencias: prefs(72) }),
    /3 dias de antecedência.*07\/12 às 12:00/
  );
  assert.equal(rotuloAntecedencia(168), "7 dias");
});

test("alertas: e-mail com os dados e envio para cada endereço", async (t) => {
  const email = montarEmail({ condominio: "Residencial <Teste>", evento: "reservaCriada", titulo: "Nova reserva", linhas: [["Área", "Salão"], ["Vazio", ""]] });
  assert.match(email.assunto, /^\[Residencial <Teste>\] Nova reserva$/);
  assert.match(email.html, /Residencial &lt;Teste&gt;/);
  assert.doesNotMatch(email.html, /Vazio/);

  const enviados = [];
  t.mock.method(EmailProvider, "send", async ({ recipient }) => {
    if (recipient === "falha@x.com") throw new Error("recusado");
    enviados.push(recipient);
    return { provider: "TESTE" };
  });
  const r = await AdminAlertService.enviarAgora(null, "teste", { titulo: "Teste", linhas: [] }, { ignorarPreferencia: true, destinos: ["a@x.com", "falha@x.com"] });
  assert.deepEqual(enviados, ["a@x.com"]);
  assert.equal(r.enviados, 1);
  assert.equal(r.falhas[0].email, "falha@x.com");

  // Sem a situação marcada nas preferências, nada é enviado.
  const nada = await AdminAlertService.enviarAgora(null, "reservaCriada", { titulo: "x" });
  assert.equal(nada.enviados, 0);
});
