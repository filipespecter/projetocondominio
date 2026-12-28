import { unitAddress } from "../utils/unitAddress.js";
import crypto from "node:crypto";
import prisma from "../config/prisma.js";
import BaseService from "./BaseService.js";
import UserPurgeService from "./UserPurgeService.js";
import UserService from "./UserService.js";
import AuditLogService from "./AuditLogService.js";

import residentRepository from "../repositories/ResidentRepository.js";
import apartmentRepository from "../repositories/ApartmentRepository.js";

import { ApiError } from "../utils/ApiError.js";
import { camposFaltandoMorador } from "../utils/condominiumPreferences.js";

/** Máximo de moradores ativos por apartamento. */
export const MAX_RESIDENTS_PER_APARTMENT = 12;

class ResidentService extends BaseService {
  constructor() {
    super(residentRepository);
  }

  /**
   * Tipos de moradores permitidos pelo schema.
   */
  async validateResponsibility(data,condominiumId,apartmentId,id){
    if(data.isPrimary&&data.isSecondary)throw new ApiError("Escolha apenas uma ordem de responsabilidade.",422);
    if(!data.isSecondary)return;
    if(await prisma.resident.findFirst({where:{condominiumId,apartmentId,isSecondary:true,deletedAt:null,...(id?{id:{not:id}}:{})},select:{id:true}}))throw new ApiError("A unidade já possui segundo responsável.",409);
  }
  validateResidentType(residentType) {
    const allowedTypes = [
      "OWNER",
      "TENANT",
      "DEPENDENT",
      "OTHER",
    ];

    if (!allowedTypes.includes(residentType)) {
      throw new ApiError(
        "Tipo de morador inválido.",
        400
      );
    }
  }

  /**
   * Confere se o apartamento existe e pertence
   * ao mesmo condomínio.
   */
  async validateApartment(
    apartmentId,
    condominiumId
  ) {
    if (!apartmentId) {
      throw new ApiError(
        "O apartamento é obrigatório.",
        400
      );
    }

    const apartment =
      await apartmentRepository.findById(
        apartmentId,
        condominiumId
      );

    if (!apartment) {
      throw new ApiError(
        "Apartamento não encontrado.",
        404
      );
    }

    if (apartment.status === "INACTIVE") {
      throw new ApiError(
        "Não é possível vincular um morador a um apartamento inativo.",
        400
      );
    }

    return apartment;
  }

  /**
   * Busca um morador pelo ID.
   */
  async findById(id, condominiumId) {
    const resident =
      await residentRepository.findById(
        id,
        condominiumId
      );

    if (!resident) {
      throw new ApiError(
        "Morador não encontrado.",
        404
      );
    }

    return resident;
  }

  /**
   * Lista todos os moradores do condomínio.
   */
  async findAll(condominiumId) {
    if (!condominiumId) {
      throw new ApiError(
        "Condomínio não identificado.",
        400
      );
    }

    return residentRepository.findByCondominium(
      condominiumId
    );
  }

  /**
   * Lista os moradores de um apartamento.
   */
  async findByApartment(
    apartmentId,
    condominiumId
  ) {
    await this.validateApartment(
      apartmentId,
      condominiumId
    );

    return residentRepository.findByApartment(
      apartmentId,
      condominiumId
    );
  }

  /**
   * Busca o perfil de morador associado
   * ao usuário autenticado.
   */
  async findByUserId(
    userId,
    condominiumId
  ) {
    const resident =
      await residentRepository.findByUserId(
        userId,
        condominiumId
      );

    if (!resident) {
      throw new ApiError(
        "Perfil de morador não encontrado.",
        404
      );
    }

    return resident;
  }

  /**
   * Lista moradores por tipo.
   */
  async findByResidentType(
    condominiumId,
    residentType
  ) {
    this.validateResidentType(
      residentType
    );

    return residentRepository.findByResidentType(
      condominiumId,
      residentType
    );
  }

  /**
   * Remove a indicação de morador principal anterior.
   *
   * Um apartamento poderá ter somente um morador
   * marcado como principal.
   */
  async removePreviousPrimary(
    apartmentId,
    condominiumId,
    ignoredResidentId = null
  ) {
    const currentPrimary =
      await residentRepository
        .findPrimaryByApartment(
          apartmentId,
          condominiumId
        );

    if (
      currentPrimary &&
      currentPrimary.id !== ignoredResidentId
    ) {
      await residentRepository
        .removePrimaryStatus(
          currentPrimary.id,
          condominiumId
        );
    }
  }

  /**
   * Sincroniza o status do apartamento conforme
   * a quantidade de moradores ativos vinculados.
   *
   * Regras:
   * - com morador ativo: OCCUPIED;
   * - sem morador ativo: VACANT;
   * - MAINTENANCE e INACTIVE não são alterados
   *   automaticamente por este método.
   */
  async syncApartmentOccupancy(
    apartmentId,
    condominiumId
  ) {
    if (!apartmentId || !condominiumId) {
      return null;
    }

    const apartment =
      await apartmentRepository.findById(
        apartmentId,
        condominiumId
      );

    if (!apartment) {
      return null;
    }

    if (
      apartment.status === "MAINTENANCE" ||
      apartment.status === "INACTIVE"
    ) {
      return apartment;
    }

    const activeResidents =
      await residentRepository
        .countActiveByApartment(
          apartmentId,
          condominiumId
        );

    if (
      activeResidents > 0 &&
      apartment.status !== "OCCUPIED"
    ) {
      return apartmentRepository
        .markAsOccupied(
          apartmentId,
          condominiumId
        );
    }

    if (
      activeResidents === 0 &&
      apartment.status !== "VACANT"
    ) {
      return apartmentRepository
        .markAsVacant(
          apartmentId,
          condominiumId
        );
    }

    return apartment;
  }

  /**
   * Cria usuário e perfil de morador.
   *
   * Dados esperados:
   *
   * {
   *   apartmentId,
   *   name,
   *   username,
   *   email,
   *   phone,
   *   password,
   *   residentType,
   *   isPrimary,
   *   canReserve,
   *   canOpenOccurrence,
   *   canViewPackages
   * }
   */
  /**
   * Limite de moradores ativos por apartamento.
   */
  async validateApartmentCapacity(
    apartmentId,
    condominiumId,
    ignoreResidentId = null
  ) {
    const total = await prisma.resident.count({
      where: {
        condominiumId,
        apartmentId,
        deletedAt: null,
        ...(ignoreResidentId ? { NOT: { id: ignoreResidentId } } : {}),
      },
    });

    if (total >= MAX_RESIDENTS_PER_APARTMENT) {
      throw new ApiError(
        `Este apartamento já tem ${MAX_RESIDENTS_PER_APARTMENT} moradores, o limite por unidade. Exclua ou transfira um morador antes de cadastrar outro.`,
        409
      );
    }
  }

  /**
   * Nome, telefone e e-mail sempre obrigatórios (dependente dispensado de telefone/e-mail);
   * documento e data de nascimento conforme Configurações › Preferências.
   * Na edição, só barra quem apaga um campo obrigatório: cadastros antigos incompletos
   * continuam editáveis.
   */
  async validateRequiredFields(condominiumId, dados, before = null) {
    const condo = await prisma.condominium.findUnique({ where: { id: condominiumId }, select: { settings: true } });
    let faltando = camposFaltandoMorador(dados, condo?.settings?.preferences);
    if (before) {
      const antes = { name: before.user?.name, phone: before.user?.phone, email: before.user?.email, document: before.user?.document, birthDate: before.birthDate };
      faltando = faltando.filter((f) => !(String(antes[f.campo] ?? "").trim() === ""));
    }
    if (faltando.length) {
      const nomes = faltando.map((f) => f.rotulo);
      throw new ApiError(`Preencha os campos obrigatórios do morador: ${nomes.join(", ")}.`, 422, faltando.map((f) => ({ field: f.campo, message: `${f.rotulo} é obrigatório.` })));
    }
  }

  async create(
    condominiumId,
    data,
    authenticatedUser,
    requestContext = null
  ) {
    if (!condominiumId) {
      throw new ApiError(
        "Condomínio não identificado.",
        400
      );
    }

    await this.validateApartment(
      data.apartmentId,
      condominiumId
    );

    await this.validateApartmentCapacity(
      data.apartmentId,
      condominiumId
    );

    await this.validateRequiredFields(condominiumId, { ...data, residentType: data.residentType ?? "OWNER" });

    const residentType =
      data.residentType ?? "OWNER";

    this.validateResidentType(
      residentType
    );

    // Inquilinos podem ser cadastrados antes da complementação dos contatos.
    // As permissões de aviso/retirada continuam independentes do cadastro.


    await this.validateResponsibility(data,condominiumId,data.apartmentId);
    if (data.isPrimary) {
      await this.removePreviousPrimary(
        data.apartmentId,
        condominiumId
      );
    }

    let createdUser = null;

    try {
      /*
       * Primeiro criamos o usuário de acesso.
       *
       * Nome, telefone, e-mail, username e senha
       * pertencem ao model User.
       */
      createdUser =
        await UserService.createForCondominium(
          condominiumId,
          {
            name: data.name,
            username: data.username,
            email: data.email,
            phone: data.phone,
            document: data.document,
            password: data.createAccess === false ? crypto.randomBytes(32).toString("base64url") : data.password,
            role: "RESIDENT",
            status:
              data.status ?? "ACTIVE",
            loginEnabled: data.createAccess !== false,
            mustChangePassword:
              data.mustChangePassword ??
              true,
          }
        );

      /*
       * Depois criamos o perfil específico
       * do morador.
       */
      const resident =
        await residentRepository
          .createForCondominium(
            condominiumId,
            {
              apartmentId:
                data.apartmentId,

              userId:
                createdUser.id,

              whatsappOptIn: data.whatsappOptIn === true,
              birthDate: data.birthDate,
              residentType,
              isSecondary:data.isSecondary===true,

              isPrimary:
                data.isPrimary ??
                false,

              canReserve:
                data.canReserve ??
                true,

              canOpenOccurrence:
                data.canOpenOccurrence ??
                true,

              canViewPackages:
                data.canViewPackages ??
                true,

              canInviteVisitors:
                data.canInviteVisitors ??
                true,

              canRequestServices:
                data.canRequestServices ??
                true,
            }
          );

      await this.syncApartmentOccupancy(
        data.apartmentId,
        condominiumId
      );

      await AuditLogService.logCreate({
        condominiumId,
        user: authenticatedUser,
        module: "RESIDENT",
        referenceId: resident.id,
        afterData: resident,
        details:
          "Morador cadastrado e vinculado ao apartamento.",
        requestContext,
      });

      return resident;
    } catch (error) {
      /*
       * Enquanto a transação real do Prisma ainda
       * não estiver implementada, removemos logicamente
       * o usuário caso a criação do perfil falhe.
       *
       * Quando o PostgreSQL for conectado, esta operação
       * deverá ser envolvida em uma transação atômica.
       */
      if (createdUser?.id) {
        try {
          await UserService.remove(
            createdUser.id,
            condominiumId
          );
        } catch {
          /*
           * Não substituímos o erro original caso
           * a limpeza também falhe.
           */
        }
      }

      throw error;
    }
  }

  /**
   * Atualiza os dados do morador e do usuário.
   */
  async update(
    id,
    condominiumId,
    data,
    authenticatedUser,
    requestContext = null
  ) {
    const before =
      await this.findById(
        id,
        condominiumId
      );

    if (
      data.apartmentId !== undefined
    ) {
      await this.validateApartment(
        data.apartmentId,
        condominiumId
      );
    }

    if (
      data.residentType !== undefined
    ) {
      this.validateResidentType(
        data.residentType
      );
    }

    {
      const atual = {
        name: data.name !== undefined ? data.name : before.user?.name,
        phone: data.phone !== undefined ? data.phone : before.user?.phone,
        email: data.email !== undefined ? data.email : before.user?.email,
        document: data.document !== undefined ? data.document : before.user?.document,
        birthDate: data.birthDate !== undefined ? data.birthDate : before.birthDate,
        residentType: data.residentType ?? before.residentType,
      };
      await this.validateRequiredFields(condominiumId, atual, before);
    }

    const targetApartmentId =
      data.apartmentId ??
      before.apartmentId;

    if (targetApartmentId !== before.apartmentId) {
      await this.validateApartmentCapacity(
        targetApartmentId,
        condominiumId,
        id
      );
    }

    await this.validateResponsibility(data,condominiumId,targetApartmentId,id);
    if (data.isPrimary === true) {
      await this.removePreviousPrimary(
        targetApartmentId,
        condominiumId,
        id
      );
    }

    /*
     * Atualiza os dados que pertencem ao User.
     */
    const userData = {};

    if (data.name !== undefined) {
      userData.name = data.name;
    }

    if (data.username !== undefined) {
      userData.username =
        data.username;
    }

    if (data.email !== undefined) {
      userData.email = data.email;
    }

    if (data.phone !== undefined) {
      userData.phone = data.phone;
    }

    if (data.document !== undefined) {
      userData.document =
        data.document;
    }

    if (data.status !== undefined) {
      userData.status = data.status;
    }

    if (
      Object.keys(userData).length > 0
    ) {
      await UserService.update(
        before.userId,
        condominiumId,
        userData
      );
    }

    /*
     * Atualiza os campos específicos do Resident.
     */
    const residentData = {};
    if(data.whatsappOptIn !== undefined) residentData.whatsappOptIn=data.whatsappOptIn;
    if (data.birthDate !== undefined) residentData.birthDate = data.birthDate;

    if (
      data.apartmentId !== undefined
    ) {
      residentData.apartmentId =
        data.apartmentId;
    }

    if (
      data.residentType !== undefined
    ) {
      residentData.residentType =
        data.residentType;
    }

    if(data.isPrimary!==undefined||data.isSecondary===true)residentData.isPrimary=data.isSecondary===true?false:data.isPrimary;
    if(data.isSecondary!==undefined||data.isPrimary===true||targetApartmentId!==before.apartmentId)residentData.isSecondary=data.isPrimary!==true&&data.isSecondary===true;

    if (data.canReserve !== undefined) {
      residentData.canReserve =
        data.canReserve;
    }

    if (
      data.canOpenOccurrence !==
      undefined
    ) {
      residentData.canOpenOccurrence =
        data.canOpenOccurrence;
    }

    if (
      data.canViewPackages !== undefined
    ) {
      residentData.canViewPackages =
        data.canViewPackages;
    }

    if (
      data.canInviteVisitors !== undefined
    ) {
      residentData.canInviteVisitors =
        data.canInviteVisitors;
    }

    if (
      data.canRequestServices !== undefined
    ) {
      residentData.canRequestServices =
        data.canRequestServices;
    }

    if (
      Object.keys(residentData).length > 0
    ) {
      const residentUpdated =
        await residentRepository.updateById(
          id,
          condominiumId,
          residentData
        );

      if (!residentUpdated) {
        throw new ApiError(
          "Morador não encontrado ou não pôde ser atualizado.",
          404
        );
      }
    }

    if (
      data.apartmentId !== undefined ||
      data.status !== undefined
    ) {
      await this.syncApartmentOccupancy(
        before.apartmentId,
        condominiumId
      );

      if (
        targetApartmentId !==
        before.apartmentId
      ) {
        await this.syncApartmentOccupancy(
          targetApartmentId,
          condominiumId
        );
      }
    }

    const updated =
      await this.findById(
        id,
        condominiumId
      );

    await AuditLogService.logUpdate({
      condominiumId,
      user: authenticatedUser,
      module: "RESIDENT",
      referenceId: id,
      beforeData: before,
      afterData: updated,
      details:
        "Cadastro do morador atualizado.",
      requestContext,
    });

    return updated;
  }

  /**
   * Move o morador para outro apartamento.
   */
  async changeApartment(
    id,
    condominiumId,
    apartmentId,
    authenticatedUser,
    requestContext = null
  ) {
    const before =
      await this.findById(
        id,
        condominiumId
      );

    await this.validateApartment(
      apartmentId,
      condominiumId
    );

    if (before.apartmentId === apartmentId) {
      throw new ApiError(
        "O morador já pertence a este apartamento.",
        400
      );
    }

    // 28/12/2026: o mesmo usuário não pode ter dois vínculos ativos na mesma unidade.
    if (await prisma.resident.findFirst({ where: { userId: before.userId, apartmentId, deletedAt: null }, select: { id: true } })) {
      throw new ApiError("Este morador já está vinculado a esse apartamento.", 409);
    }

    await this.validateApartmentCapacity(
      apartmentId,
      condominiumId,
      id
    );

    if (before.isPrimary) {
      await this.removePreviousPrimary(
        apartmentId,
        condominiumId,
        id
      );
    }

    const updated =
      await residentRepository
        .changeApartment(
          id,
          condominiumId,
          apartmentId
        );

    if (!updated) {
      throw new ApiError(
        "Morador não encontrado ou não pôde ser transferido.",
        404
      );
    }

    await this.syncApartmentOccupancy(
      before.apartmentId,
      condominiumId
    );

    await this.syncApartmentOccupancy(
      apartmentId,
      condominiumId
    );

    await AuditLogService.logUpdate({
      condominiumId,
      user: authenticatedUser,
      module: "RESIDENT",
      referenceId: id,
      beforeData: before,
      afterData: updated,
      details:
        "Morador transferido para outro apartamento.",
      requestContext,
    });

    return updated;
  }

  /**
   * Define o morador como principal.
   */
  async markAsPrimary(
    id,
    condominiumId,
    authenticatedUser,
    requestContext = null
  ) {
    const before =
      await this.findById(
        id,
        condominiumId
      );

    await this.removePreviousPrimary(
      before.apartmentId,
      condominiumId,
      id
    );

    const updated =
      await residentRepository
        .markAsPrimary(
          id,
          condominiumId
        );

    await AuditLogService.logUpdate({
      condominiumId,
      user: authenticatedUser,
      module: "RESIDENT",
      referenceId: id,
      beforeData: before,
      afterData: updated,
      details:
        "Morador definido como responsável principal do apartamento.",
      requestContext,
    });

    return updated;
  }

  /**
   * Atualiza permissões específicas.
   */
  async updatePermissions(
    id,
    condominiumId,
    permissions,
    authenticatedUser,
    requestContext = null
  ) {
    const before =
      await this.findById(
        id,
        condominiumId
      );

    const updated =
      await residentRepository
        .updatePermissions(
          id,
          condominiumId,
          permissions
        );

    if (!updated) {
      throw new ApiError(
        "Morador não encontrado.",
        404
      );
    }

    await AuditLogService.logUpdate({
      condominiumId,
      user: authenticatedUser,
      module: "RESIDENT",
      referenceId: id,
      beforeData: before,
      afterData: updated,
      details:
        "Permissões do morador atualizadas.",
      requestContext,
    });

    return updated;
  }

  /**
   * Redefine a senha do morador.
   */
  async resetPassword(
    id,
    condominiumId,
    newPassword,
    authenticatedUser,
    requestContext = null
  ) {
    const resident =
      await this.findById(
        id,
        condominiumId
      );

    const result =
      await UserService.resetPassword(
        resident.userId,
        condominiumId,
        newPassword
      );

    await prisma.user.updateMany({where:{id:resident.userId,condominiumId,deletedAt:null},data:{loginEnabled:true}});

    await AuditLogService.createLog({
      condominiumId,
      userId:
        authenticatedUser?.id ?? null,
      userName:
        authenticatedUser?.name ?? null,
      userRole:
        authenticatedUser?.role ?? null,
      action: "RESET_PASSWORD",
      module: "RESIDENT",
      referenceId: id,
      details:
        "Senha do morador redefinida administrativamente.",
      ipAddress:
        requestContext?.ipAddress ?? null,
      userAgent:
        requestContext?.userAgent ?? null,
    });

    return result;
  }

  /**
   * Remove logicamente o perfil e desativa o usuário.
   */
  async remove(
    id,
    condominiumId,
    authenticatedUser,
    requestContext = null
  ) {
    const before =
      await this.findById(
        id,
        condominiumId
      );

    // 28/12/2026: morador com outras unidades — remove só o vínculo desta unidade.
    // O login, a senha e as outras unidades continuam.
    const outrasUnidades = await prisma.resident.count({ where: { userId: before.userId, condominiumId, deletedAt: null, id: { not: id } } });
    if (outrasUnidades > 0) {
      const desvinculado = await residentRepository.softDelete(id, condominiumId);
      if (!desvinculado) throw new ApiError("Não foi possível remover o vínculo.", 400);
      await this.syncApartmentOccupancy(before.apartmentId, condominiumId);
      await AuditLogService.logDelete({
        condominiumId, user: authenticatedUser, module: "RESIDENT", referenceId: id, beforeData: before,
        details: `Vínculo do morador com a unidade removido. Ele continua em ${outrasUnidades} outra(s) unidade(s); login mantido.`,
        requestContext,
      });
      return { message: "Vínculo com esta unidade removido. O morador continua nas outras unidades, com o mesmo login.", definitivo: false, desvinculado: true };
    }

    const deleted =
      await residentRepository.softDelete(
        id,
        condominiumId
      );

    if (!deleted) {
      throw new ApiError(
        "Não foi possível remover o morador.",
        400
      );
    }

    await UserService.deactivate(
      before.userId,
      condominiumId
    );

    // 22/12/2026: exclusão definitiva. Sem histórico, cadastro e usuário saem do banco; com
    // histórico, o cadastro fica arquivado e o usuário perde login/e-mail/senha. Nos dois casos
    // o nome de usuário e o e-mail ficam livres para um novo cadastro.
    const exclusao = await UserPurgeService.excluirCadastroEUsuario({
      tabela: "Resident",
      cadastroId: id,
      userId: before.userId,
    });

    await this.syncApartmentOccupancy(
      before.apartmentId,
      condominiumId
    );

    await AuditLogService.logDelete({
      condominiumId,
      user: authenticatedUser,
      module: "RESIDENT",
      referenceId: id,
      beforeData: before,
      details: exclusao.definitivo
        ? "Morador excluído definitivamente (sem histórico): cadastro e usuário apagados do banco."
        : `Morador excluído; cadastro arquivado só para o histórico (${exclusao.historico.map((h) => h.tabela).join(", ")}). Usuário de login, e-mail e senha removidos.`,
      requestContext,
    });

    return {
      message: exclusao.definitivo
        ? "Morador excluído definitivamente. O nome de usuário já pode ser usado de novo."
        : "Morador excluído. Ele tinha histórico no sistema, que foi mantido; o nome de usuário e o e-mail já podem ser usados de novo.",
      definitivo: exclusao.definitivo,
    };
  }

  /**
   * 28/12/2026: unidades vinculadas ao mesmo login do morador.
   */
  async unitsOf(id, condominiumId) {
    const base = await this.findById(id, condominiumId);
    const links = await prisma.resident.findMany({
      where: { userId: base.userId, condominiumId, deletedAt: null },
      include: { apartment: { select: { id: true, block: true, number: true } } },
      orderBy: { createdAt: "asc" },
    });
    return links.map((r) => ({ residentId: r.id, apartmentId: r.apartmentId, label: unitAddress(r.apartment) }));
  }

  /**
   * 28/12/2026: vincula moradores de uma unidade a outras unidades (o síndico escolhe um por um).
   * Cada pessoa continua com o mesmo login; nas outras unidades entra sem ser "principal",
   * com o mesmo tipo e as mesmas permissões (o síndico pode mudar depois).
   */
  async linkUnits(condominiumId, data, authenticatedUser, requestContext = null) {
    const residentIds = [...new Set(data?.residentIds ?? [])];
    const apartmentIds = [...new Set(data?.apartmentIds ?? [])];
    if (!residentIds.length || !apartmentIds.length) throw new ApiError("Escolha os moradores e as unidades.", 422);
    const origem = await prisma.resident.findMany({ where: { id: { in: residentIds }, condominiumId, deletedAt: null }, include: { user: { select: { id: true, name: true, status: true, deletedAt: true } } } });
    if (origem.length !== residentIds.length) throw new ApiError("Algum morador escolhido não está mais disponível.", 422);
    if (origem.some((r) => r.user?.deletedAt || r.user?.status !== "ACTIVE")) throw new ApiError("Só moradores com acesso ativo podem ser vinculados.", 422);
    const destinos = await prisma.apartment.findMany({ where: { id: { in: apartmentIds }, condominiumId, deletedAt: null } });
    if (destinos.length !== apartmentIds.length || destinos.some((a) => a.status === "INACTIVE")) throw new ApiError("Unidade indisponível neste condomínio.", 422);

    const criados = [], ignorados = [];
    await prisma.$transaction(async (tx) => {
      for (const ap of destinos) {
        let ocupacao = await tx.resident.count({ where: { condominiumId, apartmentId: ap.id, deletedAt: null } });
        for (const r of origem) {
          const label = unitAddress(ap);
          if (r.apartmentId === ap.id) { ignorados.push({ nome: r.user.name, unidade: label, motivo: "já é desta unidade" }); continue; }
          const existente = await tx.resident.findUnique({ where: { userId_apartmentId: { userId: r.userId, apartmentId: ap.id } } });
          if (existente && !existente.deletedAt) { ignorados.push({ nome: r.user.name, unidade: label, motivo: "já vinculado" }); continue; }
          if (ocupacao >= MAX_RESIDENTS_PER_APARTMENT) throw new ApiError(`${label} já tem ${MAX_RESIDENTS_PER_APARTMENT} moradores, o limite por unidade.`, 409);
          const dados = {
            residentType: r.residentType, birthDate: r.birthDate, isPrimary: false, isSecondary: false,
            canReserve: r.canReserve, canOpenOccurrence: r.canOpenOccurrence, whatsappOptIn: r.whatsappOptIn,
            canViewPackages: r.canViewPackages, canInviteVisitors: r.canInviteVisitors, canRequestServices: r.canRequestServices,
          };
          const vinculo = existente
            ? await tx.resident.update({ where: { id: existente.id }, data: { ...dados, deletedAt: null } })
            : await tx.resident.create({ data: { ...dados, condominiumId, apartmentId: ap.id, userId: r.userId } });
          ocupacao++;
          criados.push({ residentId: vinculo.id, nome: r.user.name, unidade: label });
        }
      }
    });
    for (const ap of destinos) await this.syncApartmentOccupancy(ap.id, condominiumId);
    if (criados.length) {
      await AuditLogService.logCreate({
        condominiumId, user: authenticatedUser, module: "RESIDENT", referenceId: criados[0].residentId, afterData: { vinculos: criados.length },
        details: `Moradores vinculados a outras unidades: ${criados.map((c) => `${c.nome} → ${c.unidade}`).join("; ")}.`, requestContext,
      });
    }
    return { criados, ignorados };
  }

  /**
   * Estatísticas para dashboard e BI.
   */
  async statistics(condominiumId) {
    return {
      total:
        await residentRepository
          .countByCondominium(
            condominiumId
          ),

      owners:
        await residentRepository
          .countByResidentType(
            condominiumId,
            "OWNER"
          ),

      tenants:
        await residentRepository
          .countByResidentType(
            condominiumId,
            "TENANT"
          ),

      dependents:
        await residentRepository
          .countByResidentType(
            condominiumId,
            "DEPENDENT"
          ),

      others:
        await residentRepository
          .countByResidentType(
            condominiumId,
            "OTHER"
          ),
    };
  }
  /**
   * Diretório operacional de moradores.
   * O condominiumId vem do token autenticado.
   */
  async operationalDirectory(
    condominiumId
  ) {
    if (!condominiumId) {
      throw new ApiError(
        "Condomínio não identificado.",
        400
      );
    }

    return residentRepository
      .findOperationalDirectory(
        condominiumId
      );
  }

}

export default new ResidentService();