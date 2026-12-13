import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Orq from "../src/services/PaymentGatewayOrchestratorService.js";
import ChargeService from "../src/services/ChargeService.js";

const raiz = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const admin = { id: "a1", name: "Admin", role: "PLATFORM_ADMIN" };
const ORDER = "ORD01JABCDEFGHJKMNPQRSTVWXYZ";
const base = { id: "c1", condominiumId: "k1", amountInCents: 30000, dueDate: new Date("2026-12-20"), status: "PENDING", provider: null, providerChargeId: null, metadata: {} };

function db(atual) {
  const log = { updates: [], audits: [], tx: [] };
  const tx = {
    $queryRaw: async () => [],
    charge: { findUnique: async () => atual, update: async ({ data }) => { log.updates.push(data); return { ...atual, ...data }; } },
    paymentTransaction: { updateMany: async (q) => { log.tx.push(q); return { count: 1 }; } },
    auditLog: { create: async ({ data }) => { log.audits.push(data); } },
  };
  return { log, db: { $transaction: (fn) => fn(tx) } };
}
function gateway(statusSeq) {
  const g = { canceladas: 0, ensureConfigured() {}, async getOrderPayment() { const st = statusSeq.length > 1 ? statusSeq.shift() : statusSeq[0]; return { status: st, transactionAmount: 300, currency: "BRL", externalReference: "c1", providerPaymentId: ORDER }; }, async cancelOrder() { g.canceladas++; } };
  return g;
}
const comCharge = async (charge, fn) => { const orig = ChargeService.findById; ChargeService.findById = async () => charge; try { return await fn(); } finally { ChargeService.findById = orig; } };

test("remove cobrança ainda não emitida: cancela e audita", async () => {
  const { db: d, log } = db(base);
  const r = await comCharge(base, () => Orq.removeCharge("c1", admin, { requestId: "r1" }, d, gateway(["pending"])));
  assert.equal(r.canceledAtGateway, false);
  assert.equal(log.updates[0].status, "CANCELED");
  assert.equal(log.audits[0].action, "DELETE");
  assert.match(log.audits[0].details, /R\$ 300,00/);
});

test("não remove paga, cancelada, nem por usuário sem permissão", async () => {
  for (const status of ["PAID", "CANCELED", "REFUNDED"]) {
    await comCharge({ ...base, status }, () => assert.rejects(Orq.removeCharge("c1", admin, null, db(base).db), (e) => e.statusCode === 409));
  }
  await assert.rejects(Orq.removeCharge("c1", { id: "s", role: "PLATFORM_SUPPORT" }), (e) => e.statusCode === 403);
  await comCharge({ ...base, metadata: { gatewayAttemptPending: true } }, () => assert.rejects(Orq.removeCharge("c1", admin, null, db(base).db), /emissão em andamento/));
});

test("Pix emitido: cancela no Mercado Pago antes; se já foi pago, não remove", async () => {
  const emitida = { ...base, provider: "MERCADO_PAGO", providerChargeId: ORDER };
  const { db: d, log } = db(emitida);
  const g = gateway(["pending", "cancelled"]);
  const r = await comCharge(emitida, () => Orq.removeCharge("c1", admin, null, d, g));
  assert.equal(g.canceladas, 1);
  assert.equal(r.canceledAtGateway, true);
  assert.equal(log.updates[0].status, "CANCELED");

  const pagos = [];
  const orig = Orq.applyPixOrder; Orq.applyPixOrder = async (...a) => { pagos.push(a); };
  try {
    const x = db(emitida);
    await comCharge(emitida, () => assert.rejects(Orq.removeCharge("c1", admin, null, x.db, gateway(["approved"])), /já foi paga/));
    assert.equal(x.log.updates.length, 0); assert.equal(pagos.length, 1);
    const y = db(emitida);
    await comCharge(emitida, () => assert.rejects(Orq.removeCharge("c1", admin, null, y.db, gateway(["pending", "pending"])), /não confirmou o cancelamento/));
    assert.equal(y.log.updates.length, 0);
  } finally { Orq.applyPixOrder = orig; }
});

test("pagamento aberto fora de ordem (link de cartão antigo) não é removido por aqui", async () => {
  const c = { ...base, provider: "MERCADO_PAGO", providerChargeId: "123456789" };
  await comCharge(c, () => assert.rejects(Orq.removeCharge("c1", admin, null, db(c).db, gateway(["pending"])), /não pode ser cancelado por aqui/));
});

test("rota DELETE da cobrança existe", () => {
  assert.match(fs.readFileSync(path.join(raiz, "src/routes/platform-charge.routes.js"), "utf8"), /platformChargeRoutes\.delete\(\s*"\/:id"/);
});
