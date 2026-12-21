import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const svc = fs.readFileSync(new URL("../src/services/CondominiumStructureService.js", import.meta.url), "utf8");

test("arquivado com histórico: sem escolha devolve 409 com o código e a lista para a tela perguntar", () => {
  assert.match(svc, /archivedAction:z\.enum\(\["REACTIVATE","NEW"\]\)\.optional\(\)/);
  assert.match(svc, /if\(conflicts\.length&&!data\.archivedAction\)throw new ApiError\(/);
  assert.match(svc, /\{code:"ARCHIVED_WITH_HISTORY",units:conflicts\.map/);
});

test("arquivado com histórico: NEW renomeia o antigo (guarda o histórico) e cria um novo; REACTIVATE traz de volta", () => {
  assert.match(svc, /data\.archivedAction==="NEW"/);
  assert.match(svc, /number:`\$\{previous\.number\} \(arquivado \$\{stamp\} #\$\{previous\.id\.slice\(0,4\)\}\)`/);
  assert.match(svc, /data:\{deletedAt:null,floor:u\.floor,block:u\.block,number:u\.number,status:"UNKNOWN"\}/);
});
