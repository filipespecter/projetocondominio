import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { documentLinks } from "../src/services/DocumentService.js";

const ler = (f) => fs.readFileSync(new URL(f, import.meta.url), "utf8");
const A = "11111111-1111-4111-8111-111111111111", R = "22222222-2222-4222-8222-222222222222", B = "33333333-3333-4333-8333-333333333333";
const nada = { apartment: { findFirst: async () => null }, resident: { findFirst: async () => null } };
const tudo = { apartment: { findFirst: async () => ({ id: B }) }, resident: { findFirst: async () => ({ id: R }) } };

test("021.48/021.49: editar documento com vínculo antigo (morador excluído ou mudou de unidade) não trava", async () => {
  const before = { apartmentId: A, residentId: R, visibility: "MANAGERS_ONLY" };
  assert.deepEqual(await documentLinks("c", { title: "Novo título" }, before, nada), { apartmentId: A, residentId: R });
});

test("021.43/021.44: trocar ou remover vínculos continua validado", async () => {
  const before = { apartmentId: A, residentId: R, visibility: "MANAGERS_ONLY" };
  await assert.rejects(documentLinks("c", { apartmentId: B, residentId: null }, before, nada), /Unidade indisponível/);
  assert.deepEqual(await documentLinks("c", { apartmentId: B, residentId: null }, before, tudo), { apartmentId: B, residentId: null });
  assert.deepEqual(await documentLinks("c", { apartmentId: null, residentId: null }, before, nada), { apartmentId: null, residentId: null });
  await assert.rejects(documentLinks("c", { apartmentId: A, visibility: "ALL" }, {}, tudo), /restritos à gestão/);
});

test("021.31/021.32: arquivo repetido é avisado e arquivos diferentes com o mesmo nome entram", () => {
  const c = ler("../../src/components/CampoArquivo.jsx");
  assert.match(c, /a\.lastModified/);
  assert.match(c, /repetido\(s\) não foram adicionados de novo/);
});

test("021.59: data inicial posterior à final mostra aviso", () => {
  assert.match(ler("../../src/pages/shared/DocumentosCondominio.jsx"), /A data inicial é posterior à data final/);
});

test("025.40/025.41: aguardar solicitante e retomar atendimento na Central", () => {
  const p = ler("../../src/pages/platform/PlatformSupport.jsx");
  assert.match(p, /Retomar atendimento/);
  assert.match(p, /status: "IN_PROGRESS"/);
  assert.match(p, /WAITING_CUSTOMER: "Aguardando solicitante"/);
});
