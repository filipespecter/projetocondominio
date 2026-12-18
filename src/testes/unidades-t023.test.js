import test from "node:test";
import assert from "node:assert/strict";
import {
  montarEstruturaDasRespostas,
  respostasPadrao,
  reconciliarComExistentes,
  unidadesDaEstrutura,
} from "../utils/estruturaAndares.js";
test("T023 preserva as 60 unidades ao passar para 70", () => {
  const r = respostasPadrao();
  Object.assign(r.padrao, {
    andares: 12,
    aptosPorAndar: 5,
    sequencia: "livre",
    primeiro: 501,
    passo: 1,
    salto: 100,
  });
  const original = unidadesDaEstrutura(montarEstruturaDasRespostas(r));
  assert.equal(original.length, 60);
  assert.equal(original[5].number, "601");
  r.padrao.andares = 14;
  const result = reconciliarComExistentes(
    montarEstruturaDasRespostas(r),
    original,
    { manterVazios: true },
  );
  assert.equal(result.remover.length, 0);
  assert.equal(unidadesDaEstrutura(result.estrutura).length, 70);
  r.padrao.salto = 2;
  assert.match(montarEstruturaDasRespostas(r).erro, /repete/);
});
