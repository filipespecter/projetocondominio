// Recebimento em lote (24/12/2026): regras puras, formatação dos avisos e migração só aditiva.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { sanitizeTrackingCode, contentHash } from "../src/services/PackageBatchService.js";
import { formatBatchNotice } from "../src/services/PackageBatchMessage.js";
import { unitAddress } from "../src/utils/unitAddress.js";

test("lote: código preserva zeros iniciais e letras; recusa vazio, controle, URL e símbolos", () => {
  assert.equal(sanitizeTrackingCode("  000123AB  ").code, "000123AB");
  assert.ok(sanitizeTrackingCode("   ").error);
  assert.ok(sanitizeTrackingCode("AB\u0007C").error);
  assert.ok(sanitizeTrackingCode("https://site.com/x").error);
  assert.ok(sanitizeTrackingCode("<script>").error);
  assert.ok(sanitizeTrackingCode("x".repeat(121)).error);
});

test("lote: mesma chave só vale para o mesmo conteúdo e operador", () => {
  const base = { type: "Caixa", carrier: null, notes: null, items: [{ sequence: 2, trackingCode: "B", apartmentId: null }, { sequence: 1, trackingCode: "A", apartmentId: null }] };
  assert.equal(contentHash("u1", base), contentHash("u1", { ...base, items: [...base.items].reverse() }));
  assert.notEqual(contentHash("u1", base), contentHash("u2", base));
  assert.notEqual(contentHash("u1", base), contentHash("u1", { ...base, type: "Documento" }));
});

test("lote: endereço omite 'Sem bloco', null e undefined", () => {
  assert.equal(unitAddress({ block: "Sem bloco", number: "101" }), "Apto 101");
  assert.equal(unitAddress({ block: null, number: "101" }), "Apto 101");
  assert.equal(unitAddress({ block: "undefined", number: "101" }), "Apto 101");
  assert.equal(unitAddress({ block: "A", number: "101" }), "Bloco A, Apto 101");
});

test("lote: aviso agrupado lista a quantidade e um código por volume, sem misturar unidades", () => {
  const volumes = [{ number: 1, code: "482193" }, { number: 2, code: "719482" }];
  const wa = formatBatchNotice({ channel: "WHATSAPP", condominiumName: "Residencial Horizonte", apartmentLabel: "Apto 101", recipientName: "Morador Teste", volumes, canPickup: true });
  assert.match(wa.content, /Você tem 2 encomendas na portaria\./);
  assert.match(wa.content, /Volume 1 — 482193\nVolume 2 — 719482/);
  assert.doesNotMatch(wa.content, /Bloco|undefined|null/);
  const email = formatBatchNotice({ channel: "EMAIL", condominiumName: "Cond <b>", apartmentLabel: "Bloco A, Apto 101", recipientName: "Ana", volumes: [{ number: 3, code: "000111" }], canPickup: true });
  assert.match(email.content, /Você tem 1 encomenda na portaria\./);
  assert.match(email.html, /Cond &lt;b&gt;/);
  const contato = formatBatchNotice({ channel: "WHATSAPP", condominiumName: "C", apartmentLabel: "Apto 1", recipientName: "X", volumes: [{ number: 1, code: null }], canPickup: false });
  assert.doesNotMatch(contato.content, /\d{6}/);
});

test("lote: migração só adiciona (sem DROP, DELETE, UPDATE ou TRUNCATE)", () => {
  const sql = fs.readFileSync(new URL("../prisma/migrations/20261224120000_package_batches/migration.sql", import.meta.url), "utf8");
  assert.doesNotMatch(sql, /^\s*(UPDATE|DELETE|DROP|TRUNCATE)\b/im);
  assert.match(sql, /CREATE TABLE "PackageBatch"/);
  assert.match(sql, /ADD COLUMN "batchId" UUID;/);
});

test("lote: códigos de retirada não vão para o registro do aviso nem para a resposta da tela", () => {
  const src = fs.readFileSync(new URL("../src/services/PackageBatchService.js", import.meta.url), "utf8");
  assert.match(src, /Códigos omitidos/);
  assert.doesNotMatch(src.split("async result(")[1], /code:\s*credential|\.code\b/);
});
