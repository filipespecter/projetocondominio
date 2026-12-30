import prisma from "../config/prisma.js";
import { ApiError } from "../utils/ApiError.js";
import AuditLogService from "./AuditLogService.js";

/**
 * PLANTÃO DO PORTEIRO (23/12/2026)
 *
 * - O plantão começa no login do porteiro e o previsto são 12 horas.
 *   Entrar de novo no meio do plantão NÃO reinicia a contagem.
 * - Durante o plantão o porteiro pode editar os registros do Livro de Ocorrências que ele
 *   fez nesse plantão. Depois de "Encerrar plantão" eles ficam fechados.
 * - "Encerrar plantão" só é aceito depois que o porteiro registra no Livro a
 *   "Passagem de plantão" (como foi o plantão e o que precisa ser repassado).
 *
 * 30/12/2026: passar de 12 horas NÃO trava mais o plantão. O porteiro continua podendo
 * registrar a passagem e encerrar. Quando o plantão é fechado depois de 12 horas, o síndico
 * (e gerentes) recebem um aviso automático com a hora de entrada e a de saída, e fica
 * registrado na auditoria. Se o porteiro saiu sem encerrar e entra de novo depois de
 * 12 horas, o plantão antigo é fechado na hora da última saída e um plantão novo começa.
 */
export const DURACAO_PLANTAO_MS = 12 * 60 * 60 * 1000;
export const CATEGORIA_PASSAGEM = "Passagem de plantão";

function aberto(doorman, _agora = new Date()) {
  return Boolean(doorman?.dutyStartedAt && !doorman.dutyEndedAt);
}

// Plantão aberto há 12 horas ou mais.
function excedido(doorman, agora = new Date()) {
  return aberto(doorman) && agora.getTime() - new Date(doorman.dutyStartedAt).getTime() >= DURACAO_PLANTAO_MS;
}

const fmt = (d) => new Date(d).toLocaleString("pt-BR", { timeZone: "America/Fortaleza", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", " às");
function duracao(inicio, fim) {
  const min = Math.max(0, Math.round((new Date(fim) - new Date(inicio)) / 60000));
  return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}`;
}

// Hora da última saída do sistema (logout) desde o início do plantão; senão, a última atividade.
async function ultimaSaida(user, inicio, db, agora) {
  if (!db.authSession) return agora;
  const s = await db.authSession.findFirst({ where: { userId: user.id, revokedAt: { not: null, gte: new Date(inicio) } }, orderBy: { revokedAt: "desc" }, select: { revokedAt: true } });
  if (s?.revokedAt) return new Date(s.revokedAt);
  const a = await db.authSession.findFirst({ where: { userId: user.id, createdAt: { gte: new Date(inicio) } }, orderBy: { lastInteractionAt: "desc" }, select: { lastInteractionAt: true } });
  return a?.lastInteractionAt ? new Date(a.lastInteractionAt) : agora;
}

/**
 * Aviso automático ao síndico e gerentes: plantão acima de 12 horas, com entrada e saída.
 * Nunca impede o porteiro de encerrar ou de entrar.
 */
export async function avisarPlantaoExcedido(user, inicio, fim, { automatico = false } = {}) {
  const nome = user?.name || user?.username || "Porteiro";
  const message = `${nome} ficou ${duracao(inicio, fim)} no plantão (mais de 12 horas). Entrada: ${fmt(inicio)}. Saída: ${fmt(fim)}.${automatico ? " O plantão foi fechado automaticamente no novo login, porque o porteiro saiu sem encerrar." : ""}`;
  const dados = { title: "Plantão acima de 12 horas", message, type: "DOORMAN_DUTY_OVERTIME", origin: "SYSTEM", module: "DOORMAN", referenceId: user.id, priority: "HIGH" };
  try {
    const { default: NotificationService } = await import("./NotificationService.js");
    await Promise.all(["CONDOMINIUM_ADMIN", "MANAGER"].map((role) => NotificationService.createForActiveRoleUsers(user.condominiumId, role, dados).catch(() => null)));
  } catch { /* o aviso não pode travar o plantão */ }
  await AuditLogService.createLog({
    condominiumId: user.condominiumId, userId: user.id, userName: user.name ?? null, userRole: user.role ?? null,
    action: "UPDATE", module: "DOORMAN", referenceId: user.id, details: `Plantão acima de 12 horas. ${message}`,
  }).catch(() => null);
  return message;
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
  if (aberto(d, agora) && !excedido(d, agora)) return d;
  // 30/12/2026: plantão antigo que passou de 12 horas sem ser encerrado — fecha na última
  // saída do porteiro, avisa o síndico e começa um plantão novo.
  if (excedido(d, agora)) {
    const fim = await ultimaSaida(user, d.dutyStartedAt, db, agora);
    await db.doorman.update({ where: { id: d.id }, data: { dutyEndedAt: fim } });
    await avisarPlantaoExcedido(user, d.dutyStartedAt, fim, { automatico: true });
  }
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
  // Sem plantão ainda (porteiro já logado antes desta versão): começa um plantão agora.
  // 30/12/2026: passar de 12 horas não reinicia nem trava o plantão (continua aberto até
  // "Encerrar plantão"). Plantão encerrado pelo botão só recomeça no próximo login.
  if (!d.dutyStartedAt) d = await iniciarSeNecessario(user, db, agora);
  const inicio = d.dutyStartedAt ? new Date(d.dutyStartedAt) : null;
  const fim = inicio ? new Date(inicio.getTime() + DURACAO_PLANTAO_MS) : null;
  return {
    startedAt: inicio,
    endsAt: d.dutyEndedAt ? new Date(d.dutyEndedAt) : fim,
    endedAt: d.dutyEndedAt ?? null,
    open: aberto(d, agora),
    // 30/12/2026: plantão acima de 12 horas (o síndico é avisado ao encerrar).
    overtime: excedido(d, agora),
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
  // 30/12/2026: encerrou depois de 12 horas — aviso automático ao síndico (entrada e saída).
  if (excedido(d, agora)) await avisarPlantaoExcedido(user, d.dutyStartedAt, agora);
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

export default { iniciarSeNecessario, situacao, podeEditar, plantaoAberto, encerrar, avisarPlantaoExcedido, DURACAO_PLANTAO_MS, CATEGORIA_PASSAGEM };
