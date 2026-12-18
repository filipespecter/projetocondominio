import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { sessionDeadline } from "../src/utils/sessionIdle.js";

const ler = (f) => fs.readFileSync(new URL(f, import.meta.url), "utf8");

test("T026: sem deslogar por inatividade (prazo depende só do vencimento da sessão)", () => {
  const expiresAt = new Date("2026-12-24T12:00:00Z");
  const parada = { lastInteractionAt: new Date("2026-12-01T00:00:00Z"), createdAt: new Date("2026-12-01T00:00:00Z"), expiresAt };
  assert.equal(sessionDeadline(parada), expiresAt.getTime());
});

test("T026: a renovação não estende o prazo máximo da sessão (login de novo após o prazo)", () => {
  const svc = ler("../src/services/AuthSessionService.js");
  assert.match(svc, /expiresAt:new Date\(Math\.min\(session\.expiresAt\.getTime\(\),decoded\.exp\*1000\)\)/);
});
