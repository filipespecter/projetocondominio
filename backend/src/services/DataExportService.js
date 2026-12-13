import prisma from "../config/prisma.js";
import { ApiError } from "../utils/ApiError.js";
import AuditLogService from "./AuditLogService.js";
import { rotulo } from "../utils/rotulosPtBr.js";

/**
 * Exportação de dados do condomínio por período (síndico mestre).
 *
 * O síndico escolhe o período (24 horas, 3 dias, 1 semana, 1 mês ou
 * 3 meses) e os tipos de dado. Entram os registros CRIADOS, ALTERADOS ou
 * EXCLUÍDOS dentro do período; a coluna "Movimento" diz qual foi.
 * A resposta traz as linhas prontas; a planilha (.xlsx) é montada na tela.
 *
 * Não saem senhas, tokens, caminhos de arquivo nem números de documento
 * de pessoas físicas.
 */

const DIA = 24 * 60 * 60 * 1000;
const MAX_LINHAS = 20000;
// Backup completo (todo o histórico) aceita mais linhas por aba.
const MAX_LINHAS_TUDO = 100000;
const FUSO = "America/Fortaleza";

export const PERIODOS_EXPORTACAO = [
  { id: "24h", nome: "Últimas 24 horas", ms: DIA },
  { id: "3d", nome: "Últimos 3 dias", ms: 3 * DIA },
  { id: "7d", nome: "Última semana", ms: 7 * DIA },
  { id: "30d", nome: "Último mês", ms: 30 * DIA },
  { id: "90d", nome: "Último trimestre", ms: 90 * DIA },
  { id: "180d", nome: "Últimos 6 meses", ms: 180 * DIA },
  // Backup completo: tudo o que existe, ativo ou excluído. Exigido antes de "Apagar todos os dados".
  { id: "tudo", nome: "Todo o histórico (backup completo)", ms: 100 * 365 * DIA },
];

const TXT = {
  apartamento: { UNKNOWN: "Não informado", OCCUPIED: "Ocupado", VACANT: "Vago", MAINTENANCE: "Em manutenção", INACTIVE: "Inativo" },
  usuario: { ACTIVE: "Ativo", INACTIVE: "Inativo", BLOCKED: "Bloqueado", PENDING: "Pendente" },
  morador: { OWNER: "Proprietário", TENANT: "Inquilino", DEPENDENT: "Dependente", OTHER: "Outro" },
  turno: { MORNING: "Manhã", AFTERNOON: "Tarde", NIGHT: "Noite", TWELVE_BY_THIRTY_SIX: "12x36", OTHER: "Outro" },
  reserva: { PENDING: "Pendente", APPROVED: "Aprovada", DENIED: "Recusada", CANCELED: "Cancelada", COMPLETED: "Concluída" },
  aviso: { DRAFT: "Rascunho", PUBLISHED: "Publicado", ARCHIVED: "Arquivado" },
  tipoAviso: { NOTICE: "Aviso", ASSEMBLY: "Assembleia" },
  fornecedor: { ACTIVE: "Ativo", INACTIVE: "Inativo" },
  tipoFornecedor: { COMPANY: "Empresa", INDIVIDUAL: "Pessoa física", FREELANCER: "Autônomo" },
  contrato: { ACTIVE: "Ativo", EXPIRES_SOON: "Vence em breve", EXPIRED: "Vencido", CLOSED: "Encerrado", CANCELED: "Cancelado" },
  tipoContrato: { CONTRACT: "Contrato", ONE_OFF_SERVICE: "Serviço avulso" },
  encomenda: { EXPECTED: "Aguardando chegada", RECEIVED: "Na portaria", DELIVERED: "Retirada", CANCELED: "Cancelada" },
  formaRetirada: { QR: "QR Code", CODE: "Código", MANUAL: "Sem código" },
};

const sim = (v) => (v ? "Sim" : "Não");
const t = (mapa, v) => (v == null ? "" : mapa[v] ?? String(v));
const dataHora = (d) => (d ? new Date(d).toLocaleString("pt-BR", { timeZone: FUSO, dateStyle: "short", timeStyle: "short" }) : "");
const data = (d) => (d ? new Date(d).toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "");
const reais = (centavos) => (centavos == null ? "" : Math.round(centavos) / 100);
const apto = (a) => (a ? `${a.block} - ${a.number}` : "");
const idade = (nascimento) => {
  if (!nascimento) return "";
  const n = new Date(nascimento);
  const hoje = new Date();
  let anos = hoje.getUTCFullYear() - n.getUTCFullYear();
  const m = hoje.getUTCMonth() - n.getUTCMonth();
  if (m < 0 || (m === 0 && hoje.getUTCDate() < n.getUTCDate())) anos -= 1;
  return anos;
};

function movimento(r, desde) {
  if (desde.getTime() < Date.now() - 90 * 365 * DIA) return r.deletedAt ? "Excluído" : "Ativo";
  if (r.deletedAt && r.deletedAt >= desde) return "Excluído";
  if (r.createdAt >= desde) return "Novo";
  return "Alterado";
}
const datas = (r, desde) => [movimento(r, desde), dataHora(r.createdAt), dataHora(r.updatedAt), dataHora(r.deletedAt)];
const COLUNAS_DATAS = ["Movimento", "Cadastrado em", "Alterado em", "Excluído em"];

// Cada tipo: colunas, consulta e como montar a linha.
export const MODULOS_EXPORTACAO = [
  {
    id: "apartamentos",
    nome: "Apartamentos",
    modelo: "apartment",
    colunas: ["Bloco", "Número", "Andar", "Situação", "Observações"],
    linha: (r) => [r.block, r.number, r.floor ?? "", t(TXT.apartamento, r.status), r.notes ?? ""],
    ordem: [{ block: "asc" }, { number: "asc" }],
  },
  {
    id: "contatos",
    nome: "Contatos dos apartamentos",
    modelo: "apartmentContact",
    colunas: ["Apartamento", "Nome", "E-mail", "Celular", "Vínculo", "Recebe avisos", "WhatsApp", "Pode retirar encomendas"],
    linha: (r, ctx) => [apto(ctx.aptos.get(r.apartmentId)), r.name, r.email, r.phone, r.relationship, sim(r.receiveNotices), sim(r.whatsappOptIn), sim(r.canPickup)],
  },
  {
    id: "moradores",
    nome: "Moradores",
    modelo: "resident",
    incluir: { user: { select: { name: true, username: true, email: true, phone: true, status: true } }, apartment: { select: { block: true, number: true } } },
    colunas: ["Nome", "Usuário", "E-mail", "Telefone", "Apartamento", "Tipo", "Nascimento", "Idade", "Responsável", "Segundo responsável", "Acesso"],
    linha: (r) => [r.user?.name ?? "", r.user?.username ?? "", r.user?.email ?? "", r.user?.phone ?? "", apto(r.apartment), t(TXT.morador, r.residentType), data(r.birthDate), idade(r.birthDate), sim(r.isPrimary), sim(r.isSecondary), t(TXT.usuario, r.user?.status)],
  },
  {
    id: "porteiros",
    nome: "Porteiros",
    modelo: "doorman",
    incluir: { user: { select: { name: true, username: true, email: true, phone: true, status: true } } },
    colunas: ["Nome", "Usuário", "E-mail", "Telefone", "Código", "Turno", "Acesso"],
    linha: (r) => [r.user?.name ?? "", r.user?.username ?? "", r.user?.email ?? "", r.user?.phone ?? "", r.code, r.customShift || t(TXT.turno, r.shift), t(TXT.usuario, r.user?.status)],
  },
  {
    id: "areasComuns",
    nome: "Áreas comuns",
    modelo: "commonArea",
    colunas: ["Nome", "Descrição", "Capacidade", "Abre às", "Fecha às", "Exige reserva", "Ativa"],
    linha: (r) => [r.name, r.description ?? "", r.capacity ?? "", r.openingTime ?? "", r.closingTime ?? "", sim(r.reservationRequired), sim(r.active)],
  },
  {
    id: "reservas",
    nome: "Reservas",
    modelo: "reservation",
    incluir: { commonArea: { select: { name: true } }, apartment: { select: { block: true, number: true } } },
    colunas: ["Área", "Apartamento", "Data", "Início", "Fim", "Convidados", "Situação", "Finalidade", "Observações"],
    linha: (r) => [r.commonArea?.name ?? "", apto(r.apartment), data(r.reservationDate), r.startTime, r.endTime, r.guestsCount ?? "", t(TXT.reserva, r.status), r.purpose ?? "", r.notes ?? ""],
  },
  {
    id: "avisos",
    nome: "Avisos e assembleias",
    modelo: "notice",
    colunas: ["Título", "Tipo", "Categoria", "Situação", "Publicado em", "Expira em", "Data do evento", "Horário", "Local", "Mensagem", "Anexos"],
    linha: (r) => [r.title, t(TXT.tipoAviso, r.type), r.category ?? "", t(TXT.aviso, r.status), dataHora(r.publishedAt), dataHora(r.expiresAt), data(r.eventDate), r.eventTime ?? "", r.eventLocation ?? "", r.message, Array.isArray(r.attachments) ? r.attachments.length : 0],
  },
  {
    id: "fornecedores",
    nome: "Fornecedores",
    modelo: "supplier",
    colunas: ["Razão social / nome", "Nome fantasia", "Tipo", "CNPJ", "Contato", "Telefone", "WhatsApp", "E-mail", "Serviço", "Situação"],
    // Documento só sai quando é de empresa (CNPJ); CPF de pessoa física não é exportado.
    linha: (r) => [r.legalName, r.tradeName ?? "", t(TXT.tipoFornecedor, r.entityType), r.entityType === "COMPANY" ? r.document ?? "" : "", r.contactName ?? "", r.phone ?? "", r.whatsapp ?? "", r.email ?? "", r.serviceType ?? "", t(TXT.fornecedor, r.status)],
  },
  {
    id: "contratos",
    nome: "Contratos",
    modelo: "contract",
    incluir: { supplier: { select: { legalName: true, tradeName: true } } },
    colunas: ["Fornecedor", "Tipo", "Serviço", "Referência", "Descrição", "Valor (R$)", "Início", "Vencimento", "Renovação automática", "Situação", "Documento anexado"],
    linha: (r) => [r.supplier?.tradeName || r.supplier?.legalName || "", t(TXT.tipoContrato, r.contractKind), r.serviceType, r.reference ?? "", r.description, reais(r.valueInCents), data(r.startDate), data(r.endDate), sim(r.autoRenew), t(TXT.contrato, r.status), sim(r.documentFilePath)],
  },
  {
    id: "encomendas",
    nome: "Encomendas",
    modelo: "package",
    incluir: { apartment: { select: { block: true, number: true } }, receivedBy: { select: { name: true } }, deliveredBy: { select: { name: true } } },
    colunas: ["Unidade", "Descrição", "Tipo", "Transportadora", "Rastreio", "Situação", "Recebida em", "Recebida por", "Retirada em", "Forma de retirada", "Retirado por", "Baixa feita por", "Motivo (sem código)"],
    linha: (r) => [
      apto(r.apartment), r.description ?? "", r.type ?? "", r.carrier ?? "", r.trackingCode ?? "",
      t(TXT.encomenda, r.status), dataHora(r.receivedAt), r.receivedBy?.name ?? "", dataHora(r.deliveredAt),
      t(TXT.formaRetirada, r.pickupMethod), r.withdrawnBy ?? "", r.deliveredBy?.name ?? "", r.pickupReason ?? "",
    ],
  },
  {
    id: "visitantes",
    nome: "Visitantes",
    modelo: "visitor",
    incluir: { apartment: { select: { block: true, number: true } } },
    // Documento (CPF/RG) do visitante não é exportado.
    colunas: ["Nome", "Unidade", "Telefone", "Tipo de visita", "Veículo", "Placa", "Situação", "Previsto para", "Entrada", "Saída", "Observações"],
    linha: (r) => [r.name, apto(r.apartment), r.phone ?? "", r.visitType ?? "", r.vehicle ?? "", r.plate ?? "", rotulo(r.status), dataHora(r.expectedAt), dataHora(r.enteredAt), dataHora(r.exitedAt), r.notes ?? ""],
  },
  {
    id: "ocorrencias",
    nome: "Ocorrências",
    modelo: "occurrence",
    incluir: { apartment: { select: { block: true, number: true } } },
    colunas: ["Título", "Unidade", "Origem", "Tipo", "Categoria", "Prioridade", "Situação", "Descrição", "Resolução", "Resolvida em"],
    linha: (r) => [r.title, r.apartment ? apto(r.apartment) : "", rotulo(r.origin), rotulo(r.type), r.category ?? "", rotulo(r.priority), rotulo(r.status), r.description ?? "", r.resolution ?? "", dataHora(r.resolvedAt)],
  },
  {
    id: "prestadores",
    nome: "Prestadores de serviço",
    modelo: "serviceProvider",
    colunas: ["Nome", "Empresa", "Telefone", "E-mail", "Serviço", "Situação", "Observações"],
    linha: (r) => [r.name, r.companyName ?? "", r.phone ?? "", r.email ?? "", r.serviceType ?? "", rotulo(r.status), r.notes ?? ""],
  },
  {
    id: "ativos",
    nome: "Ativos e patrimônio",
    modelo: "asset",
    colunas: ["Nome", "Categoria", "Plaqueta", "Fabricante", "Modelo", "Número de série", "Local", "Adquirido em", "Garantia até", "Situação", "Observações"],
    linha: (r) => [r.name, r.category ?? "", r.assetTag ?? "", r.manufacturer ?? "", r.model ?? "", r.serialNumber ?? "", r.location ?? "", data(r.acquiredAt), data(r.warrantyUntil), rotulo(r.status), r.notes ?? ""],
  },
  {
    id: "despesas",
    nome: "Despesas",
    modelo: "expense",
    incluir: { category: { select: { name: true } } },
    colunas: ["Data", "Descrição", "Categoria", "Fornecedor", "Forma de pagamento", "Valor (R$)", "Observações", "Comprovante"],
    linha: (r) => [data(r.expenseDate), r.description, r.category?.name ?? "", r.supplier ?? "", r.paymentMethod ?? "", reais(r.amountInCents), r.notes ?? "", sim(r.receiptFilePath)],
  },
];

function garantirSindicoMestre(user) {
  if (!user?.condominiumId || user.role !== "CONDOMINIUM_ADMIN") {
    throw new ApiError("Somente o síndico mestre pode exportar os dados do condomínio.", 403);
  }
}

export function lerPeriodo(id) {
  const periodo = PERIODOS_EXPORTACAO.find((p) => p.id === id);
  if (!periodo) throw new ApiError("Escolha um período válido: 24 horas, 3 dias, 1 semana, 1 mês, 3 meses, 6 meses ou todo o histórico.", 422);
  return periodo;
}

export function lerModulos(lista) {
  if (!Array.isArray(lista) || !lista.length) throw new ApiError("Escolha pelo menos um tipo de dado para exportar.", 422);
  const conhecidos = new Set(MODULOS_EXPORTACAO.map((m) => m.id));
  if (lista.some((m) => !conhecidos.has(m))) throw new ApiError("Tipo de dado inválido.", 422);
  return MODULOS_EXPORTACAO.filter((m) => lista.includes(m.id));
}

/** Criado, alterado ou excluído dentro do período. */
export function filtroPeriodo(condominiumId, desde, ate) {
  const janela = { gte: desde, lte: ate };
  return { condominiumId, OR: [{ createdAt: janela }, { updatedAt: janela }, { deletedAt: janela }] };
}

async function consultar(db, modulo, where, { contar = false, limite = MAX_LINHAS } = {}) {
  if (contar) return db[modulo.modelo].count({ where });
  return db[modulo.modelo].findMany({
    where,
    ...(modulo.incluir ? { include: modulo.incluir } : {}),
    orderBy: modulo.ordem ?? { createdAt: "desc" },
    take: limite + 1,
  });
}

class DataExportService {
  opcoes() {
    return {
      periodos: PERIODOS_EXPORTACAO.map(({ id, nome }) => ({ id, nome })),
      modulos: MODULOS_EXPORTACAO.map(({ id, nome }) => ({ id, nome })),
    };
  }

  async contagens(user, { periodo, modulos } = {}, db = prisma) {
    garantirSindicoMestre(user);
    const p = lerPeriodo(periodo);
    const escolhidos = lerModulos(modulos);
    const ate = new Date();
    const desde = new Date(ate.getTime() - p.ms);
    const where = filtroPeriodo(user.condominiumId, desde, ate);
    const totais = await Promise.all(escolhidos.map((m) => consultar(db, m, where, { contar: true })));
    return {
      periodo: { id: p.id, nome: p.nome },
      desde,
      total: totais.reduce((s, n) => s + n, 0),
      modulos: escolhidos.map((m, i) => ({ id: m.id, nome: m.nome, total: totais[i] })),
    };
  }

  async exportar(user, { periodo, modulos } = {}, requestContext = null, db = prisma) {
    garantirSindicoMestre(user);
    const p = lerPeriodo(periodo);
    const escolhidos = lerModulos(modulos);
    const ate = new Date();
    const desde = new Date(ate.getTime() - p.ms);
    const where = filtroPeriodo(user.condominiumId, desde, ate);

    const limite = p.id === "tudo" ? MAX_LINHAS_TUDO : MAX_LINHAS;
    const registros = await Promise.all(escolhidos.map((m) => consultar(db, m, where, { limite })));
    const cortado = registros.some((lista) => lista.length > limite);
    // Backup completo = todo o histórico, todos os tipos e nenhuma aba cortada.
    const completo = p.id === "tudo" && !cortado && MODULOS_EXPORTACAO.every((m) => escolhidos.includes(m));

    // Contatos não têm relação com o apartamento no banco: busca os nomes à parte.
    const ctx = { aptos: new Map() };
    const idContatos = escolhidos.findIndex((m) => m.id === "contatos");
    if (idContatos >= 0 && registros[idContatos].length) {
      const ids = [...new Set(registros[idContatos].map((c) => c.apartmentId))];
      const aptos = await db.apartment.findMany({ where: { condominiumId: user.condominiumId, id: { in: ids } }, select: { id: true, block: true, number: true } });
      for (const a of aptos) ctx.aptos.set(a.id, a);
    }

    const condominio = await db.condominium.findFirst({ where: { id: user.condominiumId }, select: { name: true } });

    const abas = escolhidos.map((m, i) => ({
      id: m.id,
      nome: m.nome,
      colunas: [...m.colunas, ...COLUNAS_DATAS],
      linhas: registros[i].slice(0, limite).map((r) => [...m.linha(r, ctx), ...datas(r, desde)]),
    }));

    const contagens = Object.fromEntries(abas.map((a) => [a.id, a.linhas.length]));
    const total = abas.reduce((s, a) => s + a.linhas.length, 0);

    await AuditLogService.createLog({
      condominiumId: user.condominiumId,
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      supportSessionId: requestContext?.supportSessionId ?? null,
      module: "DATA_EXPORT",
      action: "EXPORT",
      details: `Exportação (${p.nome.toLowerCase()}): ${total} registro(s) — ${abas.map((a) => `${a.nome}: ${a.linhas.length}`).join(", ")}.`,
      afterData: { periodo: p.id, desde, ate, contagens, completo },
    });

    return {
      condominio: condominio?.name ?? "",
      periodo: { id: p.id, nome: p.nome },
      desde: dataHora(desde),
      ate: dataHora(ate),
      geradoPor: user.name ?? "",
      total,
      cortado,
      completo,
      abas,
    };
  }
}

export default new DataExportService();
