import { validarPreferenciasNovas, normalizarPreferencias, EVENTOS_ALERTA } from "../utils/condominiumPreferences.js";
import AdminAlertService from "./AdminAlertService.js";
import prisma from "../config/prisma.js";
import TenantMessagingService from "./TenantMessagingService.js";
import CondominiumService from "./CondominiumService.js";
import UserService from "./UserService.js";
import AuditLogService from "./AuditLogService.js";
import { ApiError } from "../utils/ApiError.js";

class ConfigurationService {
  normalizeSettings(settings) {
    const value = settings && typeof settings === "object" && !Array.isArray(settings) ? settings : {};
    return {
      preferences: value.preferences || {},
      whatsapp: {},
      bi: value.bi || {},
      security: value.security || {},
      theme: value.theme || {},
      commercial: value.commercial || {},
    };
  }

  mapUser(user) {
    return {
      id: user.id,
      nome: user.name,
      usuario: user.username,
      email: user.email || "",
      telefone: user.phone || "",
      perfil: user.role === "CONDOMINIUM_ADMIN" ? "mestre" : "sub",
      role: user.role,
      status: user.status === "ACTIVE" ? "Ativo" : "Inativo",
      criadoEm: user.createdAt,
      ultimaAlteracao: user.updatedAt,
    };
  }

  async getAll(authenticatedUser) {
    const condominiumId = authenticatedUser?.condominiumId;
    if (!condominiumId) throw new ApiError("Condomínio não identificado.", 400);

    const [condominium, users] = await Promise.all([
      CondominiumService.findById(condominiumId),
      UserService.findAll(condominiumId),
    ]);

    const adminUsers = users
      .filter((user) => ["CONDOMINIUM_ADMIN", "MANAGER"].includes(user.role))
      .map((user) => this.mapUser(user));

    const settings = this.normalizeSettings(condominium.settings);
    const subscription = condominium.subscriptions?.find(s => !s.deletedAt) ?? null;

    return {
      condominium: {
        id: condominium.id,
        nomeCondominio: condominium.name || "",
        cnpj: condominium.document || "",
        endereco: [condominium.addressLine, condominium.addressNumber, condominium.addressExtra]
          .filter(Boolean)
          .join(", "),
        telefone: condominium.phone || "",
        sindico: condominium.contactName || "",
        email: condominium.email || "",
        logoUrl: condominium.logoUrl || "",
        corTema: settings.theme?.corPrincipal || "#8b5cf6",
        tema: {
          corPrincipal: settings.theme?.corPrincipal || "#8b5cf6",
          corSecundaria: settings.theme?.corSecundaria || "#5b21b6",
          aplicarTemaPersonalizado: Boolean(settings.theme?.aplicarTemaPersonalizado),
          logoUrl: condominium.logoUrl || settings.theme?.logoUrl || "",
          atualizadoEm: settings.theme?.atualizadoEm || "",
        },
        plano: subscription?.plan?.name || "Sem plano contratado",
        statusComercial: subscription?.status || condominium.status,
        quantidadeUnidades: settings.commercial?.quantidadeUnidades || "",
        responsavelTecnico: settings.commercial?.responsavelTecnico || "",
        observacoesComerciais: settings.commercial?.observacoesComerciais || "",
      },
      preferences: settings.preferences,
      whatsapp: await TenantMessagingService.get(condominiumId),
      bi: settings.bi,
      security: {
        jwtAtivo: true,
        refreshToken: true,
        loginPorPerfil: true,
        tempoSessao: settings.security?.tempoSessao || 60,
      },
      users: adminUsers,
      currentUser: this.mapUser(await UserService.findById(authenticatedUser.id, condominiumId)),
    };
  }

  async updateCondominium(authenticatedUser, payload) {
    if (authenticatedUser.role !== "CONDOMINIUM_ADMIN") {
      throw new ApiError("Apenas o administrador do condomínio pode alterar estes dados.", 403);
    }

    const condominiumId = authenticatedUser.condominiumId;
    const current = await CondominiumService.findById(condominiumId);
    const currentSettings = this.normalizeSettings(current.settings);
    const theme = payload.tema || {};
    for (const color of [payload.corTema, theme.corPrincipal, theme.corSecundaria]) if(color && !/^#[0-9a-f]{6}$/i.test(color)) throw new ApiError("Informe uma cor hexadecimal válida.",422);



    if (Object.hasOwn(payload, "plano") || Object.hasOwn(payload, "statusComercial")) throw new ApiError("Plano e status comercial são controlados pela Central Star.", 403);
    if (payload.settings || payload.whatsapp) throw new ApiError("Use a configuração específica de comunicação.",422);

    if(payload.cnpj!==undefined&&String(payload.cnpj||"")!==String(current.document||""))throw new ApiError("Solicite a alteração do CNPJ à Central.",422);
    const settings = {
      ...currentSettings,
      theme: {
        ...currentSettings.theme,
        ...theme,
        corPrincipal: payload.corTema || theme.corPrincipal || currentSettings.theme?.corPrincipal || "#8b5cf6",
        aplicarTemaPersonalizado: typeof theme.aplicarTemaPersonalizado === "boolean"
          ? theme.aplicarTemaPersonalizado
          : Boolean(currentSettings.theme?.aplicarTemaPersonalizado),
        logoUrl: payload.logoUrl || theme.logoUrl || current.logoUrl || "",
        atualizadoEm: new Date().toISOString(),
      },
      commercial: current.settings?.commercial || {},
    };

    const updated=await CondominiumService.update(condominiumId, {
      name: payload.nomeCondominio,
      document: payload.cnpj,
      email: payload.email,
      phone: payload.telefone,
      contactName: payload.sindico,
      addressLine: payload.endereco,
      logoUrl: payload.logoUrl,
      settings,
    }, authenticatedUser);
    const labels={name:"Nome",email:"E-mail",phone:"Telefone",contactName:"Síndico",addressLine:"Endereço"};
    const changed=Object.keys(labels).filter(k=>String(current[k]??"")!==String(updated[k]??""));
    if(changed.length)await prisma.supportTicket.create({data:{condominiumId,openedByUserId:authenticatedUser.id,category:"DADOS_CADASTRAIS",title:"Dados cadastrais atualizados",description:changed.map(k=>labels[k]).join(", ")}});
    return updated;
  }

  async updateSettingsGroup(authenticatedUser, group, payload) {
    if (!authenticatedUser?.condominiumId) throw new ApiError("Condomínio não identificado.", 400);
    const allowed = ["preferences", "whatsapp", "bi", "security"];
    if (!allowed.includes(group)) throw new ApiError("Grupo de configuração inválido.", 400);

    if (group === "security" && authenticatedUser.role !== "CONDOMINIUM_ADMIN") {
      throw new ApiError("Apenas o administrador do condomínio pode alterar segurança.", 403);
    }

    if (group === "whatsapp") return TenantMessagingService.save(authenticatedUser, payload);
    const current = await CondominiumService.findById(authenticatedUser.condominiumId);
    const settings = this.normalizeSettings(current.settings);

    let safePayload = group === "security"
      ? { tempoSessao: Number(payload?.tempoSessao) || 60 }
      : payload;

    // Antecedência de reservas e e-mails de alerta: validados aqui, porque
    // o backend usa esses valores para recusar pedidos e enviar e-mails.
    if (group === "preferences") {
      const { erros, saida } = validarPreferenciasNovas(payload || {});
      if (erros.length) throw new ApiError(erros[0], 422, erros.map((message) => ({ field: null, message })));
      const { antecedenciaReservaHoras: _a, emailsAlerta: _e, alertasEmail: _al, camposObrigatoriosMorador: _cm, ...resto } = payload || {};
      safePayload = { ...resto, ...saida };
    }

    const updatedSettings = {
      ...(current.settings || {}),
      ...settings,
      [group]: { ...(settings[group] || {}), ...(safePayload || {}) },
    };

    const updated = await CondominiumService.update(
      authenticatedUser.condominiumId,
      { settings: updatedSettings },
      authenticatedUser
    );

    return updated.settings?.[group] || {};
  }

  /** Campos obrigatórios do cadastro de morador (fixos + escolhidos nas Preferências). */
  async residentRules(authenticatedUser) {
    if (!authenticatedUser?.condominiumId) throw new ApiError("Condomínio não identificado.", 400);
    const current = await CondominiumService.findById(authenticatedUser.condominiumId);
    const { camposObrigatoriosMorador } = normalizarPreferencias(current.settings?.preferences);
    return { sempre: ["name", "phone", "email"], camposObrigatoriosMorador };
  }

  /** Regras de reserva visíveis para qualquer perfil do condomínio (morador incluso). */
  async bookingRules(authenticatedUser) {
    if (!authenticatedUser?.condominiumId) throw new ApiError("Condomínio não identificado.", 400);
    const current = await CondominiumService.findById(authenticatedUser.condominiumId);
    const { antecedenciaReservaHoras } = normalizarPreferencias(current.settings?.preferences);
    return { antecedenciaReservaHoras };
  }

  /** Envia um e-mail de teste para os endereços de alerta informados. */
  async testAlertEmails(authenticatedUser, emails) {
    if (!authenticatedUser?.condominiumId) throw new ApiError("Condomínio não identificado.", 400);
    const { erros, saida } = validarPreferenciasNovas({ emailsAlerta: emails });
    if (erros.length) throw new ApiError(erros[0], 422);
    if (!saida.emailsAlerta?.length) throw new ApiError("Informe pelo menos um e-mail.", 422);
    const resultado = await AdminAlertService.enviarAgora(
      authenticatedUser.condominiumId,
      "teste",
      {
        titulo: "Teste dos alertas por e-mail",
        linhas: [
          ["Enviado por", authenticatedUser.name],
          ["Situações disponíveis", Object.values(EVENTOS_ALERTA).join(", ")],
        ],
      },
      { ignorarPreferencia: true, destinos: saida.emailsAlerta }
    );
    if (!resultado.enviados && resultado.falhas.length) {
      throw new ApiError(`Não foi possível enviar: ${resultado.falhas[0].motivo}`, 502);
    }
    return resultado;
  }

  async createManager(authenticatedUser, payload) {
    this.requireMaster(authenticatedUser);
    const user = await UserService.createForCondominium(authenticatedUser.condominiumId, {
      name: payload.nome,
      username: payload.usuario,
      email: payload.email || null,
      phone: payload.telefone || null,
      password: payload.senha,
      role: "MANAGER",
      status: payload.status === "Inativo" ? "INACTIVE" : "ACTIVE",
      mustChangePassword: true,
    });
    await AuditLogService.logCreate({ condominiumId: authenticatedUser.condominiumId, user: authenticatedUser, module: "CONFIGURATION_USER", referenceId: user.id, afterData: user, details: "Usuário administrativo criado." });
    return this.mapUser(user);
  }

  async updateManager(authenticatedUser, id, payload) {
    this.requireMaster(authenticatedUser);
    const existing = await UserService.findById(id, authenticatedUser.condominiumId);
    if (existing.role === "CONDOMINIUM_ADMIN") throw new ApiError("O usuário mestre deve ser alterado na área de segurança.", 400);
    const updated = await UserService.update(id, authenticatedUser.condominiumId, {
      name: payload.nome,
      username: payload.usuario,
      email: payload.email,
      phone: payload.telefone,
      status: payload.status === "Inativo" ? "INACTIVE" : "ACTIVE",
    });
    if (payload.senha) await UserService.resetPassword(id, authenticatedUser.condominiumId, payload.senha);
    await AuditLogService.logUpdate({ condominiumId: authenticatedUser.condominiumId, user: authenticatedUser, module: "CONFIGURATION_USER", referenceId: id, beforeData: existing, afterData: updated, details: "Usuário administrativo atualizado." });
    return this.mapUser(updated);
  }

  async toggleManager(authenticatedUser, id) {
    this.requireMaster(authenticatedUser);
    const existing = await UserService.findById(id, authenticatedUser.condominiumId);
    if (existing.role === "CONDOMINIUM_ADMIN") throw new ApiError("O usuário mestre não pode ser inativado por esta tela.", 400);
    const updated = existing.status === "ACTIVE"
      ? await UserService.deactivate(id, authenticatedUser.condominiumId)
      : await UserService.activate(id, authenticatedUser.condominiumId);
    await AuditLogService.logStatusChange({ condominiumId: authenticatedUser.condominiumId, user: authenticatedUser, module: "CONFIGURATION_USER", referenceId: id, previousStatus: existing.status, newStatus: updated.status });
    return this.mapUser(updated);
  }

  async removeManager(authenticatedUser, id) {
    this.requireMaster(authenticatedUser);
    const existing = await UserService.findById(id, authenticatedUser.condominiumId);
    if (existing.role === "CONDOMINIUM_ADMIN") throw new ApiError("O usuário mestre não pode ser excluído.", 400);
    await UserService.remove(id, authenticatedUser.condominiumId);
    await AuditLogService.logDelete({ condominiumId: authenticatedUser.condominiumId, user: authenticatedUser, module: "CONFIGURATION_USER", referenceId: id, beforeData: existing, details: "Usuário administrativo removido." });
    return { message: "Usuário removido com sucesso." };
  }

  async updateMasterCredentials(authenticatedUser, payload) {
    this.requireMaster(authenticatedUser);
    const updated = await UserService.update(authenticatedUser.id, authenticatedUser.condominiumId, {
      username: payload.usuario,
    });
    if (payload.senha) await UserService.resetPassword(authenticatedUser.id, authenticatedUser.condominiumId, payload.senha);
    await AuditLogService.logUpdate({ condominiumId: authenticatedUser.condominiumId, user: authenticatedUser, module: "CONFIGURATION_SECURITY", referenceId: authenticatedUser.id, beforeData: null, afterData: { username: updated.username, passwordChanged: Boolean(payload.senha) }, details: "Credenciais do administrador do condomínio atualizadas." });
    return this.mapUser(updated);
  }

  requireMaster(user) {
    if (user?.role !== "CONDOMINIUM_ADMIN") {
      throw new ApiError("Apenas o administrador do condomínio pode executar esta ação.", 403);
    }
  }
}

export default new ConfigurationService();
