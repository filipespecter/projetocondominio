import prisma from "../config/prisma.js";
import { ApiError } from "../utils/ApiError.js";

/**
 * Preferências de tela de cada usuário (22/12/2026).
 * Ficam no próprio usuário (coluna User.uiPreferences), então valem ao sair e entrar de novo,
 * em outro aparelho e não afetam outros usuários. Só telas e valores conhecidos são aceitos.
 */
const TELAS = {
  apartamentos: {
    ordem: ["original", "asc", "desc", "up", "down", "block"],
  },
};

function limpar(tela, valores) {
  const regras = TELAS[tela];
  if (!regras) throw new ApiError("Tela de preferência desconhecida.", 400);
  const limpo = {};
  for (const [chave, permitidos] of Object.entries(regras)) {
    if (valores?.[chave] === undefined) continue;
    if (!permitidos.includes(valores[chave])) throw new ApiError(`Valor inválido para ${chave}.`, 400);
    limpo[chave] = valores[chave];
  }
  return limpo;
}

export async function lerPreferencias(userId, tela, db = prisma) {
  if (!TELAS[tela]) throw new ApiError("Tela de preferência desconhecida.", 400);
  const u = await db.user.findUnique({ where: { id: userId }, select: { uiPreferences: true } });
  const todas = u?.uiPreferences && typeof u.uiPreferences === "object" ? u.uiPreferences : {};
  return todas[tela] && typeof todas[tela] === "object" ? todas[tela] : {};
}

export async function salvarPreferencias(userId, tela, valores, db = prisma) {
  const limpo = limpar(tela, valores);
  const u = await db.user.findUnique({ where: { id: userId }, select: { uiPreferences: true } });
  const todas = u?.uiPreferences && typeof u.uiPreferences === "object" ? { ...u.uiPreferences } : {};
  todas[tela] = { ...(todas[tela] ?? {}), ...limpo };
  await db.user.update({ where: { id: userId }, data: { uiPreferences: todas } });
  return todas[tela];
}

export default { lerPreferencias, salvarPreferencias };
