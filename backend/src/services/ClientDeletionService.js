import prisma from "../config/prisma.js";
import { ApiError } from "../utils/ApiError.js";

const normalizar = (v) => String(v ?? "").normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Exclui um cliente (condomínio) pela Central.
 *
 * A exclusão é lógica (o registro recebe deletedAt) para preservar o histórico
 * financeiro e de auditoria exigido por lei, mas na prática o cliente some da
 * Central e ninguém do condomínio consegue mais entrar:
 * - condomínio marcado como excluído e cancelado;
 * - assinaturas em aberto canceladas;
 * - cobranças pendentes ou vencidas canceladas (não podem mais ser pagas);
 * - todos os usuários do condomínio desativados e com as sessões encerradas.
 */
export async function deleteClient({ actor, condominiumId, confirmName, reason, requestContext = null }, { db = prisma } = {}) {
  if (!actor?.id || !["PLATFORM_OWNER", "PLATFORM_ADMIN"].includes(actor.role)) {
    throw new ApiError("Somente o proprietário ou um administrador da Central pode excluir clientes.", 403);
  }
  if (!condominiumId || !/^[0-9a-f-]{36}$/i.test(String(condominiumId))) throw new ApiError("Cliente inválido.", 400);
  const motivo = String(reason ?? "").trim().slice(0, 500);

  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT id FROM "Condominium" WHERE id = ${condominiumId}::uuid FOR UPDATE`;
    const condominium = await tx.condominium.findFirst({ where: { id: condominiumId, deletedAt: null }, select: { id: true, name: true, status: true } });
    if (!condominium) throw new ApiError("Cliente não encontrado ou já excluído.", 404);
    if (!confirmName || normalizar(confirmName) !== normalizar(condominium.name)) {
      throw new ApiError("Para confirmar, digite exatamente o nome do cliente.", 422);
    }

    const agora = new Date();
    const subs = await tx.subscription.updateMany({
      where: { condominiumId, status: { in: ["TRIAL", "ACTIVE", "OVERDUE", "SUSPENDED"] } },
      data: { status: "CANCELED", canceledAt: agora, cancellationReason: "Cliente excluído pela Central." },
    });
    const charges = await tx.charge.updateMany({
      where: { condominiumId, status: { in: ["PENDING", "OVERDUE"] } },
      data: { status: "CANCELED" },
    });
    const usuarios = await tx.user.findMany({ where: { condominiumId, deletedAt: null }, select: { id: true } });
    const ids = usuarios.map((u) => u.id);
    if (ids.length) {
      await tx.authSession.updateMany({ where: { userId: { in: ids }, revokedAt: null }, data: { revokedAt: agora, revokeReason: "CLIENT_DELETED" } });
      await tx.user.updateMany({ where: { id: { in: ids } }, data: { status: "INACTIVE", deletedAt: agora, securityVersion: { increment: 1 } } });
    }
    await tx.condominium.update({ where: { id: condominiumId }, data: { status: "CANCELED", deletedAt: agora } });

    const resumo = `Cliente "${condominium.name}" excluído pela Central. Situação anterior: ${condominium.status}. ` +
      `${subs.count} assinatura(s) cancelada(s), ${charges.count} cobrança(s) em aberto cancelada(s), ${ids.length} usuário(s) desativado(s).` +
      (motivo ? ` Motivo: ${motivo}` : "");
    await tx.auditLog.create({
      data: {
        condominiumId,
        userId: actor.id,
        userName: actor.name ?? null,
        userRole: actor.role,
        action: "DELETE",
        module: "PLATFORM_CLIENT",
        referenceId: condominiumId,
        details: resumo,
        ipAddress: requestContext?.ipAddress ?? null,
        userAgent: requestContext?.userAgent ?? null,
        requestId: requestContext?.requestId ?? null,
      },
    });
    return { condominiumId, name: condominium.name, canceledSubscriptions: subs.count, canceledCharges: charges.count, disabledUsers: ids.length };
  });
}
