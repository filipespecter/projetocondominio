import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ler = (c) => readFileSync(new URL(`../${c}`, import.meta.url), "utf8");
const { lerPreferencias, salvarPreferencias } = await import("../src/services/UiPreferenceService.js");

function banco(inicial = null) {
  const u = { uiPreferences: inicial };
  return { u, user: { findUnique: async () => u, update: async ({ data }) => Object.assign(u, data) } };
}

test("preferência da ordem dos apartamentos: salva, lê e mantém outras telas", async () => {
  const db = banco({ outra: { x: 1 } });
  assert.deepEqual(await lerPreferencias("u1", "apartamentos", db), {});
  assert.deepEqual(await salvarPreferencias("u1", "apartamentos", { ordem: "desc" }, db), { ordem: "desc" });
  assert.deepEqual(await lerPreferencias("u1", "apartamentos", db), { ordem: "desc" });
  assert.deepEqual(db.u.uiPreferences.outra, { x: 1 });
});

test("preferência: recusa tela desconhecida e valor fora da lista", async () => {
  const db = banco();
  await assert.rejects(salvarPreferencias("u1", "apartamentos", { ordem: "hack" }, db), (e) => e.statusCode === 400);
  await assert.rejects(lerPreferencias("u1", "xyz", db), (e) => e.statusCode === 400);
});

test("rotas, coluna e migração", () => {
  const r = ler("src/routes/auth.routes.js");
  assert.match(r, /authRoutes\.get\("\/preferences\/:tela", authMiddleware,/);
  assert.match(r, /authRoutes\.put\("\/preferences\/:tela", requireTrustedOrigin, authMiddleware,/);
  assert.match(ler("prisma/schema.prisma"), /uiPreferences\s+Json\?/);
  assert.match(ler("prisma/migrations/20261222230000_user_ui_preferences/migration.sql"), /^ALTER TABLE "User" ADD COLUMN "uiPreferences" JSONB;$/m);
});
