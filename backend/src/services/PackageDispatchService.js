import prisma from "../config/prisma.js";
import { ApiError } from "../utils/ApiError.js";
import AuditLogService from "./AuditLogService.js";
import NotificationService from "./NotificationService.js";

/**
 * ENCOMENDAS DE SAÍDA (23/12/2026)
 * O morador desce e deixa na portaria algo para uma pessoa de fora buscar (amigo, Uber, motoboy).
 * A portaria registra (apartamento, o que é, quem vem buscar) e, quando a pessoa chega,
 * dá baixa com o nome de quem levou. O morador é avisado da retirada.
 */
const texto = (v, max) => {
  const t = String(v ?? "").trim().replace(/\s+/g, " ");
  return t ? t.slice(0, max) : null;
};

const incluir = {
  apartment: { select: { id: true, block: true, number: true } },
  resident: { select: { id: true, userId: true, user: { select: { name: true } } } },
  createdBy: { select: { id: true, name: true } },
};

export async function listar(user, { status = "WAITING", limite = 50 } = {}, db = prisma) {
  const where = { condominiumId: user.condominiumId };
  if (status && status !== "ALL") where.status = status;
  const linhas = await db.packageDispatch.findMany({
    where,
    include: incluir,
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(Number(limite) || 50, 1), 200),
  });
  const ids = [...new Set(linhas.map((l) => l.pickedUpRegisteredByUserId).filter(Boolean))];
  const quem = ids.length ? await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  return linhas.map((l) => ({ ...l, pickedUpRegisteredBy: quem.find((u) => u.id === l.pickedUpRegisteredByUserId) ?? null }));
}

export async function registrar(user, dados, requestContext = null, db = prisma) {
  const description = texto(dados?.description, 300);
  const recipientName = texto(dados?.recipientName, 120);
  if (!dados?.apartmentId) throw new ApiError("Informe o apartamento de onde sai a encomenda.", 400);
  if (!description || description.length < 3) throw new ApiError("Descreva o que foi deixado (ex.: sacola, caixa pequena).", 400);
  if (!recipientName || recipientName.length < 2) throw new ApiError("Informe quem vem buscar (nome, 'Uber', 'motoboy'...).", 400);

  const apto = await db.apartment.findFirst({ where: { id: dados.apartmentId, condominiumId: user.condominiumId, deletedAt: null }, select: { id: true } });
  if (!apto) throw new ApiError("Apartamento não encontrado neste condomínio.", 404);

  let residentId = null;
  if (dados.residentId) {
    const r = await db.resident.findFirst({ where: { id: dados.residentId, apartmentId: apto.id, condominiumId: user.condominiumId, deletedAt: null }, select: { id: true } });
    if (!r) throw new ApiError("Morador não encontrado neste apartamento.", 404);
    residentId = r.id;
  }

  const criado = await db.packageDispatch.create({
    data: {
      condominiumId: user.condominiumId,
      apartmentId: apto.id,
      residentId,
      description,
      recipientName,
      recipientInfo: texto(dados.recipientInfo, 160),
      notes: texto(dados.notes, 500),
      createdByUserId: user.id,
    },
    include: incluir,
  });

  await AuditLogService.logCreate({
    condominiumId: user.condominiumId,
    user,
    module: "PACKAGE",
    referenceId: criado.id,
    afterData: { description, recipientName, apartmentId: apto.id },
    details: `Encomenda de SAÍDA registrada: "${description}" para ${recipientName} buscar.`,
    requestContext,
  }).catch(() => null);

  return criado;
}

async function buscar(user, id, db) {
  const d = await db.packageDispatch.findFirst({ where: { id, condominiumId: user.condominiumId }, include: incluir });
  if (!d) throw new ApiError("Encomenda de saída não encontrada.", 404);
  return d;
}

export async function entregar(user, id, dados, requestContext = null, db = prisma) {
  const antes = await buscar(user, id, db);
  if (antes.status !== "WAITING") throw new ApiError("Esta encomenda de saída já foi entregue ou cancelada.", 409);
  const nome = texto(dados?.pickedUpByName, 120) ?? antes.recipientName;
  if (!nome || nome.length < 2) throw new ApiError("Informe quem levou a encomenda.", 400);

  const depois = await db.packageDispatch.update({
    where: { id },
    data: {
      status: "PICKED_UP",
      pickedUpAt: new Date(),
      pickedUpByName: nome,
      pickedUpDocument: texto(dados?.pickedUpDocument, 40),
      pickedUpRegisteredByUserId: user.id,
    },
    include: incluir,
  });

  if (antes.resident?.userId) {
    await NotificationService.createForUser(user.condominiumId, antes.resident.userId, {
      title: "Sua encomenda saiu da portaria",
      message: `"${antes.description}" foi retirada por ${nome}.`,
      type: "PACKAGE_DISPATCH_PICKED_UP",
      origin: "DOORMAN",
      module: "PACKAGE",
      referenceId: id,
      priority: "NORMAL",
    }).catch(() => null);
  }

  await AuditLogService.logUpdate({
    condominiumId: user.condominiumId,
    user,
    module: "PACKAGE",
    referenceId: id,
    beforeData: { status: antes.status },
    afterData: { status: "PICKED_UP", pickedUpByName: nome },
    details: `Encomenda de SAÍDA entregue a ${nome}.`,
    requestContext,
  }).catch(() => null);

  return depois;
}

export async function cancelar(user, id, motivo, requestContext = null, db = prisma) {
  const antes = await buscar(user, id, db);
  if (antes.status !== "WAITING") throw new ApiError("Só dá para cancelar uma encomenda de saída que ainda está aguardando.", 409);
  const cancelReason = texto(motivo, 300);
  if (!cancelReason || cancelReason.length < 5) throw new ApiError("Informe o motivo do cancelamento (ex.: o morador buscou de volta).", 400);
  const depois = await db.packageDispatch.update({
    where: { id },
    data: { status: "CANCELED", canceledAt: new Date(), cancelReason },
    include: incluir,
  });
  await AuditLogService.logUpdate({
    condominiumId: user.condominiumId,
    user,
    module: "PACKAGE",
    referenceId: id,
    beforeData: { status: antes.status },
    afterData: { status: "CANCELED" },
    details: `Encomenda de SAÍDA cancelada. Motivo: ${cancelReason}`,
    requestContext,
  }).catch(() => null);
  return depois;
}

export default { listar, registrar, entregar, cancelar };
