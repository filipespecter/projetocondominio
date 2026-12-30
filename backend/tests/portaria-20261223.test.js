import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ler = (c) => readFileSync(new URL(`../${c}`, import.meta.url), "utf8");
const Plantao = await import("../src/services/DoormanDutyService.js");
const Saida = await import("../src/services/PackageDispatchService.js");

const porteiro = { id: "u1", role: "DOORMAN", condominiumId: "c1", name: "Fábio" };
const H = 60 * 60 * 1000;

function bancoPlantao(doorman, passagens = 0) {
  return {
    doorman: {
      findFirst: async () => doorman,
      update: async ({ data }) => Object.assign(doorman, data),
    },
    occurrence: { count: async () => passagens },
  };
}

test("plantão: começa no login e não reinicia ao entrar de novo dentro das 12h", async () => {
  const d = { id: "d1", dutyStartedAt: null, dutyEndedAt: null };
  const db = bancoPlantao(d);
  const t0 = new Date("2026-12-23T07:00:00-03:00");
  await Plantao.iniciarSeNecessario(porteiro, db, t0);
  assert.equal(d.dutyStartedAt.getTime(), t0.getTime());
  await Plantao.iniciarSeNecessario(porteiro, db, new Date(t0.getTime() + 5 * H));
  assert.equal(d.dutyStartedAt.getTime(), t0.getTime(), "relogar no meio do plantão não reinicia");
  await Plantao.iniciarSeNecessario(porteiro, db, new Date(t0.getTime() + 13 * H));
  assert.equal(d.dutyStartedAt.getTime(), t0.getTime() + 13 * H, "depois de 12h, novo plantão");
});

test("plantão: edição só de registros feitos no plantão aberto", async () => {
  const t0 = new Date("2026-12-23T07:00:00-03:00");
  const d = { id: "d1", dutyStartedAt: t0, dutyEndedAt: null };
  const db = bancoPlantao(d);
  const doPlantao = { createdAt: new Date(t0.getTime() + H) };
  const anterior = { createdAt: new Date(t0.getTime() - H) };
  assert.equal(await Plantao.podeEditar(porteiro, doPlantao, db, new Date(t0.getTime() + 6 * H)), true);
  assert.equal(await Plantao.podeEditar(porteiro, anterior, db, new Date(t0.getTime() + 6 * H)), false);
  // 30/12/2026: passar de 12h não trava mais; continua editável até encerrar o plantão.
  assert.equal(await Plantao.podeEditar(porteiro, doPlantao, db, new Date(t0.getTime() + 12 * H + 1)), true, "passou de 12h, plantão ainda aberto");
  d.dutyEndedAt = new Date(t0.getTime() + 8 * H);
  assert.equal(await Plantao.podeEditar(porteiro, doPlantao, db, new Date(t0.getTime() + 9 * H)), false, "plantão encerrado");
});

test("encerrar plantão exige a passagem de plantão no Livro", async () => {
  const t0 = new Date();
  const semPassagem = bancoPlantao({ id: "d1", dutyStartedAt: t0, dutyEndedAt: null }, 0);
  await assert.rejects(Plantao.encerrar(porteiro, null, semPassagem, new Date(t0.getTime() + H)), (e) => e.statusCode === 409 && e.details?.code === "HANDOVER_REQUIRED");
  const d = { id: "d1", dutyStartedAt: t0, dutyEndedAt: null };
  await Plantao.encerrar(porteiro, null, bancoPlantao(d, 1), new Date(t0.getTime() + H));
  assert.ok(d.dutyEndedAt);
  assert.equal(Plantao.CATEGORIA_PASSAGEM, "Passagem de plantão");
});

test("encomenda de saída: valida apartamento, o que é e quem vem buscar", async () => {
  const db = { apartment: { findFirst: async () => ({ id: "a1" }) } };
  await assert.rejects(Saida.registrar(porteiro, { apartmentId: "a1", description: "x", recipientName: "Uber" }, null, db), /Descreva/);
  await assert.rejects(Saida.registrar(porteiro, { apartmentId: "a1", description: "Sacola", recipientName: "" }, null, db), /quem vem buscar/);
  await assert.rejects(Saida.registrar(porteiro, { description: "Sacola", recipientName: "Uber" }, null, db), /apartamento/);
});

test("encomenda de saída: entregar só uma vez e cancelar exige motivo", async () => {
  const item = { id: "s1", status: "WAITING", description: "Sacola", recipientName: "Uber", resident: null };
  const db = { packageDispatch: { findFirst: async () => item, update: async ({ data }) => Object.assign(item, data) } };
  const r = await Saida.entregar(porteiro, "s1", { pickedUpByName: "João Uber" }, null, db);
  assert.equal(r.status, "PICKED_UP");
  assert.equal(r.pickedUpByName, "João Uber");
  await assert.rejects(Saida.entregar(porteiro, "s1", {}, null, db), (e) => e.statusCode === 409);
  item.status = "WAITING";
  await assert.rejects(Saida.cancelar(porteiro, "s1", "ok", null, db), /motivo/);
});

test("ligações: login abre o plantão, ocorrência respeita o plantão, rotas e migração", () => {
  assert.match(ler("src/services/AuthService.js"), /authenticatedUser\?\.role === "DOORMAN"[\s\S]{0,80}iniciarPlantaoSeNecessario\(authenticatedUser\)/);
  assert.match(ler("src/services/OccurrenceService.js"), /if \(!\(await podeEditarNoPlantao\(authenticatedUser, before\)\)\)/);
  assert.match(ler("src/routes/index.js"), /router\.use\("\/v1\/portaria", \.\.\.operationalGuards, portariaRoutes\);/);
  const rotas = ler("src/routes/portaria.routes.js");
  assert.match(rotas, /r\.post\("\/plantao\/encerrar", requireTrustedOrigin, porteiro,/);
  assert.match(rotas, /r\.patch\("\/saidas\/:id\/entregar", requireTrustedOrigin, operacao, checarId,/);
  const sql = ler("prisma/migrations/20261223110000_portaria_plantao_saida/migration.sql");
  assert.match(sql, /ALTER TABLE "Doorman" ADD COLUMN "dutyStartedAt" TIMESTAMP\(3\);/);
  assert.match(sql, /CREATE TABLE "PackageDispatch"/);
  assert.doesNotMatch(sql, /^\s*(UPDATE|DELETE|DROP|TRUNCATE)\b/im, "migração só adiciona");
});
