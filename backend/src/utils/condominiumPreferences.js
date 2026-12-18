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

/**
 * Cadastro de morador: nome, telefone e e-mail são sempre obrigatórios (exceto dependente,
 * que pode não ter telefone nem e-mail próprios). Estes outros campos o síndico escolhe.
 */
export const CAMPOS_OBRIGATORIOS_MORADOR = {
  documento: "Documento (CPF/RG)",
  dataNascimento: "Data de nascimento",
};

export function normalizarCamposMorador(valor) {
  const v = valor && typeof valor === "object" ? valor : {};
  return Object.fromEntries(Object.keys(CAMPOS_OBRIGATORIOS_MORADOR).map((k) => [k, v[k] === true]));
}

const vazio = (v) => v === undefined || v === null || String(v).trim() === "";

/** Lista o que falta no cadastro do morador, conforme as regras fixas e as preferências. */
export function camposFaltandoMorador(dados = {}, preferences = {}) {
  const extras = normalizarCamposMorador(preferences?.camposObrigatoriosMorador);
  const dependente = dados.residentType === "DEPENDENT";
  const faltando = [];
  if (vazio(dados.name)) faltando.push({ campo: "name", rotulo: "Nome" });
  if (!dependente) {
    if (vazio(dados.phone)) faltando.push({ campo: "phone", rotulo: "Telefone" });
    if (vazio(dados.email)) faltando.push({ campo: "email", rotulo: "E-mail" });
    if (extras.documento && vazio(dados.document)) faltando.push({ campo: "document", rotulo: CAMPOS_OBRIGATORIOS_MORADOR.documento });
    if (extras.dataNascimento && vazio(dados.birthDate)) faltando.push({ campo: "birthDate", rotulo: CAMPOS_OBRIGATORIOS_MORADOR.dataNascimento });
  }
  return faltando;
}

export function normalizarPreferencias(preferences = {}) {
  const antecedencia = Number(preferences?.antecedenciaReservaHoras);
  const emails = Array.isArray(preferences?.emailsAlerta) ? preferences.emailsAlerta : [];
  const alertas = preferences?.alertasEmail && typeof preferences.alertasEmail === "object" ? preferences.alertasEmail : {};
  return {
    antecedenciaReservaHoras: ANTECEDENCIAS_HORAS.includes(antecedencia) ? antecedencia : 0,
    emailsAlerta: [...new Set(emails.map((e) => String(e ?? "").trim().toLowerCase()).filter((e) => EMAIL_RE.test(e)))].slice(0, MAX_EMAILS_ALERTA),
    alertasEmail: Object.fromEntries(Object.keys(EVENTOS_ALERTA).map((k) => [k, alertas[k] === true])),
    camposObrigatoriosMorador: normalizarCamposMorador(preferences?.camposObrigatoriosMorador),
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
  if (payload.camposObrigatoriosMorador !== undefined) {
    const v = payload.camposObrigatoriosMorador;
    if (!v || typeof v !== "object" || Array.isArray(v)) erros.push("Campos obrigatórios do morador inválidos.");
    else saida.camposObrigatoriosMorador = normalizarCamposMorador(v);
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
