import { Router } from "express";

import AuthController from "../controllers/AuthController.js";
import { lerPreferencias, salvarPreferencias } from "../services/UiPreferenceService.js";

import {
  validateLogin,
  validateRefresh,
  validateChangePassword,
  validateRequestPasswordReset,
  validateConfirmPasswordReset,
} from "../validators/authValidator.js";

import {
  authMiddleware,
} from "../middlewares/authMiddleware.js";
import { loginLimiter, resetLimiter, requireTrustedOrigin } from "../middlewares/securityMiddleware.js";

const authRoutes = Router();

/**
 * =====================================================
 * ROTAS PÚBLICAS
 * =====================================================
 */

/**
 * Realiza login e devolve accessToken,
 * refreshToken e dados seguros do usuário.
 *
 * POST /api/v1/auth/login
 */
authRoutes.post(
  "/login",
  loginLimiter,
  validateLogin,
  (req, res, next) =>
    AuthController.login(
      req,
      res,
      next
    )
);

/**
 * Renova o par de tokens.
 *
 * POST /api/v1/auth/refresh
 */
authRoutes.post(
  "/refresh",
  requireTrustedOrigin,
  validateRefresh,
  (req, res, next) =>
    AuthController.refresh(
      req,
      res,
      next
    )
);



authRoutes.post(
  "/password-reset/request",
  resetLimiter,
  validateRequestPasswordReset,
  (req, res, next) => AuthController.requestPasswordReset(req, res, next)
);

authRoutes.post(
  "/password-reset/confirm",
  resetLimiter,
  validateConfirmPasswordReset,
  (req, res, next) => AuthController.confirmPasswordReset(req, res, next)
);

/**
 * =====================================================
 * ROTAS PROTEGIDAS
 * =====================================================
 */

/**
 * Retorna o usuário autenticado atual.
 *
 * GET /api/v1/auth/me
 */
authRoutes.get(
  "/me",
  authMiddleware,
  (req, res, next) =>
    AuthController.me(
      req,
      res,
      next
    )
);

/**
 * Preferências de tela do usuário logado (ex.: ordem dos apartamentos).
 *
 * GET /api/v1/auth/preferences/:tela
 * PUT /api/v1/auth/preferences/:tela
 */
authRoutes.get("/preferences/:tela", authMiddleware, async (req, res, next) => {
  try {
    res.set("Cache-Control", "no-store");
    res.json({ success: true, data: await lerPreferencias(req.user.id, req.params.tela) });
  } catch (e) { next(e); }
});

authRoutes.put("/preferences/:tela", requireTrustedOrigin, authMiddleware, async (req, res, next) => {
  try {
    res.json({ success: true, data: await salvarPreferencias(req.user.id, req.params.tela, req.body ?? {}) });
  } catch (e) { next(e); }
});

/**
 * Registra o logout do usuário.
 *
 * POST /api/v1/auth/logout
 */
authRoutes.post(
  "/logout",
  requireTrustedOrigin,
  authMiddleware,
  (req, res, next) =>
    AuthController.logout(
      req,
      res,
      next
    )
);

/**
 * Altera a senha do próprio usuário.
 *
 * PATCH /api/v1/auth/change-password
 */
authRoutes.patch(
  "/change-password",
  authMiddleware,
  validateChangePassword,
  (req, res, next) =>
    AuthController.changePassword(
      req,
      res,
      next
    )
);

export default authRoutes;
