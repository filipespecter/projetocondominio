// Plantão acima de 12 horas (30/12/2026): não trava; avisa o síndico com entrada e saída.
import test from "node:test";
import assert from "node:assert/strict";

const Plantao = await import("../src/services/DoormanDutyService.js");
const porteiro = { id: "u1", role: "DOORMAN", condominiumId: "c1", name: "Fábio" };
const H = 60 * 60 * 1000;

function banco(doorman, passagens = 1, logout = null) {
  return {
    doorman: { findFirst: async () => doorman, update: async ({ data }) => Object.assign(doorman, data) },
    occurrence: { count: async () => passagens },
    authSession: {
      findFirst: async ({ where }) => (where.revokedAt ? (logout ? { revokedAt: logout } : null) : null),
    },
  };
}

test("depois de 12h o plantão continua aberto e pode ser encerrado", async () => {
  const t0 = new Date("2026-12-29T19:00:00-03:00");
  const d = { id: "d1", dutyStartedAt: t0, dutyEndedAt: null };
  const s = await Plantao.situacao(porteiro, banco(d), new Date(t0.getTime() + 13 * H));
  assert.equal(s.open, true);
  assert.equal(s.overtime, true);
  assert.equal(d.dutyStartedAt.getTime(), t0.getTime(), "não reinicia sozinho");
  await Plantao.encerrar(porteiro, null, banco(d), new Date(t0.getTime() + 13 * H));
  assert.ok(d.dutyEndedAt, "encerrou mesmo passando de 12h");
});

test("novo login depois de 12h sem encerrar: fecha o antigo na última saída e abre outro", async () => {
  const t0 = new Date("2026-12-29T19:00:00-03:00");
  const saida = new Date(t0.getTime() + 12.5 * H);
  const d = { id: "d1", dutyStartedAt: t0, dutyEndedAt: null };
  const agora = new Date(t0.getTime() + 24 * H);
  await Plantao.iniciarSeNecessario(porteiro, banco(d, 1, saida), agora);
  assert.equal(d.dutyStartedAt.getTime(), agora.getTime(), "plantão novo");
  assert.equal(d.dutyEndedAt, null);
});

test("aviso ao síndico traz entrada, saída e duração", async () => {
  const msg = await Plantao.avisarPlantaoExcedido(porteiro, new Date("2026-12-29T19:00:00-03:00"), new Date("2026-12-30T08:15:00-03:00"));
  assert.match(msg, /Fábio ficou 13h15 no plantão \(mais de 12 horas\)/);
  assert.match(msg, /Entrada: 29\/12\/2026 às 19:00/);
  assert.match(msg, /Saída: 30\/12\/2026 às 08:15/);
});
