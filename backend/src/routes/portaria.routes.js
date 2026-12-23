import { Router } from "express";
import { authorizeRoles } from "../middlewares/authMiddleware.js";
import { requireTrustedOrigin } from "../middlewares/securityMiddleware.js";
import DoormanDutyService from "../services/DoormanDutyService.js";
import PackageDispatchService from "../services/PackageDispatchService.js";

/**
 * Portaria (23/12/2026): plantão do porteiro e encomendas de saída.
 *   GET   /api/v1/portaria/plantao                    situação do plantão (porteiro)
 *   POST  /api/v1/portaria/plantao/encerrar           encerrar plantão (exige passagem no Livro)
 *   GET   /api/v1/portaria/saidas?status=WAITING|PICKED_UP|CANCELED|ALL
 *   POST  /api/v1/portaria/saidas                     registrar encomenda de saída
 *   PATCH /api/v1/portaria/saidas/:id/entregar        baixa: quem levou
 *   PATCH /api/v1/portaria/saidas/:id/cancelar        cancelar com motivo
 */
const r = Router();
const porteiro = authorizeRoles("DOORMAN");
const operacao = authorizeRoles("CONDOMINIUM_ADMIN", "MANAGER", "DOORMAN");
const ctx = (req) => ({ ipAddress: req.ip ?? null, userAgent: req.get?.("user-agent") ?? null });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const checarId = (req, res, next) => (uuid.test(req.params.id) ? next() : res.status(400).json({ success: false, message: "Identificador inválido." }));

r.get("/plantao", porteiro, async (req, res, next) => {
  try { res.set("Cache-Control", "no-store").json({ success: true, data: await DoormanDutyService.situacao(req.user) }); } catch (e) { next(e); }
});
r.post("/plantao/encerrar", requireTrustedOrigin, porteiro, async (req, res, next) => {
  try { res.json({ success: true, message: "Plantão encerrado.", data: await DoormanDutyService.encerrar(req.user, ctx(req)) }); } catch (e) { next(e); }
});

r.get("/saidas", operacao, async (req, res, next) => {
  try {
    const status = ["WAITING", "PICKED_UP", "CANCELED", "ALL"].includes(req.query.status) ? req.query.status : "WAITING";
    res.set("Cache-Control", "no-store").json({ success: true, data: await PackageDispatchService.listar(req.user, { status, limite: req.query.limite }) });
  } catch (e) { next(e); }
});
r.post("/saidas", requireTrustedOrigin, operacao, async (req, res, next) => {
  try { res.status(201).json({ success: true, message: "Encomenda de saída registrada.", data: await PackageDispatchService.registrar(req.user, req.body ?? {}, ctx(req)) }); } catch (e) { next(e); }
});
r.patch("/saidas/:id/entregar", requireTrustedOrigin, operacao, checarId, async (req, res, next) => {
  try { res.json({ success: true, message: "Entrega registrada.", data: await PackageDispatchService.entregar(req.user, req.params.id, req.body ?? {}, ctx(req)) }); } catch (e) { next(e); }
});
r.patch("/saidas/:id/cancelar", requireTrustedOrigin, operacao, checarId, async (req, res, next) => {
  try { res.json({ success: true, message: "Encomenda de saída cancelada.", data: await PackageDispatchService.cancelar(req.user, req.params.id, req.body?.motivo, ctx(req)) }); } catch (e) { next(e); }
});

export default r;
