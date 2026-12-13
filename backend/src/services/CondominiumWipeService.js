import prisma from "../config/prisma.js";
import Password from "../utils/Password.js";
import { ApiError } from "../utils/ApiError.js";
import { z } from "zod";

/**
 * "Apagar todos os dados" do condomínio (Área de risco do síndico mestre).
 *
 * Proteções, todas conferidas no servidor:
 * 1. somente o síndico mestre (CONDOMINIUM_ADMIN) ativo;
 * 2. backup completo (exportação "Todo o histórico" com todos os tipos, sem corte)
 *    gerado por este condomínio nas últimas 24 horas;
 * 3. confirmação marcada de que o arquivo do backup foi baixado e guardado;
 * 4. frase "APAGAR TUDO <nome do condomínio>";
 * 5. usuário e senha do síndico.
 *
 * A exclusão é lógica (deletedAt): os registros saem de todas as telas, mas continuam
 * guardados no servidor para auditoria e recuperação pela Central em caso de engano.
 * Números de apartamento, usuários, e-mails e códigos recebem um sufixo para que possam
 * ser cadastrados de novo depois.
 *
 * Fica como está: o condomínio e seus dados cadastrais, o síndico e os usuários
 * administrativos, plano, assinatura e cobranças da InfinityCondo, configurações
 * (aparência, WhatsApp), categorias de despesa, documentos do condomínio e auditoria.
 */

export const BACKUP_VALIDADE_HORAS = 24;

// Ordem pensada para não violar relações: primeiro o que depende do apartamento/usuário.
export const ITENS_APAGADOS = [
  { id: "encomendas", nome: "Encomendas", modelo: "package" },
  { id: "visitantes", nome: "Visitantes", modelo: "visitor" },
  { id: "reservas", nome: "Reservas", modelo: "reservation" },
  { id: "respostasOcorrencias", nome: "Respostas de ocorrências", modelo: "occurrenceReply" },
  { id: "ocorrencias", nome: "Ocorrências", modelo: "occurrence" },
  { id: "avisos", nome: "Avisos e assembleias", modelo: "notice" },
  { id: "notificacoes", nome: "Notificações", modelo: "notification" },
  { id: "acessosPrestadores", nome: "Acessos de prestadores", modelo: "providerAccess" },
  { id: "prestadores", nome: "Prestadores de serviço", modelo: "serviceProvider" },
  { id: "servicosParticulares", nome: "Serviços particulares", modelo: "privateServiceRequest" },
  { id: "registrosOperacionais", nome: "Registros operacionais", modelo: "operationalRecord" },
  { id: "contatos", nome: "Contatos autorizados", modelo: "apartmentContact" },
  { id: "moradores", nome: "Moradores", modelo: "resident" },
  { id: "porteiros", nome: "Porteiros", modelo: "doorman" },
  { id: "areasComuns", nome: "Áreas comuns", modelo: "commonArea" },
  { id: "ativos", nome: "Ativos e patrimônio", modelo: "asset" },
  { id: "despesas", nome: "Despesas", modelo: "expense" },
  { id: "contratos", nome: "Contratos", modelo: "contract" },
  { id: "fornecedores", nome: "Fornecedores", modelo: "supplier" },
  { id: "apartamentos", nome: "Apartamentos", modelo: "apartment" },
];

export const ITENS_MANTIDOS = [
  "Dados cadastrais do condomínio",
  "Síndico mestre e usuários administrativos",
  "Plano, assinatura e cobranças da InfinityCondo",
  "Configurações (aparência, WhatsApp e preferências)",
  "Categorias de despesa e documentos do condomínio",
  "Auditoria e histórico de suporte",
];

const ROLES_APAGADOS = ["RESIDENT", "DOORMAN"];

function exigirSindico(user) {
  if (!user?.condominiumId || user.role !== "CONDOMINIUM_ADMIN") {
    throw new ApiError("Somente o síndico mestre pode apagar os dados do condomínio.", 403);
  }
}

export function fraseConfirmacao(nome) {
  return `APAGAR TUDO ${String(nome ?? "").trim()}`;
}

/** Último backup completo do condomínio (auditoria da exportação "Todo o histórico"). */
export async function ultimoBackupCompleto(condominiumId, db = prisma) {
  const logs = await db.auditLog.findMany({
    where: { condominiumId, module: "DATA_EXPORT", action: "EXPORT", deletedAt: null },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: { createdAt: true, userName: true, afterData: true },
  });
  const log = logs.find((l) => l.afterData?.periodo === "tudo" && l.afterData?.completo === true);
  if (!log) return null;
  const validoAte = new Date(new Date(log.createdAt).getTime() + BACKUP_VALIDADE_HORAS * 3600 * 1000);
  return { em: log.createdAt, por: log.userName ?? null, validoAte, valido: validoAte > new Date() };
}

async function contar(db, condominiumId) {
  const scope = { condominiumId, deletedAt: null };
  const totais = await Promise.all(ITENS_APAGADOS.map((i) => db[i.modelo].count({ where: scope })));
  const usuarios = await db.user.count({ where: { ...scope, role: { in: ROLES_APAGADOS } } });
  const hoje = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
  const [naPortaria, dentro, reservasFuturas] = await Promise.all([
    db.package.count({ where: { ...scope, status: { in: ["RECEIVED", "EXPECTED"] } } }),
    db.visitor.count({ where: { ...scope, status: "INSIDE" } }),
    db.reservation.count({ where: { ...scope, status: { in: ["PENDING", "APPROVED"] }, reservationDate: { gte: hoje } } }),
  ]);
  return {
    itens: ITENS_APAGADOS.map((i, k) => ({ id: i.id, nome: i.nome, total: totais[k] })),
    acessos: usuarios,
    total: totais.reduce((s, n) => s + n, 0),
    pendencias: { encomendasNaPortaria: naPortaria, visitantesDentro: dentro, reservasFuturas },
  };
}

/** O que será apagado, o que fica e a situação do backup. Não altera nada. */
export async function previewWipe(user, db = prisma) {
  exigirSindico(user);
  const condo = await db.condominium.findUnique({ where: { id: user.condominiumId }, select: { name: true } });
  if (!condo) throw new ApiError("Condomínio não encontrado.", 404);
  const [contagem, backup] = await Promise.all([contar(db, user.condominiumId), ultimoBackupCompleto(user.condominiumId, db)]);
  return { ...contagem, mantidos: ITENS_MANTIDOS, backup, frase: fraseConfirmacao(condo.name), validadeBackupHoras: BACKUP_VALIDADE_HORAS };
}

const schema = z.object({
  confirmation: z.string().max(300),
  username: z.string().trim().min(1).max(150),
  password: z.string().min(1).max(200),
  backupConfirmed: z.literal(true),
}).strict();

/** Apaga (exclusão lógica) todos os dados operacionais do condomínio. */
export async function executeWipe(user, body, requestContext = null, db = prisma) {
  exigirSindico(user);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    if (body && body.backupConfirmed !== true) throw new ApiError("Confirme que baixou e guardou o backup completo.", 422);
    throw new ApiError("Confira a frase, o usuário e a senha.", 422);
  }
  const d = parsed.data;
  const condominiumId = user.condominiumId;

  const u = await db.user.findFirst({
    where: { id: user.id, condominiumId, role: "CONDOMINIUM_ADMIN", status: "ACTIVE", deletedAt: null },
    select: { username: true, email: true, passwordHash: true, lockedUntil: true },
  });
  const usuarioConfere = u && [u.username, u.email].filter(Boolean).some((x) => String(x).toLowerCase() === d.username.toLowerCase());
  if (!u || !usuarioConfere || (u.lockedUntil && u.lockedUntil > new Date()) || !(await Password.compare(d.password, u.passwordHash))) {
    await db.auditLog.create({ data: { condominiumId, userId: user.id, userName: user.name ?? null, userRole: user.role, action: "DENIED", module: "CONDOMINIUM_WIPE", details: "Tentativa de apagar todos os dados recusada: usuário ou senha não conferem.", ipAddress: requestContext?.ipAddress ?? null, userAgent: requestContext?.userAgent ?? null, requestId: requestContext?.requestId ?? null } }).catch(() => {});
    throw new ApiError("Usuário ou senha não conferem.", 403);
  }

  const backup = await ultimoBackupCompleto(condominiumId, db);
  if (!backup?.valido) {
    throw new ApiError(`Faça o backup completo antes de apagar. Ele precisa ter sido gerado nas últimas ${BACKUP_VALIDADE_HORAS} horas.`, 409);
  }

  const resumo = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT id FROM "Condominium" WHERE id = ${condominiumId}::uuid FOR UPDATE`;
    const condo = await tx.condominium.findUnique({ where: { id: condominiumId }, select: { name: true, settings: true } });
    if (!condo) throw new ApiError("Condomínio não encontrado.", 404);
    if (d.confirmation.trim() !== fraseConfirmacao(condo.name)) throw new ApiError(`Digite exatamente: ${fraseConfirmacao(condo.name)}`, 422);

    const agora = new Date();
    const sufixo = `~apagado-${agora.getTime().toString(36)}`;
    const antes = await contar(tx, condominiumId);

    // Usuários de moradores e porteiros: desativados, sessões encerradas e login liberado para reuso.
    const usuarios = await tx.user.findMany({ where: { condominiumId, deletedAt: null, role: { in: ROLES_APAGADOS } }, select: { id: true } });
    const ids = usuarios.map((x) => x.id);
    if (ids.length) {
      await tx.authSession.updateMany({ where: { userId: { in: ids }, revokedAt: null }, data: { revokedAt: agora, revokeReason: "CONDOMINIUM_WIPED" } });
      await tx.$executeRaw`UPDATE "User" SET "username" = "username" || ${sufixo}, "email" = CASE WHEN "email" IS NULL THEN NULL ELSE "email" || ${sufixo} END, "status" = 'INACTIVE', "securityVersion" = "securityVersion" + 1, "deletedAt" = ${agora} WHERE "condominiumId" = ${condominiumId}::uuid AND "deletedAt" IS NULL AND "role"::text IN ('RESIDENT','DOORMAN')`;
    }

    // Códigos e números únicos recebem sufixo para poderem ser usados de novo.
    await tx.$executeRaw`UPDATE "Doorman" SET "code" = "code" || ${sufixo}, "deletedAt" = ${agora} WHERE "condominiumId" = ${condominiumId}::uuid AND "deletedAt" IS NULL`;
    await tx.$executeRaw`UPDATE "Apartment" SET "number" = "number" || ${sufixo}, "deletedAt" = ${agora} WHERE "condominiumId" = ${condominiumId}::uuid AND "deletedAt" IS NULL`;
    await tx.$executeRaw`UPDATE "Supplier" SET "document" = CASE WHEN "document" IS NULL THEN NULL ELSE "document" || ${sufixo} END, "deletedAt" = ${agora} WHERE "condominiumId" = ${condominiumId}::uuid AND "deletedAt" IS NULL`;

    for (const item of ITENS_APAGADOS) {
      if (["porteiros", "apartamentos", "fornecedores"].includes(item.id)) continue;
      await tx[item.modelo].updateMany({ where: { condominiumId, deletedAt: null }, data: { deletedAt: agora } });
    }
    if (tx.packagePickupSecret?.deleteMany) await tx.packagePickupSecret.deleteMany({ where: { condominiumId } });
    // Pendências da passagem de serviço não podem aparecer para a nova equipe.
    if (tx.shiftHandover?.updateMany) await tx.shiftHandover.updateMany({ where: { condominiumId, resolvedAt: null }, data: { resolvedAt: agora, resolvedByUserId: user.id } });

    const settings = { ...(condo.settings || {}) };
    delete settings.structure;
    delete settings.structureLastChange;
    await tx.condominium.update({ where: { id: condominiumId }, data: { settings } });

    const detalhes = antes.itens.filter((i) => i.total).map((i) => `${i.nome}: ${i.total}`).join(", ") || "nenhum registro";
    await tx.auditLog.create({
      data: {
        condominiumId, userId: user.id, userName: user.name ?? null, userRole: user.role,
        action: "DELETE", module: "CONDOMINIUM_WIPE", referenceId: condominiumId,
        details: `Todos os dados do condomínio apagados pelo síndico (exclusão lógica). ${detalhes}; ${ids.length} acesso(s) de moradores e porteiros desativado(s). Backup completo de ${new Date(backup.em).toLocaleString("pt-BR", { timeZone: "America/Fortaleza" })}.`,
        afterData: { itens: antes.itens, acessos: ids.length, backupEm: backup.em },
        ipAddress: requestContext?.ipAddress ?? null, userAgent: requestContext?.userAgent ?? null, requestId: requestContext?.requestId ?? null,
      },
    });
    return { itens: antes.itens, total: antes.total, acessos: ids.length };
  }, { timeout: 120000 });

  return resumo;
}
