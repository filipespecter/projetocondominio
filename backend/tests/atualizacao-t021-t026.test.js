import test from "node:test";
import assert from "node:assert/strict";
import {
  ticketContact,
  ticketAccess,
} from "../src/services/SupportTicketService.js";
import { notifyTicket } from "../src/services/TicketDelivery.js";
import { documentLinks } from "../src/services/DocumentService.js";
import { enforceIdle } from "../src/utils/sessionIdle.js";
import { handoverActor } from "../src/services/HandoverService.js";

const user = { id: "solicitante", condominiumId: "condominio" };
test("T021 exige vínculo do mesmo condomínio e mantém acesso da gestão", async () => {
  const db = {
    apartment: { findFirst: async ({ where }) => where.condominiumId === "A" },
    resident: {
      findFirst: async ({ where }) =>
        where.apartmentId === "1" && where.condominiumId === "A",
    },
  };
  const link = {
    apartmentId: "1",
    residentId: "2",
    visibility: "MANAGERS_ONLY",
  };
  assert.equal((await documentLinks("A", link, {}, db)).residentId, "2");
  await assert.rejects(
    documentLinks("B", link, {}, db),
    (e) => e.statusCode === 422,
  );
  await assert.rejects(
    documentLinks("A", { visibility: "ALL" }, link, db),
    (e) => e.statusCode === 422,
  );
  assert.equal((await documentLinks("A", {}, {}, db)).residentId, null);
});
test("T022 passagem de plantão acessível à gestão e não a morador", () => {
  assert.equal(
    handoverActor({ ...user, role: "CONDOMINIUM_ADMIN" }),
    "condominio",
  );
  assert.throws(() => handoverActor({ ...user, role: "RESIDENT" }));
});
test("T025 não permite morador e limita consulta da portaria", () => {
  assert.throws(
    () => ticketAccess({ ...user, role: "RESIDENT" }),
    (e) => e.statusCode === 403,
  );
  assert.equal(
    ticketAccess({ ...user, role: "DOORMAN" }).openedByUserId,
    user.id,
  );
  assert.deepEqual(ticketAccess({ ...user, role: "CONDOMINIUM_ADMIN" }), {
    condominiumId: user.condominiumId,
  });
});
test("T025 exige telefone e e-mail", () => {
  assert.throws(() => ticketContact({ phone: "81999999999" }));
  assert.throws(() => ticketContact({ email: "teste@example.org" }));
  assert.equal(
    ticketContact({ phone: "+55 (81) 99999-9999", email: "teste@example.org" })
      .phone,
    "81999999999",
  );
});
test("T025 conclusão comunica solução, autor e data sem duplicar endereço", async () => {
  const db = {
    user: {
      findMany: async () => [
        { id: "a" },
        { id: "b", email: "gestao@example.org" },
      ],
    },
  };
  const logs = [],
    mail = [];
  const ticket = {
    title: "Portaria",
    ticketNumber: 7,
    openedByUserId: "a",
    metadata: {
      contact: { email: "gestao@example.org" },
      timeline: [
        { actor: "Equipe", action: "Resolvido", at: "2026-12-17T18:00Z" },
      ],
    },
    resolution: "Conferido",
  };
  const event = {
    actor: "Operador",
    action: "Finalizado",
    at: "2026-12-17T19:00Z",
  };
  const notify = { createForUser: async (...args) => logs.push(args) };
  const result = await notifyTicket(ticket, event, db, notify, {
    send: async (msg) => mail.push(msg),
  });
  assert.equal(result.failed, false);
  assert.equal(logs.length, 2);
  assert.equal(mail.length, 1);
  assert.match(mail[0].content, /Equipe/);
  assert.match(mail[0].content, /Conferido/);
  assert.match(mail[0].content, /17\/12\/2026/);
  assert.equal(
    (
      await notifyTicket(ticket, event, db, notify, {
        send: async () => {
          throw Error();
        },
      })
    ).failed,
    true,
  );
});
test("T026 ausência de interação não revoga a sessão durante o plantão", async () => {
  await enforceIdle(
    { lastInteractionAt: new Date(0), expiresAt: new Date(86400000) },
    { idleTimeoutMinutes: 15 },
    {},
    new Date(12 * 3600000),
  );
});
