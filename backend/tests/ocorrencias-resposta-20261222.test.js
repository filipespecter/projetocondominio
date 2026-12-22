import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ler = (c) => readFileSync(new URL(`../${c}`, import.meta.url), "utf8");

test("ocorrência: resposta do síndico é separada de resolver", () => {
  const s = ler("src/services/OccurrenceService.js");
  const corpo = s.slice(s.indexOf("  async reply("), s.indexOf("  async markAsReadByManager("));
  assert.match(corpo, /prisma\.occurrenceReply\.create/);
  assert.doesNotMatch(corpo, /occurrenceRepository\.resolve/, "responder não pode resolver");
  assert.match(corpo, /texto\.length < 2/);
  assert.match(corpo, /\["CANCELED", "CLOSED"\]\.includes\(before\.status\)/);
  assert.match(corpo, /markAsReadByManager\(id, condominiumId\)/);
  assert.match(corpo, /type: "OCCURRENCE_REPLY"/);
  assert.match(corpo, /AuditLogService\.logUpdate/);
});

test("rota de resposta só para a administração", () => {
  const r = ler("src/routes/occurrence.routes.js");
  assert.match(r, /occurrenceRoutes\.post\(\s*"\/:id\/replies",\s*administrativeRoles,\s*validateOccurrenceId,/);
  assert.match(ler("src/controllers/OccurrenceController.js"), /async reply\(req, res, next\)/);
});
