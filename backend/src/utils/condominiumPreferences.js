import prisma from "../config/prisma.js";

/**
 * Preferências do condomínio (Configurações > Preferências) usadas pelo backend.
 */

// Antecedência mínima que o morador precisa respeitar ao pedir reserva ou serviço.
export const ANTECEDENCIAS_HORAS = [0, 24, 48, 72, 168];

// Situações que podem gerar e-mail para a administração.
export const EVENTOS_ALERTA = {
  reservaCriada: "Nova reserva de área comum",
  reservaCancelada: "Reserva cancelada pelo morador",
  sugestao: "Sugestão ou reclamação de morador",
  ocorrencia: "Ocorrência registrada pela portaria",
  servicoApartamento: "Pedido de serviço no apartamento",
  retiradaSemCodigo: "Encomenda retirada sem código",
  visitaSemCodigo: "Visita liberada sem código",
};

export const MAX_EMAILS_ALERTA = 10;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizarPreferencias(preferences = {}) {
  const antecedencia = Number(preferences?.antecedenciaReservaHoras);
  const emails = Array.isArray(preferences?.emailsAlerta) ? preferences.emailsAlerta : [];
  const alertas = preferences?.alertasEmail && typeof preferences.alertasEmail === "object" ? preferences.alertasEmail : {};
  return {
    antecedenciaReservaHoras: ANTECEDENCIAS_HORAS.includes(antecedencia) ? antecedencia : 0,
    emailsAlerta: [...new Set(emails.map((e) => String(e ?? "").trim().toLowerCase()).filter((e) => EMAIL_RE.test(e)))].slice(0, MAX_EMAILS_ALERTA),
    alertasEmail: Object.fromEntries(Object.keys(EVENTOS_ALERTA).map((k) => [k, alertas[k] === true])),
  };
}

/** Valida o que o síndico enviou; devolve só os campos conhecidos. */
export function validarPreferenciasNovas(payload = {}) {
  const erros = [];
  const saida = {};
  if (payload.antecedenciaReservaHoras !== undefined) {
    const n = Number(payload.antecedenciaReservaHoras);
    if (!ANTECEDENCIAS_HORAS.includes(n)) erros.push("Antecedência de reserva inválida.");
    else saida.antecedenciaReservaHoras = n;
  }
  if (payload.emailsAlerta !== undefined) {
    if (!Array.isArray(payload.emailsAlerta)) erros.push("Informe os e-mails de alerta em lista.");
    else {
      const lista = payload.emailsAlerta.map((e) => String(e ?? "").trim().toLowerCase()).filter(Boolean);
      const invalido = lista.find((e) => !EMAIL_RE.test(e) || e.length > 200);
      if (invalido) erros.push(`E-mail inválido: ${invalido}`);
      if (lista.length > MAX_EMAILS_ALERTA) erros.push(`Informe no máximo ${MAX_EMAILS_ALERTA} e-mails de alerta.`);
      saida.emailsAlerta = [...new Set(lista)];
    }
  }
  if (payload.alertasEmail !== undefined) {
    if (!payload.alertasEmail || typeof payload.alertasEmail !== "object" || Array.isArray(payload.alertasEmail)) erros.push("Alertas por e-mail inválidos.");
    else saida.alertasEmail = Object.fromEntries(Object.keys(EVENTOS_ALERTA).map((k) => [k, payload.alertasEmail[k] === true]));
  }
  return { erros, saida };
}

export async function lerPreferencias(condominiumId, db = prisma) {
  if (!condominiumId) return normalizarPreferencias();
  const condo = await db.condominium.findFirst({ where: { id: condominiumId }, select: { settings: true, timezone: true, name: true } });
  return { ...normalizarPreferencias(condo?.settings?.preferences), timezone: condo?.timezone || "America/Sao_Paulo", condominio: condo?.name || "" };
}
