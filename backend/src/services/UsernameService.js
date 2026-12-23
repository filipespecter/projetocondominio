import prisma from "../config/prisma.js";
import { ApiError } from "../utils/ApiError.js";

/**
 * PADRÃO DE USUÁRIO DO INFINITYCONDO
 *
 * primeiro nome + outro nome do nome completo (quem cadastra escolhe) + sigla do condomínio + número
 * Ex.: Carlos Eduardo Ferreira, Residencial Vila dos Ipês → carloseduarvi01 (ou carlosferrrvi01)
 *
 * - no máximo 15 caracteres: o outro nome é encurtado para caber (o primeiro nome só é cortado
 *   se sozinho já não couber); sigla e número ficam inteiros;
 * - minúsculo, sem acento e sem espaço; "de, da, do, das, dos, e" são ignorados;
 * - único no sistema inteiro (todos os condomínios e a Central), sem diferenciar maiúsculas.
 */

export const USUARIO_MAX = 15;
export const USUARIO_MIN = 3;
export const USUARIO_REGEX = /^[a-z0-9._-]+$/;
export const MENSAGEM_USUARIO_EM_USO = "Já existe usuário cadastrado no sistema, use outro.";

const IGNORAR = new Set(["de", "da", "do", "das", "dos", "e", "d"]);

export function normalizarParte(valor) {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Nomes válidos do nome completo, já normalizados. */
export function partesDoNome(nome) {
  return String(nome ?? "")
    .split(/\s+/)
    .map(normalizarParte)
    .filter((p) => p && !IGNORAR.has(p));
}

/** Sigla automática: iniciais do nome do condomínio (até 5). Um nome só: as 3 primeiras letras. */
export function siglaPadrao(nomeCondominio) {
  const partes = partesDoNome(nomeCondominio);
  if (!partes.length) return "cond";
  if (partes.length === 1) return partes[0].slice(0, 3);
  return partes.map((p) => p[0]).join("").slice(0, 5);
}

/** Sigla informada pela Central: 2 a 5 letras/números. Inválida → null. */
export function normalizarSigla(valor) {
  const sigla = normalizarParte(valor).slice(0, 5);
  return sigla.length >= 2 ? sigla : null;
}

export function siglaDoCondominio(condominio) {
  return normalizarSigla(condominio?.settings?.usernameSigla) ?? siglaPadrao(condominio?.name);
}

/** Monta o usuário respeitando os 15 caracteres. */
export function montarUsuario({ primeiro, outro = "", sigla, numero }) {
  const num = String(numero).padStart(2, "0");
  const livre = USUARIO_MAX - sigla.length - num.length;
  let p = primeiro || "usuario";
  let o = outro || "";
  if (o) {
    if (p.length > livre - 1) p = p.slice(0, Math.max(1, livre - 1));
    o = o.slice(0, livre - p.length);
  } else {
    p = p.slice(0, livre);
  }
  return `${p}${o}${sigla}${num}`;
}

/** Opções de "outro nome" e a escolhida (padrão: o 2º nome). */
export function opcoesDoNome(nomeCompleto, outroEscolhido) {
  const partes = partesDoNome(nomeCompleto);
  const primeiro = partes[0] ?? "";
  const opcoes = [...new Set(partes.slice(1))];
  const escolhido = normalizarParte(outroEscolhido);
  const outro = opcoes.includes(escolhido) ? escolhido : (opcoes[0] ?? "");
  return { primeiro, opcoes, outro };
}

export function validarFormato(usuario) {
  const u = String(usuario ?? "").trim().toLowerCase();
  if (u.length < USUARIO_MIN || u.length > USUARIO_MAX) {
    throw new ApiError(`O usuário deve ter de ${USUARIO_MIN} a ${USUARIO_MAX} caracteres.`, 400);
  }
  if (!USUARIO_REGEX.test(u)) {
    throw new ApiError("Use só letras sem acento, números, ponto, hífen ou sublinhado no usuário.", 400);
  }
  return u;
}

/**
 * Conta excluída (22/12/2026): marcada como excluída ou morador/porteiro sem nenhum cadastro ativo.
 * O nome de uma conta assim fica livre para um novo cadastro.
 */
export async function contaExcluida(userId, db = prisma) {
  if (!db.user?.findUnique || !db.resident?.count || !db.doorman?.count) return false; // sem como conferir: trata como em uso
  const u = await db.user.findUnique({ where: { id: userId }, select: { role: true, deletedAt: true } });
  if (!u) return true;
  if (u.deletedAt) return true;
  if (!["RESIDENT", "DOORMAN"].includes(u.role)) return false;
  const [total, ativos] = await Promise.all([
    Promise.all([db.resident.count({ where: { userId } }), db.doorman.count({ where: { userId } })]).then(([a, b]) => a + b),
    Promise.all([db.resident.count({ where: { userId, deletedAt: null } }), db.doorman.count({ where: { userId, deletedAt: null } })]).then(([a, b]) => a + b),
  ]);
  return total > 0 && ativos === 0;
}

async function donosDoNome(usuario, { ignorarUserId = null, db = prisma } = {}) {
  const u = String(usuario ?? "").trim().toLowerCase();
  if (!u) return [];
  const where = { username: { equals: u, mode: "insensitive" }, ...(ignorarUserId ? { id: { not: ignorarUserId } } : {}) };
  if (!db.user.findMany) { const um = await db.user.findFirst({ where, select: { id: true } }); return um ? [um] : []; }
  return db.user.findMany({ where, select: { id: true } });
}

/** Algum usuário ATIVO (de qualquer condomínio ou da Central) usa este nome? Contas excluídas não contam. */
export async function usuarioEmUso(usuario, { ignorarUserId = null, db = prisma } = {}) {
  for (const dono of await donosDoNome(usuario, { ignorarUserId, db })) {
    if (!(await contaExcluida(dono.id, db))) return true;
  }
  return false;
}

/** No momento do cadastro: tira o nome de contas já excluídas (só delas), para o novo usuário poder usá-lo. */
export async function liberarNomeDeExcluidos(usuario, { ignorarUserId = null, db = prisma } = {}) {
  const { liberarAcesso } = await import("./UserPurgeService.js");
  for (const dono of await donosDoNome(usuario, { ignorarUserId, db })) {
    if (await contaExcluida(dono.id, db)) await liberarAcesso(dono.id, db);
  }
}

export async function garantirDisponivel(usuario, opcoes = {}) {
  if (await usuarioEmUso(usuario, opcoes)) throw new ApiError(MENSAGEM_USUARIO_EM_USO, 409);
  await liberarNomeDeExcluidos(usuario, opcoes);
}

/** Usuário novo ou alterado: formato + único no sistema. Devolve o usuário normalizado. */
export async function validarNovoUsuario(usuario, opcoes = {}) {
  const u = validarFormato(usuario);
  await garantirDisponivel(u, opcoes);
  return u;
}

/**
 * O usuário segue o padrão? (22/12/2026: fora do padrão o sistema sugere e pede confirmação,
 * mas deixa criar; usuários antigos não são afetados.)
 * Padrão: começa pelo primeiro nome (ou o começo dele) e termina com a sigla do condomínio + número.
 */
export function seguePadrao(usuario, { nome, sigla }) {
  const u = String(usuario ?? "").trim().toLowerCase();
  const s = normalizarParte(sigla);
  const primeiro = partesDoNome(nome)[0] ?? "";
  if (!u || !s) return false;
  const fim = u.match(new RegExp(`^([a-z]+)${s}\\d{2,3}$`));
  if (!fim) return false;
  if (!primeiro) return true;
  const inicio = primeiro.slice(0, Math.min(4, primeiro.length));
  return fim[1].length >= 3 && fim[1].startsWith(inicio);
}

export async function conferirPadraoNoCondominio(condominiumId, { usuario, nome }) {
  const condominio = await prisma.condominium.findUnique({ where: { id: condominiumId }, select: { name: true, settings: true } });
  if (!condominio) throw new ApiError("Condomínio não encontrado.", 404);
  const sigla = siglaDoCondominio(condominio);
  const segue = seguePadrao(usuario, { nome, sigla });
  let sugestao = "";
  if (!segue && partesDoNome(nome).length) {
    try { sugestao = (await sugerirUsuario({ nome, sigla })).usuario; } catch { sugestao = ""; }
  }
  return { usuario: String(usuario ?? "").trim().toLowerCase(), segue, sugestao, sigla, exemplo: montarUsuario({ primeiro: "carlos", outro: "eduardo", sigla, numero: 1 }) };
}

/** Sugestão livre para um nome completo e uma sigla. */
export async function sugerirUsuario({ nome, outro, sigla, reservados = new Set(), db = prisma }) {
  const { primeiro, opcoes, outro: escolhido } = opcoesDoNome(nome, outro);
  if (!primeiro) return { usuario: "", opcoes, outro: escolhido, sigla };
  for (let n = 1; n <= 999; n += 1) {
    const usuario = montarUsuario({ primeiro, outro: escolhido, sigla, numero: n });
    if (!reservados.has(usuario) && !(await usuarioEmUso(usuario, { db }))) return { usuario, opcoes, outro: escolhido, sigla };
  }
  throw new ApiError("Não foi possível gerar um usuário livre. Informe um manualmente.", 409);
}

export async function sugerirParaCondominio(condominiumId, { nome, outro, sigla } = {}) {
  const condominio = await prisma.condominium.findUnique({ where: { id: condominiumId }, select: { name: true, settings: true } });
  if (!condominio) throw new ApiError("Condomínio não encontrado.", 404);
  const s = normalizarSigla(sigla) ?? siglaDoCondominio(condominio);
  return sugerirUsuario({ nome, outro, sigla: s });
}

export default {
  USUARIO_MAX, MENSAGEM_USUARIO_EM_USO, normalizarParte, partesDoNome, siglaPadrao, normalizarSigla, siglaDoCondominio,
  montarUsuario, opcoesDoNome, validarFormato, contaExcluida, usuarioEmUso, liberarNomeDeExcluidos, garantirDisponivel, validarNovoUsuario, sugerirUsuario, sugerirParaCondominio,
};
