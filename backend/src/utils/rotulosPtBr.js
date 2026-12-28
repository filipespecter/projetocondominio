// Traduções dos códigos internos (enums, módulos e ações da auditoria) para os
// textos que aparecem em relatórios, planilhas e históricos.
// Os testes em tests/relatorios-pt-br-*.test.js garantem que todo enum do
// banco e todo módulo/ação gravado na auditoria tenha tradução aqui.
// O frontend usa uma cópia idêntica em src/utils/rotulosPtBr.js (o teste
// backend/tests/telas-pt-br-*.test.js confere que as duas são iguais).

export const ROTULOS = {
  // Situações gerais
  ACTIVE: "Ativo", INACTIVE: "Inativo", BLOCKED: "Bloqueado", PENDING: "Pendente",
  SUSPENDED: "Suspenso", REJECTED: "Recusado", TRIAL: "Período de teste", OVERDUE: "Em atraso",
  CANCELED: "Cancelado", APPROVED: "Aprovado", DENIED: "Recusado", COMPLETED: "Concluído",
  PAID: "Pago", FAILED: "Falhou", REFUNDED: "Reembolsado", CHARGEBACK: "Contestação",
  ERROR: "Erro", SENT: "Enviada", RUNNING: "Em execução", SUCCESS: "Concluído com sucesso",
  VERIFIED: "Verificado", SCHEDULED: "Agendado", USED: "Utilizado", EXPIRED: "Expirado",
  EXPIRES_SOON: "Vence em breve", REPLACED: "Substituído", DEFECTIVE: "Com defeito",
  OPERATIONAL: "Em operação", OPEN: "Em aberto", WAITING_CUSTOMER: "Aguardando cliente",
  UNKNOWN: "Não informado", OCCUPIED: "Ocupado", VACANT: "Vago", MAINTENANCE: "Manutenção",
  DRAFT: "Rascunho", PUBLISHED: "Publicado", ARCHIVED: "Arquivado", AUTOMATIC: "Automático",
  BOOLEAN: "Sim/Não", LIMIT: "Limite", INFO: "Informação", WARNING: "Alerta", CRITICAL: "Crítica",

  // Encomendas
  EXPECTED: "Esperada", RECEIVED: "Aguardando retirada", DELIVERED: "Retirada concluída",
  QR: "QR Code", CODE: "Código de 6 dígitos", MANUAL: "Sem código",
  PRIMARY_RESIDENT: "Responsável", DEPENDENT_RESIDENT: "Morador da unidade", OTHER_PERSON: "Outra pessoa",

  // Visitantes e prestadores
  WAITING: "Aguardando", AUTHORIZED: "Autorizado", INSIDE: "Presente", EXITED: "Saiu",

  // Ocorrências
  NEW: "Nova", FORWARDED: "Encaminhada", IN_REVIEW: "Em análise", IN_PROGRESS: "Em atendimento",
  RESOLVED: "Resolvida", CLOSED: "Encerrada", COMPLAINT: "Reclamação", SUGGESTION: "Sugestão",
  REQUEST: "Solicitação", SYSTEM: "Sistema",

  // Prioridades
  LOW: "Baixa", MEDIUM: "Média", NORMAL: "Normal", HIGH: "Alta", URGENT: "Urgente",

  // Pessoas e perfis
  OWNER: "Proprietário", TENANT: "Inquilino", DEPENDENT: "Dependente", OTHER: "Outro",
  PRIMARY: "Principal", SECONDARY: "Secundário",
  PLATFORM_OWNER: "Dono da plataforma", PLATFORM_ADMIN: "Administrador da plataforma",
  PLATFORM_SUPPORT: "Suporte da plataforma", PLATFORM_USER: "Usuário da plataforma",
  CONDOMINIUM_ADMIN: "Síndico", MANAGER: "Gestor", DOORMAN: "Porteiro", RESIDENT: "Morador",

  // Turnos
  MORNING: "Manhã", AFTERNOON: "Tarde", NIGHT: "Noite", TWELVE_BY_THIRTY_SIX: "12x36",

  // Público de avisos e documentos
  INDIVIDUAL: "Individual", ALL: "Todos", RESIDENTS: "Moradores", DOORMEN: "Porteiros",
  MANAGERS: "Gestão", MANAGERS_ONLY: "Somente gestão",

  // Ciclos e pagamentos
  MONTHLY: "Mensal", QUARTERLY: "Trimestral", SEMIANNUAL: "Semestral", ANNUAL: "Anual",
  CARD: "Cartão", PIX: "Pix", BOLETO: "Boleto",

  // Categorias de documentos e de solicitações de suporte
  ACESSO: "Acesso", ENCOMENDAS: "Encomendas", RESERVAS: "Reservas", FINANCEIRO: "Financeiro",
  RELATORIOS: "Relatórios", GERAL: "Geral", DADOS_CADASTRAIS: "Dados cadastrais",
  ALTERACAO_CNPJ: "Alteração de CNPJ", REINICIAR_CADASTROS: "Reiniciar cadastros",
  PAGAMENTO_ANTECIPADO: "Pagamento antecipado", PRESTACAO_CONTAS: "Prestação de contas",
  REGIMENTO_INTERNO: "Regimento interno", EM_DIA: "Em dia", SEM_ASSINATURA: "Sem assinatura",
  UTILITY: "Utilidades",

  // Canais
  EMAIL: "E-mail", WHATSAPP: "WhatsApp",

  // Sessões
  NEW_LOGIN: "Novo login", ADMIN_END: "Encerrada pela gestão", EXPIRY_INFERRED: "Credencial expirada",
  PASSWORD_CHANGED: "Senha alterada", ADMIN_PASSWORD_RESET: "Senha redefinida pela gestão",
  PASSWORD_RESET: "Senha redefinida", SECURITY_VERSION_CHANGED: "Credenciais atualizadas",
  CLIENT_PROFILE_ACCESS_CHANGED: "Acesso do cliente alterado", REFRESH_REUSE_DETECTED: "Encerrada por segurança",
  IDLE_TIMEOUT: "Encerrada por inatividade", CLIENT_DELETED: "Cliente excluído pela Central", CONDOMINIUM_WIPED: "Dados do condomínio apagados", ABSOLUTE_EXPIRY: "Tempo máximo da sessão atingido",
  SESSION_POLICY_UPGRADE: "Encerrada por atualização de segurança", SESSION_REVOKED: "Sessão encerrada",
  PASSWORD_CHANGE_REQUIRED: "Troca de senha obrigatória",
  JOB_DISABLED: "Rotina desativada", ALREADY_RUNNING: "Rotina já em execução",

  // Ações da auditoria
  CREATE: "Cadastro", UPDATE: "Atualização", DELETE: "Exclusão", STATUS_CHANGE: "Mudança de situação",
  LOGIN: "Entrada no sistema", LOGOUT: "Saída do sistema", EXPORT: "Exportação",
  APPROVE: "Aprovação", REJECT: "Recusa", COMPLETE: "Conclusão", SEND: "Envio", REFUND: "Reembolso",
  SEND_REQUEST: "Envio de aviso", SEND_FAILED: "Falha no envio",
  PICKUP_NO_CODE: "Retirada sem código", ENTRY_NO_CODE: "Entrada sem código",
  ARCHIVE_VIEW: "Consulta ao arquivo", RESET_PASSWORD: "Redefinição de senha",
  PASSWORD_CHANGE: "Troca de senha", PASSWORD_RESET_REQUEST: "Pedido de redefinição de senha",
  PASSWORD_RESET_CONFIRMED: "Redefinição de senha confirmada",
  PASSWORD_RESET_SEND_FAILED: "Falha ao enviar a redefinição de senha",
  GATEWAY_PROCESS: "Processamento de pagamento", CONTRACT_EXPIRATION_ALERT: "Alerta de vencimento de contrato",
  SUPPORT_START: "Início de suporte", SUPPORT_END: "Fim de suporte",

  // Módulos da auditoria
  PACKAGE: "Encomendas", PACKAGE_BATCH: "Encomendas em lote", PACKAGE_PICKUP: "Encomenda retirada", VISITOR: "Visitantes", VISITOR_INVITATION: "Convites de visitantes",
  PROVIDER_ACCESS: "Acesso de prestadores", SERVICE_PROVIDER: "Prestadores", PRIVATE_SERVICE: "Serviços nos apartamentos",
  RESERVATION: "Reservas", COMMON_AREA: "Áreas comuns", OCCURRENCE: "Ocorrências",
  SHIFT_HANDOVER: "Passagem de serviço", SHIFT_LOG: "Histórico do plantão",
  NOTICE: "Avisos", ASSEMBLY: "Assembleias", ASSEMBLY_RECORD: "Assembleias", DOCUMENT: "Documentos",
  ASSET: "Ativos", ASSET_MAINTENANCE: "Manutenção de ativos", CONTRACT: "Contratos", SUPPLIER: "Fornecedores",
  EXPENSE: "Despesas", EXPENSE_CATEGORY: "Categorias de despesa", CHARGE: "Cobranças",
  PAYMENT: "Pagamentos", PAYMENT_METHOD: "Formas de pagamento", PAYMENT_TRANSACTION: "Transações",
  PLAN: "Planos", SUBSCRIPTION: "Assinatura", SUBSCRIPTION_PLAN: "Plano da assinatura",
  APARTMENT: "Apartamentos", APARTMENT_CONTACTS: "Contatos autorizados", AUTH: "Acesso ao sistema",
  AUDIT: "Auditoria", COMMUNICATION: "Comunicação", CONDOMINIUM: "Condomínio",
  CONDOMINIUM_APPROVAL: "Aprovação do condomínio", CONDOMINIUM_BACKUP: "Backup do condomínio",
  CONDOMINIUM_ONBOARDING: "Implantação do condomínio", CONDOMINIUM_STRUCTURE: "Estrutura do condomínio",
  CONFIGURATION: "Configurações", CONFIGURATION_SECURITY: "Segurança", CONFIGURATION_USER: "Usuários",
  DASHBOARD_FEED: "Painel", DATA_EXPORT: "Exportação de dados", DATA_RECOVERY: "Recuperação de dados",
  FINANCIAL_RECOVERY: "Recuperação financeira", HOMOLOGATION: "Homologação",
  MESSAGING_CONFIGURATION: "Configuração de mensagens", MONTHLY_CLOSURE: "Fechamento mensal",
  MONTHLY_DOCUMENT: "Documento do fechamento", MONTHLY_REVIEW: "Revisão mensal",
  OPERATIONAL_RECORD: "Registro operacional", PLATFORM_CLIENT_ACCESS: "Acesso do cliente", PLATFORM_CLIENT: "Clientes da Central", CONDOMINIUM_WIPE: "Apagar todos os dados",
  PLATFORM_CLIENT_PROFILE: "Perfil do cliente", REPORT_DOCUMENT: "Relatórios",
  REPORT_EXPORT: "Exportação de relatório", REPORT_PRESET: "Modelos de relatório", SUPPORT: "Suporte",
  WHATSAPP_CONNECTION: "Conexão do WhatsApp", WHATSAPP_PROVISIONING: "Preparação do WhatsApp",
};

/** Texto em português para um código; devolve o próprio valor se não for código. */
export function rotulo(valor) {
  if (valor == null) return valor;
  return ROTULOS[valor] ?? valor;
}

const CANAIS = { EMAIL: "e-mail", WHATSAPP: "WhatsApp" };
const METODOS = { QR: "QR Code", CODE: "código de 6 dígitos", MANUAL: "sem código" };

/**
 * Corrige trechos em inglês gravados em descrições antigas da auditoria
 * (ex.: "Retirada confirmada via CODE", "canais: EMAIL, WHATSAPP",
 * "EMAIL enviado com sucesso").
 */
export function traduzirDetalhesAuditoria(texto) {
  if (typeof texto !== "string" || !texto) return texto;
  return texto
    .replace(/^(EMAIL|WHATSAPP)( enviado com sucesso\.|: destinatário ausente)/, (_, c, resto) => `${c === "EMAIL" ? "E-mail" : "WhatsApp"}${resto}`)
    .replace(/\bvia (QR|CODE|MANUAL)\b/g, (_, m) => `via ${METODOS[m]}`)
    .replace(/canais: ([A-Z, ]+)\./g, (_, lista) => `canais: ${lista.split(/,\s*/).map((c) => CANAIS[c.trim()] || c.trim()).join(", ")}.`);
}
