import crypto from "node:crypto";
import prisma from "../config/prisma.js";

/**
 * EXCLUSÃO DEFINITIVA DE USUÁRIO (22/12/2026)
 *
 * Pedido: ao excluir um morador ou porteiro, o usuário de login deve sair do banco e o mesmo
 * nome de usuário poder ser usado de novo (ex.: cadastro feito no apartamento errado).
 *
 * 1. Sem histórico (nenhuma encomenda, visita, reserva, ocorrência, documento etc. ligado a ele):
 *    o cadastro (Morador/Porteiro) e o usuário são APAGADOS do banco. Sessões e notificações
 *    saem junto; a auditoria continua com o nome de quem era (userName), sem o vínculo.
 * 2. Com histórico: apagar quebraria registros antigos (quem retirou, quem registrou...).
 *    O cadastro fica arquivado só para o histórico, e do usuário são removidos os dados de acesso:
 *    usuário de login, e-mail, telefone, documento e senha. O nome de usuário e o e-mail ficam
 *    livres na hora e ninguém mais consegue entrar com essa conta.
 */

// Tabelas que não contam como histórico: somem com o usuário ou só registram eventos.
const NAO_E_HISTORICO = new Set(["AuthSession", "UserSession", "Notification", "AuditLog"]);

/** Nome de usuário "aposentado": único, até 15 caracteres, impossível de digitar no cadastro. */
export function usuarioAposentado(userId) {
  return `x${String(userId).replace(/-/g, "").slice(0, 14)}`;
}

async function referencias(db, tabelaAlvo) {
  return db.$queryRaw`
    SELECT tc.table_name::text AS tabela, kcu.column_name::text AS coluna, rc.delete_rule::text AS regra
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu ON kcu.constraint_name = tc.constraint_name AND kcu.table_schema = tc.table_schema
    JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
    JOIN information_schema.referential_constraints rc ON rc.constraint_name = tc.constraint_name AND rc.constraint_schema = tc.table_schema
    WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = current_schema() AND ccu.table_name::text = ${tabelaAlvo}`;
}

/**
 * Lista onde o registro aparece no histórico. Vazio = pode apagar sem perder nada.
 * `ignorar` = tabelas que serão apagadas junto (ex.: o próprio Morador ao apagar o Usuário).
 */
export async function historicoDe(tabelaAlvo, id, { db = prisma, ignorar = [] } = {}) {
  const achados = [];
  for (const ref of await referencias(db, tabelaAlvo)) {
    if (NAO_E_HISTORICO.has(ref.tabela) || ignorar.includes(ref.tabela) || ref.regra === "CASCADE") continue;
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(ref.tabela) || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(ref.coluna)) continue;
    const linhas = await db.$queryRawUnsafe(`SELECT COUNT(*)::int AS total FROM "${ref.tabela}" WHERE "${ref.coluna}"::text = $1`, String(id));
    const total = Number(linhas?.[0]?.total ?? 0);
    if (total > 0) achados.push({ tabela: ref.tabela, coluna: ref.coluna, total });
  }
  return achados;
}

/** Remove os dados de acesso do usuário e libera usuário/e-mail para novo cadastro. */
export async function liberarAcesso(userId, db = prisma) {
  await db.authSession?.deleteMany?.({ where: { userId } });
  await db.userSession?.deleteMany?.({ where: { userId } });
  return db.user.update({
    where: { id: userId },
    data: {
      username: usuarioAposentado(userId),
      email: null,
      phone: null,
      document: null,
      passwordHash: `excluido:${crypto.randomBytes(24).toString("hex")}`,
      status: "INACTIVE",
      deletedAt: new Date(),
    },
  });
}

/**
 * Exclui o cadastro (tabela "Resident" ou "Doorman") e o usuário.
 * Devolve { definitivo: true } quando apagou do banco, ou { definitivo: false, historico } quando
 * arquivou para o histórico e só liberou o acesso.
 */
export async function excluirCadastroEUsuario({ tabela, cadastroId, userId, db = prisma }) {
  const modelo = tabela === "Resident" ? "resident" : tabela === "Doorman" ? "doorman" : null;
  if (!modelo) throw new Error(`Tabela de cadastro não suportada: ${tabela}`);

  let historico;
  try {
    historico = [
      ...(await historicoDe(tabela, cadastroId, { db })),
      ...(userId ? await historicoDe("User", userId, { db, ignorar: [tabela] }) : []),
    ];
  } catch {
    // Sem conseguir conferir o histórico, não apaga nada: só arquiva e libera o acesso (caminho seguro).
    historico = [{ tabela: "não conferido", coluna: "", total: 1 }];
  }

  // O mesmo usuário pode ter outro cadastro ativo (ex.: também é porteiro): aí só sai este cadastro.
  const outrosCadastros = userId
    ? (await db.resident.count({ where: { userId, deletedAt: null, ...(tabela === "Resident" ? { NOT: { id: cadastroId } } : {}) } }))
      + (await db.doorman.count({ where: { userId, deletedAt: null, ...(tabela === "Doorman" ? { NOT: { id: cadastroId } } : {}) } }))
    : 0;

  if (!historico.length) {
    try {
      await db.$transaction(async (tx) => {
        await tx[modelo].delete({ where: { id: cadastroId } });
        if (userId && !outrosCadastros) await tx.user.delete({ where: { id: userId } });
      });
      return { definitivo: true, historico: [] };
    } catch (erro) {
      // Algum vínculo que a conferência não pegou: cai no caminho seguro abaixo.
      if (erro?.code !== "P2003" && erro?.code !== "P2014") throw erro;
    }
  }

  await db[modelo].update({ where: { id: cadastroId }, data: { deletedAt: new Date() } }).catch(() => null);
  if (userId && !outrosCadastros) await liberarAcesso(userId, db);
  return { definitivo: false, historico };
}

export default { usuarioAposentado, historicoDe, liberarAcesso, excluirCadastroEUsuario };
