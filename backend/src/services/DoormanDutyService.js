import prisma from "../config/prisma.js";
import { ApiError } from "../utils/ApiError.js";
import AuditLogService from "./AuditLogService.js";

/**
 * PLANTÃO DO PORTEIRO (23/12/2026)
 *
 * - O plantão começa no login do porteiro e dura 12 horas.
 *   Entrar de novo no meio do plantão NÃO reinicia a contagem.
 * - Durante o plantão o porteiro pode editar os registros do Livro de Ocorrências que ele
 *   fez nesse plantão. Depois de 12 horas (ou de "Encerrar plantão") eles ficam fechados.
 * - "Encerrar plantão" só é aceito depois que o porteiro registra no Livro a
 *   "Passagem de plantão" (como foi o plantão e o que precisa ser repassado).
 */
export const DURACAO_PLANTAO_MS = 12 * 60 * 60 * 1000;
export const CATEGORIA_PASSAGEM = "Passagem de plantão";

function aberto(doorman, agora = new Date()) {
  return Boolean(
    doorman?.dutyStartedAt &&
    !doorman.dutyEndedAt &&
    agora.getTime() - new Date(doorman.dutyStartedAt).getTime() < DURACAO_PLANTAO_MS
  );
}

async function doormanDo(user, db) {
  if (user?.role !== "DOORMAN") return null;
  return db.doorman.findFirst({
    where: { userId: user.id, condominiumId: user.condominiumId, deletedAt: null },
    select: { id: true, dutyStartedAt: true, dutyEndedAt: true },
  });
}

/** No login (e se ainda não houver plantão aberto): começa um plantão novo. */
export async function iniciarSeNecessario(user, db = prisma, agora = new Date()) {
  const d = await doormanDo(user, db);
  if (!d) return null;
  if (aberto(d, agora)) return d;
  return db.doorman.update({
    where: { id: d.id },
    data: { dutyStartedAt: agora, dutyEndedAt: null, lastDutyAt: agora },
    select: { id: true, dutyStartedAt: true, dutyEndedAt: true },
  });
}

async function temPassagem(user, inicio, db) {
  if (!inicio) return false;
  const n = await db.occurrence.count({
    where: {
      condominiumId: user.condominiumId,
      createdByUserId: user.id,
      category: CATEGORIA_PASSAGEM,
      createdAt: { gte: new Date(inicio) },
      deletedAt: null,
      status: { not: "CANCELED" },
    },
  });
  return n > 0;
}

/** Situação do plantão para a tela do porteiro. */
export async function situacao(user, db = prisma, agora = new Date()) {
  let d = await doormanDo(user, db);
  if (!d) throw new ApiError("Disponível apenas para porteiros.", 403);
  // Sem plantão ainda (porteiro já logado antes desta versão) ou plantão que passou das 12h
  // sem ser encerrado (tablet que ficou logado): começa um plantão novo agora.
  // Plantão encerrado pelo botão só recomeça no próximo login.
  if (!d.dutyStartedAt || (!aberto(d, agora) && !d.dutyEndedAt)) d = await iniciarSeNecessario(user, db, agora);
  const inicio = d.dutyStartedAt ? new Date(d.dutyStartedAt) : null;
  const fim = inicio ? new Date(inicio.getTime() + DURACAO_PLANTAO_MS) : null;
  return {
    startedAt: inicio,
    endsAt: d.dutyEndedAt ? new Date(d.dutyEndedAt) : fim,
    endedAt: d.dutyEndedAt ?? null,
    open: aberto(d, agora),
    hasHandover: await temPassagem(user, inicio, db),
    handoverCategory: CATEGORIA_PASSAGEM,
  };
}

/** O porteiro pode editar este registro? Só os dele, feitos no plantão que ainda está aberto. */
export async function podeEditar(user, occurrence, db = prisma, agora = new Date()) {
  const d = await doormanDo(user, db);
  if (!d || !aberto(d, agora)) return false;
  return new Date(occurrence.createdAt).getTime() >= new Date(d.dutyStartedAt).getTime();
}

/** 28/12/2026: início do plantão aberto do porteiro (ou null), sem efeitos colaterais. */
export async function plantaoAberto(user, db = prisma, agora = new Date()) {
  const d = await doormanDo(user, db);
  return d && aberto(d, agora) ? new Date(d.dutyStartedAt) : null;
}

/** Encerrar plantão: exige a passagem de plantão registrada no Livro de Ocorrências. */
export async function encerrar(user, requestContext = null, db = prisma, agora = new Date()) {
  const d = await doormanDo(user, db);
  if (!d) throw new ApiError("Disponível apenas para porteiros.", 403);
  if (!aberto(d, agora)) throw new ApiError("Não há plantão aberto para encerrar.", 409);
  if (!(await temPassagem(user, d.dutyStartedAt, db))) {
    throw new ApiError(
      `Para encerrar o plantão, registre antes no Livro de Ocorrências a "${CATEGORIA_PASSAGEM}": como foi o plantão e o que precisa ser repassado.`,
      409,
      { code: "HANDOVER_REQUIRED", category: CATEGORIA_PASSAGEM }
    );
  }
  const atualizado = await db.doorman.update({
    where: { id: d.id },
    data: { dutyEndedAt: agora },
    select: { dutyStartedAt: true, dutyEndedAt: true },
  });
  await AuditLogService.logUpdate({
    condominiumId: user.condominiumId,
    user,
    module: "DOORMAN",
    referenceId: d.id,
    beforeData: null,
    afterData: { dutyEndedAt: agora },
    details: `Plantão encerrado (iniciado em ${new Date(d.dutyStartedAt).toLocaleString("pt-BR", { timeZone: "America/Fortaleza" })}).`,
    requestContext,
  }).catch(() => null);
  return atualizado;
}

export default { iniciarSeNecessario, situacao, podeEditar, plantaoAberto, encerrar, DURACAO_PLANTAO_MS, CATEGORIA_PASSAGEM };
