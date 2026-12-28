import { unitAddress } from "../utils/unitAddress.js";
import { iniciarSeNecessario as iniciarPlantaoSeNecessario } from "./DoormanDutyService.js";
import { requestRecovery, confirmRecovery } from "./PasswordRecoveryService.js";
import crypto from "node:crypto";
import { enforceLoginLock } from "../utils/loginLock.js";
import AuditLogService from "./AuditLogService.js";

import userRepository from "../repositories/UserRepository.js";

import Password from "../utils/Password.js";
import env from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";
import prisma from "../config/prisma.js";
import CommunicationProviderService from "./CommunicationProviderService.js";
import UserSessionService from "./UserSessionService.js";
import AuthSessionService from "./AuthSessionService.js";
import { validatePasswordPolicy } from "../utils/PasswordPolicy.js";
const DUMMY_PASSWORD_HASH = "$2b$12$KIXxRnJ7mS2n6rWvYj8C6u1VvY.FY0CZ9SmDWUpAZoLEa7H0F8d6G";

class AuthService {
  /**
   * Remove dados sensíveis antes de devolver
   * o usuário para o Controller ou frontend.
   */
  sanitizeUser(user) {
    if (!user) {
      return null;
    }

    const safeUser = {
      ...user,
    };

    delete safeUser.passwordHash;
    delete safeUser.failedLoginAttempts;
    delete safeUser.lockedUntil;
    delete safeUser.deletedAt;

    if(safeUser.condominium){
      const c=safeUser.condominium;
      safeUser.condominium={...c,settings:{...(c.settings||{}),whatsapp:{}}};
    }

    // Morador e porteiro não precisam de dados internos da plataforma
    // nem do contrato/aprovação do condomínio.
    if (["RESIDENT", "DOORMAN"].includes(safeUser.role)) {
      for (const key of Object.keys(safeUser)) {
        if (key.startsWith("platform")) {
          delete safeUser[key];
        }
      }

      if (safeUser.condominium) {
        const condominium = { ...safeUser.condominium };
        for (const key of [
          "platformNotes",
          "approvedByUserId",
          "rejectedByUserId",
          "rejectionReason",
          "subscription",
          "trialEndsAt",
        ]) {
          delete condominium[key];
        }
        safeUser.condominium = condominium;
      }
    }

    return safeUser;
  }

  /**
   * Normaliza o nome de acesso.
   */
  normalizeUsername(username) {
    return String(username ?? "")
      .trim()
      .toLowerCase();
  }

  /**
   * Confere os dados mínimos do login.
   */
  validateLoginData({
    portalType,
    username,
    password,
  }) {
    if (!username) {
      throw new ApiError(
        "O nome de acesso é obrigatório.",
        400
      );
    }

    if (!password) {
      throw new ApiError(
        "A senha é obrigatória.",
        400
      );
    }

    return {
      residentId: arguments[0]?.residentId ?? null,
      portalType: String(portalType ?? "").trim().toLowerCase() || null,

      username:
        this.normalizeUsername(username),

      password:
        String(password),
    };
  }

  /**
   * Confere se o condomínio permite autenticação.
   */
  validateCondominiumAccess(condominium) {
    if (!condominium) {
      throw new ApiError(
        "Usuário ou senha inválidos.",
        401
      );
    }

    if (
      ["SUSPENDED", "CANCELED"].includes(
        condominium.status
      )
    ) {
      throw new ApiError(
        "O acesso deste condomínio está suspenso.",
        403
      );
    }

    if (
      !["TRIAL", "ACTIVE"].includes(
        condominium.status
      )
    ) {
      throw new ApiError(
        "O condomínio não está disponível para acesso.",
        403
      );
    }
  }

  /**
   * Confere se o usuário pode autenticar.
   */
  validateUserAccess(user) {
    if (!user) {
      throw new ApiError(
        "Usuário ou senha inválidos.",
        401
      );
    }

    if (user.status === "BLOCKED") {
      throw new ApiError(
        "Este usuário está bloqueado.",
        403
      );
    }

    if (user.status === "INACTIVE") {
      throw new ApiError(
        "Este usuário está inativo.",
        403
      );
    }

    if (user.status === "PENDING") {
      throw new ApiError(
        "Este usuário ainda não está liberado para acesso.",
        403
      );
    }

    if (user.status !== "ACTIVE") {
      throw new ApiError(
        "Este usuário não pode acessar o sistema.",
        403
      );
    }

    if (
      user.lockedUntil &&
      new Date(user.lockedUntil) > new Date()
    ) {
      throw new ApiError(
        "Muitas tentativas inválidas. Tente novamente mais tarde.",
        429,
        {
          lockedUntil: user.lockedUntil,
        }
      );
    }
  }

  /**
   * Localiza o usuário conforme o contexto de acesso.
   *
   * Com condominiumCode:
   * usuário pertencente ao condomínio.
   *
   * Sem condominiumCode:
   * somente usuário interno da Central Star.
   */
  rolesForPortal(portalType) {
    const map = {
      platform: ["PLATFORM_OWNER", "PLATFORM_ADMIN", "PLATFORM_SUPPORT"],
      sindico: ["CONDOMINIUM_ADMIN", "MANAGER"],
      porteiro: ["DOORMAN"],
      morador: ["RESIDENT"],
    };

    return map[String(portalType ?? "").trim().toLowerCase()] ?? null;
  }

  async findUserForLogin({ portalType, username }) {
    const roles = this.rolesForPortal(portalType);

    if (!roles) {
      throw new ApiError("Perfil de acesso inválido.", 400);
    }

    const candidates = await userRepository.findLoginCandidates(username, roles);

    if (candidates.length === 0) {
      return null;
    }

    if (candidates.length > 1) {
      throw new ApiError(
        "Existe mais de uma conta com este identificador. Entre com o e-mail cadastrado ou solicite à Central Star a atualização do usuário.",
        409
      );
    }

    return candidates[0];
  }

  /**
   * Registra uma tentativa inválida e, quando
   * necessário, aplica o bloqueio temporário.
   */
  async registerInvalidPassword(user) {
    const updatedUser =
      await userRepository.registerFailedLogin(
        user.id
      );

    if (
      updatedUser.failedLoginAttempts >=
      env.LOGIN_MAX_ATTEMPTS
    ) {
      const lockedUntil = new Date(
        Date.now() +
          env.LOGIN_LOCK_MINUTES *
            60 *
            1000
      );

      await userRepository.lockUntil(
        user.id,
        lockedUntil
      );

      throw new ApiError(
        "Muitas tentativas inválidas. Acesso bloqueado por 5 minutos. Aguarde para tentar novamente.",
        429,
        {
          lockedUntil,
        }
      );
    }

    throw new ApiError(
      "Usuário ou senha inválidos.",
      401
    );
  }

  /**
   * Gera o par de tokens da autenticação.
   */
  generateTokens(user, requestContext = null) {
    return AuthSessionService.create(user, requestContext ?? {});
  }

  /**
   * Realiza o login.
   */
  async login(
    credentials,
    requestContext = null
  ) {
    const {
      portalType,
      username,
      password,
      residentId,
    } = this.validateLoginData(
      credentials
    );

    const user =
      await this.findUserForLogin({
        portalType,
        username,
      });

    await enforceLoginLock(user, prisma);

    const passwordMatches =
      await Password.compare(
        password,
        user?.passwordHash ?? DUMMY_PASSWORD_HASH
      );

    if (!user || !passwordMatches) {
      if (!user) throw new ApiError("Usuário ou senha inválidos.", 401);
      await this.registerInvalidPassword(
        user
      );
    }

    if (user.loginEnabled === false) throw new ApiError("Usuário ou senha inválidos.",401);
    this.validateUserAccess(user);
    if (user.condominiumId) this.validateCondominiumAccess(user.condominium);

    // 28/12/2026: morador com várias unidades escolhe a unidade antes de a sessão ser criada.
    let activeResidentId = null;
    if (user.role === "RESIDENT") {
      const vinculos = await prisma.resident.findMany({
        where: { userId: user.id, condominiumId: user.condominiumId, deletedAt: null, apartment: { deletedAt: null } },
        include: { apartment: { select: { id: true, block: true, number: true } } },
        orderBy: { createdAt: "asc" },
      });
      if (vinculos.length > 1 && !residentId) {
        return {
          unitSelectionRequired: true,
          units: vinculos.map((v) => ({ residentId: v.id, apartmentId: v.apartmentId, label: unitAddress(v.apartment) })),
        };
      }
      if (residentId && !vinculos.some((v) => v.id === residentId)) throw new ApiError("Usuário ou senha inválidos.", 401);
      activeResidentId = residentId ?? vinculos[0]?.id ?? null;
    }

    await userRepository
      .registerSuccessfulLogin(user.id);

    const authenticatedUser =
      await userRepository.findById(
        user.id,
        user.condominiumId ?? null
      );

    const tokens =
      await this.generateTokens(
        authenticatedUser,
        { ...(requestContext ?? {}), activeResidentId }
      );
    if (activeResidentId) {
      authenticatedUser.resident = authenticatedUser.residents?.find((r) => r.id === activeResidentId) ?? authenticatedUser.resident;
    }

    await AuditLogService.logLogin({
      user: authenticatedUser,

      ipAddress:
        requestContext?.ipAddress ??
        null,

      userAgent:
        requestContext?.userAgent ??
        null,
    });

    // Sessão operacional persistente para supervisão de equipe. A coleta é
    // tolerante à ausência da migration para não bloquear o login.
    await UserSessionService.start(authenticatedUser, {...requestContext,authSessionId:tokens.sessionId});

    // Porteiro: o login abre o plantão de 12h (se ainda não houver um aberto). 23/12/2026.
    if (authenticatedUser?.role === "DOORMAN") {
      await iniciarPlantaoSeNecessario(authenticatedUser).catch(() => null);
    }

    return {
      ...tokens,
      user:
        this.sanitizeUser(
          authenticatedUser
        ),
    };
  }

  /**
   * Renova os tokens utilizando um refresh token.
   *
   * A persistência e revogação individual de sessões
   * serão adicionadas quando o model de sessão for
   * implementado. Nesta etapa, o refresh é validado
   * pela assinatura e pelo estado atual do usuário.
   */
  async refresh(refreshToken, requestContext = null) {
    if (!refreshToken) {
      throw new ApiError(
        "O refresh token é obrigatório.",
        400
      );
    }

    const rotated = await AuthSessionService.rotate(refreshToken, requestContext ?? {});
    const user = rotated.user;

    this.validateUserAccess(user);

    if (user.condominiumId) {
      this.validateCondominiumAccess(
        user.condominium
      );
    }

    return { accessToken: rotated.accessToken, refreshToken: rotated.refreshToken };
  }

  /**
   * Retorna os dados atuais do usuário autenticado.
   */
  async getCurrentUser(userId) {
    if (!userId) {
      throw new ApiError(
        "Usuário não identificado.",
        401
      );
    }

    const user =
      await userRepository.findById(
        userId
      );

    this.validateUserAccess(user);

    if (user.condominiumId) {
      this.validateCondominiumAccess(
        user.condominium
      );
    }

    if(user.condominiumId && user.condominium){
      const subscription=await prisma.subscription.findFirst({where:{condominiumId:user.condominiumId,status:{in:["TRIAL","ACTIVE","OVERDUE"]}},orderBy:{createdAt:"desc"},select:{status:true,plan:{select:{name:true,code:true}}}});
      user.condominium={...user.condominium,subscription,plan:subscription?.plan??null};
    }
    return this.sanitizeUser(user);
  }

  /**
   * Registra o logout do usuário.
   *
   * Nesta etapa, o access token continua válido até
   * expirar. A revogação imediata será implementada
   * junto ao controle persistente de sessões.
   */
  async logout(
    userId,
    requestContext = null,
    sessionId = null
  ) {
    const user =
      await userRepository.findById(
        userId
      );

    if (!user) {
      throw new ApiError(
        "Usuário não encontrado.",
        404
      );
    }

    await userRepository.registerLogout(
      user.id
    );

    await UserSessionService.endLatest(user.id, "LOGOUT", sessionId);
    await AuthSessionService.revokeSession(sessionId, "LOGOUT");

    await AuditLogService.logLogout({
      user,

      ipAddress:
        requestContext?.ipAddress ??
        null,

      userAgent:
        requestContext?.userAgent ??
        null,
    });

    return {
      message:
        "Logout realizado com sucesso.",
    };
  }

  /**
   * Permite que o próprio usuário altere a senha.
   */
  async changePassword(
    userId,
    data,
    requestContext = null
  ) {
    const {
      currentPassword,
      newPassword,
      newPasswordConfirmation,
    } = data ?? {};

    if (
      !currentPassword ||
      !newPassword ||
      !newPasswordConfirmation
    ) {
      throw new ApiError(
        "Senha atual, nova senha e confirmação são obrigatórias.",
        400
      );
    }

    validatePasswordPolicy(newPassword, "nova senha");

    if (
      newPassword !==
      newPasswordConfirmation
    ) {
      throw new ApiError(
        "A confirmação da nova senha não corresponde.",
        400
      );
    }

    const user =
      await userRepository.findById(
        userId
      );

    if (!user) {
      throw new ApiError(
        "Usuário não encontrado.",
        404
      );
    }

    const currentPasswordMatches =
      await Password.compare(
        currentPassword,
        user.passwordHash
      );

    if (!currentPasswordMatches) {
      throw new ApiError(
        "Senha atual incorreta. Tente novamente.",
        400
      );
    }

    const samePassword =
      await Password.compare(
        newPassword,
        user.passwordHash
      );

    if (samePassword) {
      throw new ApiError(
        "A nova senha deve ser diferente da senha atual.",
        400
      );
    }

    const passwordHash =
      await Password.hash(
        newPassword
      );

    await userRepository.updatePassword(
      user.id,
      passwordHash,
      false
    );
    await AuthSessionService.revokeAllForUser(user.id, "PASSWORD_CHANGED");

    await AuditLogService.createLog({
      condominiumId:
        user.condominiumId ?? null,

      userId:
        user.id,

      userName:
        user.name,

      userRole:
        user.role,

      action:
        "PASSWORD_CHANGE",

      module:
        "AUTH",

      details:
        "Senha alterada pelo próprio usuário.",

      referenceId:
        user.id,

      ipAddress:
        requestContext?.ipAddress ??
        null,

      userAgent:
        requestContext?.userAgent ??
        null,
    });

    return {
      message:
        "Senha alterada com sucesso.",
    };
  }

  /**
   * Redefine a senha por ação administrativa.
   *
   * Este método já é utilizado pelo UserService.
   */
  async resetPasswordByAdministrator(
    userId,
    newPassword,
    mustChangePassword = true
  ) {
    if (!userId) {
      throw new ApiError(
        "Usuário não identificado.",
        400
      );
    }

    validatePasswordPolicy(newPassword, "nova senha");

    const user =
      await userRepository.findById(
        userId
      );

    if (!user) {
      throw new ApiError(
        "Usuário não encontrado.",
        404
      );
    }

    const passwordHash =
      await Password.hash(
        newPassword
      );

    const updatedUser =
      await userRepository.updatePassword(
        user.id,
        passwordHash,
        mustChangePassword
      );
    await AuthSessionService.revokeAllForUser(user.id, "ADMIN_PASSWORD_RESET");

    return this.sanitizeUser(
      updatedUser
    );
  }

  normalizeEmail(email) { return String(email ?? "").trim().toLowerCase(); }
  hashResetCode(code) { return crypto.createHash("sha256").update(String(code)).digest("hex"); }

  async findUserForPasswordReset({ portalType, email }) {
    const normalizedEmail = this.normalizeEmail(email);
    const roles = this.rolesForPortal(portalType);

    if (!roles || !normalizedEmail) {
      return null;
    }

    const candidates = await userRepository.findPasswordResetCandidates(normalizedEmail, roles);

    if (candidates.length !== 1) {
      return null;
    }

    return candidates[0];
  }

  async requestPasswordReset(data, requestContext = null) {
    return requestRecovery(data, requestContext, {
      db:prisma, findUser:input => this.findUserForPasswordReset(input),
      validateAccess:user => this.validateUserAccess(user),
      send:input => CommunicationProviderService.send(input),
    });
  }

  async confirmPasswordReset(data, requestContext = null) {
    return confirmRecovery(data, requestContext, {
      db:prisma, findUser:input => this.findUserForPasswordReset(input),
      validateAccess:user => this.validateUserAccess(user), hashPassword:value => Password.hash(value),
    });
  }

}

export default new AuthService();
