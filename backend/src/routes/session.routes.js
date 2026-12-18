import UserSessionService from "../services/UserSessionService.js";
import { Router } from "express";
import prisma from "../config/prisma.js";
import { authMiddleware } from "../middlewares/authMiddleware.js";
import { requireTrustedOrigin } from "../middlewares/securityMiddleware.js";
import { sessionDeadline } from "../utils/sessionIdle.js";
import { ApiError } from "../utils/ApiError.js";
const routes = Router();
routes.use(authMiddleware);
async function status(req) {
  const session = await prisma.authSession.findUnique({
    where: { id: req.auth.payload.sid }
  });
  if (!session || session.revokedAt) throw new ApiError("Sessão encerrada.", 401);
  return {
    minutes: null,
    expirationReason: "expiracao",
    expiresAt: new Date(sessionDeadline(session)).toISOString()
  };
}
routes.get("/", async (req, res, next) => {
  try {
    res.set("Cache-Control", "no-store").json({
      success: true,
      data: await status(req)
    });
  } catch (e) {
    next(e);
  }
});
routes.patch("/", requireTrustedOrigin, (req, res) => {
  res.status(409).json({ success: false, message: "O limite por inatividade está desativado." });
});
routes.post("/activity", requireTrustedOrigin, async (req, res, next) => {
  try {
    // This endpoint is called only after a real browser interaction, never by polling.
    // Client activity is advisory, not proof of physical presence or worked hours.
    const updated = await prisma.authSession.updateMany({
      where: {
        id: req.auth.payload.sid,
        userId: req.user.id,
        revokedAt: null
      },
      data: {
        lastInteractionAt: new Date()
      }
    });
    if (updated.count !== 1) throw new ApiError("Sessão encerrada.", 401);
    void UserSessionService.touch(req.user.id, req.auth.payload.sid).catch(() => {});
    res.json({
      success: true,
      data: await status(req)
    });
  } catch (e) {
    next(e);
  }
});
export default routes;
