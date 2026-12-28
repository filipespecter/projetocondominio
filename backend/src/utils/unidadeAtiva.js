// Morador com várias unidades (28/12/2026).
// A unidade escolhida no login fica na sessão. O authMiddleware coloca o vínculo ativo
// (Resident.id) neste contexto da requisição, e toda consulta "morador do usuário logado"
// passa a usar só esse vínculo: nada de uma unidade aparece na outra.
import { AsyncLocalStorage } from "node:async_hooks";

const contexto = new AsyncLocalStorage();

export function comUnidadeAtiva(valor, fn) {
  return contexto.run(valor, fn);
}

// Vínculo ativo do usuário informado, ou null quando não houver (ex.: rotinas internas).
export function vinculoAtivo(userId) {
  const atual = contexto.getStore();
  return atual && atual.userId === userId ? atual.residentId ?? null : null;
}

// Filtro extra para consultas de Resident pelo usuário logado.
export function filtroVinculo(userId) {
  const id = vinculoAtivo(userId);
  return id ? { id } : {};
}

export default { comUnidadeAtiva, vinculoAtivo, filtroVinculo };
