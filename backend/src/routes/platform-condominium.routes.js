import { disponibilidade } from "./username.routes.js";
import { sugerirUsuario, siglaDoCondominio, normalizarSigla } from "../services/UsernameService.js";
import wahaProvisioning from "../services/WahaProvisioningService.js";
import prisma from "../config/prisma.js";
import { readClientProfile, updateClientProfile } from "../services/ClientProfileService.js";
import { Router } from "express";
import resetClientPassword from "../services/ClientPasswordResetService.js";
import { deleteClient } from "../services/ClientDeletionService.js";
import { resetLimiter, requireTrustedOrigin } from "../middlewares/securityMiddleware.js";

import PlatformCondominiumController from "../controllers/PlatformCondominiumController.js";

import {
  authMiddleware,
} from "../middlewares/authMiddleware.js";

import platformAdminMiddleware from "../middlewares/platformAdminMiddleware.js";

import {
  platformManagementMiddleware,
} from "../middlewares/platformAccessMiddleware.js";

import {
  validatePlatformApproval,
  validatePlatformRejection,
} from "../validators/platformCondominiumApprovalValidator.js";

const platformCondominiumRoutes =
  Router();

/**
 * =====================================================
 * CENTRAL STAR - CONDOMÍNIOS
 * =====================================================
 *
 * TODAS as rotas abaixo são exclusivas do
 * PLATFORM_ADMIN.
 *
 * Ordem de segurança:
 *
 * JWT válido
 *      ↓
 * PLATFORM_ADMIN
 *      ↓
 * operação administrativa
 */

platformCondominiumRoutes.use(
  authMiddleware,
  platformAdminMiddleware
);

// Padrão de usuário na Central: sugestão para o síndico de um condomínio e checagem de disponibilidade.
platformCondominiumRoutes.get("/username-available", async (req, res, next) => {
  try { res.set("Cache-Control", "no-store").json({ success: true, data: await disponibilidade(req.query) }); } catch (error) { next(error); }
});
platformCondominiumRoutes.get("/:id/username-suggestion", async (req, res, next) => {
  try {
    const condominio = await prisma.condominium.findFirst({ where: { id: req.params.id, deletedAt: null }, select: { name: true, settings: true } });
    if (!condominio) return res.status(404).json({ success: false, message: "Condomínio não encontrado." });
    const siglaPadrao = siglaDoCondominio(condominio);
    const sigla = normalizarSigla(req.query.sigla) ?? siglaPadrao;
    const data = await sugerirUsuario({ nome: String(req.query.nome ?? "").slice(0, 160), outro: String(req.query.outro ?? "").slice(0, 60), sigla });
    res.set("Cache-Control", "no-store").json({ success: true, data: { ...data, siglaPadrao } });
  } catch (error) { next(error); }
});

platformCondominiumRoutes.get("/:id/whatsapp/provisioning", async (req, res, next) => {
  res.set("Cache-Control", "no-store");
  try { res.json({ data: await wahaProvisioning.status(req.user, req.params.id) }); } catch (error) { next(error); }
});
platformCondominiumRoutes.post("/:id/whatsapp/provisioning", platformManagementMiddleware, requireTrustedOrigin, resetLimiter, async (req, res, next) => {
  res.set("Cache-Control", "no-store");
  try { res.json({ data: await wahaProvisioning.prepare(req.user, req.params.id, req.body) }); } catch (error) { next(error); }
});

/**
 * Lista geral.
 *
 * Exemplos:
 *
 * ?status=PENDING
 * ?search=residencial
 * ?state=PE
 * ?city=Recife
 * ?page=1
 * ?limit=20
 */
platformCondominiumRoutes.get(
  "/",
  (req, res, next) =>
    PlatformCondominiumController.index(
      req,
      res,
      next
    )
);

/**
 * Solicitações aguardando aprovação.
 *
 * IMPORTANTE:
 * precisa ficar antes de /:id.
 */
platformCondominiumRoutes.get(
  "/pending",
  (req, res, next) =>
    PlatformCondominiumController.pending(
      req,
      res,
      next
    )
);

/**
 * Estatísticas.
 *
 * Também precisa ficar antes de /:id.
 */
platformCondominiumRoutes.get(
  "/statistics",
  (req, res, next) =>
    PlatformCondominiumController.statistics(
      req,
      res,
      next
    )
);

/**
 * Clientes ativos/contratados da plataforma.
 * Mantida antes de /:id.
 */
platformCondominiumRoutes.get(
  "/clients",
  (req, res, next) =>
    PlatformCondominiumController.clients(req, res, next)
);

/**
 * Aprovação comercial.
 *
 * Somente PLATFORM_ADMIN autenticado.
 */
platformCondominiumRoutes.post(
  "/:id/approve",
  platformManagementMiddleware,
  validatePlatformApproval,
  (req, res, next) =>
    PlatformCondominiumController.approve(
      req,
      res,
      next
    )
);

/**
 * Rejeição da solicitação.
 *
 * Somente PLATFORM_ADMIN autenticado.
 */
platformCondominiumRoutes.post(
  "/:id/reject",
  platformManagementMiddleware,
  validatePlatformRejection,
  (req, res, next) =>
    PlatformCondominiumController.reject(
      req,
      res,
      next
    )
);


/**
 * Upgrade/downgrade de cliente já aprovado.
 */
platformCondominiumRoutes.patch(
  "/:id/plan",
  platformManagementMiddleware,
  (req, res, next) =>
    PlatformCondominiumController.changePlan(req, res, next)
);


/**
 * Ficha completa.
 *
 * Mantida por último para evitar que rotas
 * específicas sejam interpretadas como :id.
 */
platformCondominiumRoutes.get(
  "/:id",
  (req, res, next) =>
    PlatformCondominiumController.show(
      req,
      res,
      next
    )
);

/**
 * Exclusão de cliente pela Central (OWNER/ADMIN).
 * Exige digitar o nome do cliente no corpo: { confirmName, reason }.
 */
platformCondominiumRoutes.delete("/:id", platformManagementMiddleware, requireTrustedOrigin, async (req,res,next)=>{
  res.set("Cache-Control","no-store");
  try{
    const data=await deleteClient({actor:req.user,condominiumId:req.params.id,confirmName:req.body?.confirmName,reason:req.body?.reason,requestContext:{requestId:req.requestId??null,ipAddress:req.ip??null,userAgent:req.headers["user-agent"]??null}});
    res.json({success:true,message:"Cliente excluído.",data});
  }catch(error){next(error);}
});
platformCondominiumRoutes.get("/:id/profile", platformManagementMiddleware, async (req,res,next)=>{
  res.set("Cache-Control","no-store");
  try{const data=await readClientProfile({actor:req.user,condominiumId:req.params.id,administratorId:req.query.administratorId||null},{db:prisma});res.json({success:true,data});}catch(error){next(error);}
});
platformCondominiumRoutes.patch("/:id/profile", platformManagementMiddleware, requireTrustedOrigin, async (req,res,next)=>{
  res.set("Cache-Control","no-store");
  try{const data=await updateClientProfile({actor:req.user,condominiumId:req.params.id,data:req.body,context:{ipAddress:req.ip,userAgent:req.get("user-agent")}},{db:prisma});res.json({success:true,message:"Ficha atualizada com sucesso.",data});}catch(error){next(error);}
});

platformCondominiumRoutes.post(
  "/:id/users/:userId/temporary-password",
  platformManagementMiddleware,
  requireTrustedOrigin,
  resetLimiter,
  async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    try {
      const data = await resetClientPassword({ actor: req.user, condominiumId: req.params.id, userId: req.params.userId, data: req.body, context: { ipAddress: req.ip, userAgent: req.get("user-agent") } });
      res.json({ success: true, message: "Senha temporária definida. Oriente o cliente a alterá-la no próximo acesso.", data });
    } catch (error) { next(error); }
  }
);

export default platformCondominiumRoutes;
