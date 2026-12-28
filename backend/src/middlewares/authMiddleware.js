import { comUnidadeAtiva } from "../utils/unidadeAtiva.js";
import { enforceIdle } from "../utils/sessionIdle.js";
import Jwt from "../utils/Jwt.js";
import { ApiError } from "../utils/ApiError.js";
import prisma from "../config/prisma.js";
import { enforcePasswordChange } from "./passwordChangeGuard.js";

/**
 * Extrai o token Bearer do cabeçalho Authorization.
 */
function extractBearerToken(authorizationHeader) {
  if (!authorizationHeader) {
    return null;
  }

  const [scheme, token] =
    String(authorizationHeader)
      .trim()
      .split(/\s+/);

  if (
    scheme?.toLowerCase() !== "bearer" ||
    !token
  ) {
    return null;
  }

  return token;
}

/**
 * Protege rotas que exigem autenticação.
 *
 * Após validar o access token, disponibiliza:
 *
 * req.user.id
 * req.user.condominiumId
 * req.user.role
 * req.auth.token
 * req.auth.payload
 */
export async function authMiddleware(
  req,
  res,
  next
) {
  try {
    const token =
      extractBearerToken(
        req.headers.authorization
      );

    if (!token) {
      throw new ApiError(
        "Token de acesso não informado.",
        401
      );
    }

    const payload =
      Jwt.verifyAccessToken(token);

    if (!payload?.sub) {
      throw new ApiError(
        "Token de acesso inválido.",
        401
      );
    }
    const [user,session]=await Promise.all([
      prisma.user.findFirst({where:{id:payload.sub,deletedAt:null},select:{id:true,name:true,condominiumId:true,role:true,status:true,securityVersion:true,mustChangePassword:true,idleTimeoutMinutes:true}}),
      payload.sid?prisma.authSession.findUnique({where:{id:payload.sid},select:{id:true,userId:true,revokedAt:true,expiresAt:true,lastInteractionAt:true,createdAt:true,activeResidentId:true}}):null,
    ]);
    if(!user||user.status!=="ACTIVE"||user.securityVersion!==payload.sv||!session||session.userId!==user.id||session.revokedAt) throw new ApiError("Sessão inválida ou revogada.",401,{code:"SESSION_REVOKED"});

    await enforceIdle(session,user,prisma);
    enforcePasswordChange(user, req);

    req.user = {
      id: payload.sub,
      name:user.name,

      condominiumId: user.condominiumId ?? null,

      role: user.role,
    };

    req.auth = {
      token,
      payload,
    };

    // 28/12/2026: morador com várias unidades — a sessão vale só para a unidade escolhida no login.
    if (user.role === "RESIDENT" && session.activeResidentId) {
      const vinculo = await prisma.resident.findFirst({ where: { id: session.activeResidentId, userId: user.id, deletedAt: null }, select: { id: true, apartmentId: true } });
      if (!vinculo) throw new ApiError("Esta unidade não está mais vinculada ao seu usuário. Entre novamente.", 401, { code: "SESSION_REVOKED" });
      req.user.residentId = vinculo.id;
      req.user.apartmentId = vinculo.apartmentId;
      return comUnidadeAtiva({ userId: user.id, residentId: vinculo.id }, () => next());
    }

    return next();
  } catch (error) {
    if (error instanceof ApiError) {
      return next(error);
    }

    if (error?.name === "TokenExpiredError") {
      return next(
        new ApiError(
          "Token de acesso expirado.",
          401
        )
      );
    }

    if (
      error?.name ===
      "JsonWebTokenError"
    ) {
      return next(
        new ApiError(
          "Token de acesso inválido.",
          401
        )
      );
    }

    if (
      error?.name ===
      "NotBeforeError"
    ) {
      return next(
        new ApiError(
          "Token de acesso ainda não está válido.",
          401
        )
      );
    }

    return next(error);
  }
}

/**
 * Restringe uma rota aos perfis informados.
 *
 * Exemplo:
 *
 * router.get(
 *   "/administrativo",
 *   authMiddleware,
 *   authorizeRoles(
 *     "CONDOMINIUM_ADMIN",
 *     "MANAGER"
 *   ),
 *   controller
 * );
 */
export function authorizeRoles(
  ...allowedRoles
) {
  const normalizedRoles =
    allowedRoles
      .flat()
      .filter(Boolean);

  return (req, res, next) => {
    if (!req.user) {
      return next(
        new ApiError(
          "Usuário não autenticado.",
          401
        )
      );
    }

    if (
      !normalizedRoles.includes(
        req.user.role
      )
    ) {
      return next(
        new ApiError(
          "Você não possui permissão para acessar este recurso.",
          403
        )
      );
    }

    return next();
  };
}

/**
 * Garante que o token pertence ao condomínio
 * informado no contexto da requisição.
 *
 * O middleware lê, nesta ordem:
 *
 * req.condominiumId
 * req.params.condominiumId
 * req.body.condominiumId
 *
 * PLATFORM_ADMIN não fica limitado por condomínio.
 */
export function requireSameCondominium(
  req,
  res,
  next
) {
  if (!req.user) {
    return next(
      new ApiError(
        "Usuário não autenticado.",
        401
      )
    );
  }

  if (
    [
      "PLATFORM_OWNER",
      "PLATFORM_ADMIN",
      "PLATFORM_SUPPORT",
    ].includes(req.user.role)
  ) {
    return next();
  }

  const requestedCondominiumId =
    req.condominiumId ??
    req.params?.condominiumId ??
    req.body?.condominiumId ??
    null;

  if (!requestedCondominiumId) {
    return next();
  }

  if (
    !req.user.condominiumId ||
    req.user.condominiumId !==
      requestedCondominiumId
  ) {
    return next(
      new ApiError(
        "Você não possui acesso aos dados deste condomínio.",
        403
      )
    );
  }

  return next();
}

export default authMiddleware;
