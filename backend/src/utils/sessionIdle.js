import { ApiError } from "./ApiError.js";
export function sessionDeadline(session) {
  return new Date(session.expiresAt).getTime();
}
export async function enforceIdle(session, user, db, now = new Date()) {
  const deadline = sessionDeadline(session, user);
  if (!Number.isFinite(deadline) || now.getTime() >= deadline) {
    const reason = "ABSOLUTE_EXPIRY";
    await db.authSession.updateMany({
      where: {
        id: session.id,
        revokedAt: null
      },
      data: {
        revokedAt: new Date(deadline || now.getTime()),
        revokeReason: reason
      }
    });
    if (db.userSession) await db.userSession.updateMany({
      where: {
        authSessionId: session.id,
        endedAt: null
      },
      data: {
        endedAt: new Date(deadline || now.getTime()),
        endReason: "EXPIRED"
      }
    });
    throw new ApiError("Sua sessão expirou. Entre novamente.", 401, {
      code: reason
    });
  }
}
