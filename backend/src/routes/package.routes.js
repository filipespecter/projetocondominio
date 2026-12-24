import dualNotice from "../services/DualChannelPackageNoticeService.js";
import PackageBatchService from "../services/PackageBatchService.js";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
const noticeLimiter=rateLimit({windowMs:60000,limit:60,standardHeaders:true,legacyHeaders:false});

import { previewNotice, confirmNotice } from "../services/PackageNoticeService.js";
import { requireTrustedOrigin } from "../middlewares/securityMiddleware.js";
import PackageController from "../controllers/PackageController.js";

import {
  authMiddleware,
  authorizeRoles,
} from "../middlewares/authMiddleware.js";
import { requireFeature } from "../middlewares/featureAccessMiddleware.js";

import {
  validatePackageId,
  validatePackageResidentId,
  validatePackageListQuery,
  validateCreateExpectedPackage,
  validateCreateReceivedPackage,
  validateUpdatePackage,
  validateDeliverPackage,
  validatePickupCredentialRequest,
  validatePickup,
  validateConfirmPickup,
  validateManualPickup,
  validateCancelPackage,
} from "../validators/packageValidator.js";

const packageRoutes = Router();

/**
 * Todas as rotas de encomendas exigem autenticação.
 */
packageRoutes.use(
  authMiddleware
);

/**
 * Administração e portaria podem acompanhar
 * e operar o fluxo geral de encomendas.
 */
const operationalRoles =
  authorizeRoles(
    "CONDOMINIUM_ADMIN",
    "MANAGER",
    "DOORMAN"
  );

/**
 * Somente a administração pode editar
 * ou remover registros.
 */

const packageProofFeature = (req,res,next) => {
  if (!req.body?.deliveryProofImageDataUrl) return next();
  return requireFeature("PACKAGE_PROOF")(req,res,next);
};

const administrativeRoles =
  authorizeRoles(
    "CONDOMINIUM_ADMIN",
    "MANAGER"
  );
packageRoutes.get("/:id/notice-v2/history", operationalRoles, async(req,res,next)=>{try{res.set("Cache-Control","no-store").json({success:true,data:await dualNotice.history(req.user,req.params.id)});}catch(e){next(e);}});
packageRoutes.get("/:id/notice-v2/preview", operationalRoles, async(req,res,next)=>{try{res.set("Cache-Control","no-store").json({success:true,data:await dualNotice.preview(req.user,req.params.id)});}catch(e){next(e);}});
packageRoutes.post("/:id/notice-v2/confirm", operationalRoles, requireTrustedOrigin, noticeLimiter, async(req,res,next)=>{try{res.json({success:true,data:await dualNotice.confirm(req.user,req.params.id,req.body)});}catch(e){next(e);}});
packageRoutes.get("/:id/notice-preview", operationalRoles, async(req,res,next)=>{try{res.set("Cache-Control","no-store").json({success:true,data:await previewNotice(req.user,req.params.id)});}catch(e){next(e);}});
packageRoutes.post("/:id/notice-confirm", operationalRoles, requireTrustedOrigin, noticeLimiter, async(req,res,next)=>{try{res.json({success:true,data:await confirmNotice(req.user,req.params.id,req.body)});}catch(e){next(e);}});

/**
 * Recebimento em lote (24/12/2026), dentro da aba Encomendas.
 *   POST /api/v1/packages/batches/validate          valida no servidor (não grava)
 *   POST /api/v1/packages/batches                   confirma uma única vez (chave de confirmação)
 *   GET  /api/v1/packages/batches/by-key/:key       recupera o resultado após perda de conexão
 *   GET  /api/v1/packages/batches/:batchId          resultado e situação dos avisos
 *   POST /api/v1/packages/batches/:batchId/retry    repete somente falhas confirmadas
 */
const batchLimiter=rateLimit({windowMs:60000,limit:40,standardHeaders:true,legacyHeaders:false});
packageRoutes.post("/batches/validate", operationalRoles, requireTrustedOrigin, batchLimiter, async(req,res,next)=>{try{res.set("Cache-Control","no-store").json({success:true,data:await PackageBatchService.validate(req.user,req.body??{})});}catch(e){next(e);}});
packageRoutes.post("/batches", operationalRoles, requireTrustedOrigin, batchLimiter, async(req,res,next)=>{try{const data=await PackageBatchService.confirm(req.user,req.body??{},{requestId:req.id??null});res.status(data.replayed?200:201).json({success:true,message:data.replayed?"Lote já registrado. Nenhum novo registro foi criado.":"Lote registrado.",data});}catch(e){next(e);}});
packageRoutes.get("/batches/by-key/:key", operationalRoles, async(req,res,next)=>{try{res.set("Cache-Control","no-store").json({success:true,data:await PackageBatchService.byKey(req.user,req.params.key)});}catch(e){next(e);}});
packageRoutes.get("/batches/:batchId", operationalRoles, async(req,res,next)=>{try{res.set("Cache-Control","no-store").json({success:true,data:await PackageBatchService.show(req.user,req.params.batchId)});}catch(e){next(e);}});
packageRoutes.post("/batches/:batchId/retry", operationalRoles, requireTrustedOrigin, noticeLimiter, async(req,res,next)=>{try{res.json({success:true,data:await PackageBatchService.retry(req.user,req.params.batchId)});}catch(e){next(e);}});


/**
 * GET /api/v1/packages/statistics
 *
 * Estatísticas para dashboard e BI.
 *
 * Deve ficar antes de "/:id".
 */
packageRoutes.get(
  "/statistics",
  operationalRoles,
  (req, res, next) =>
    PackageController.statistics(
      req,
      res,
      next
    )
);

/**
 * GET /api/v1/packages
 *
 * Lista encomendas.
 *
 * Filtros opcionais:
 * ?status=RECEIVED
 * ?apartmentId=UUID
 * ?pending=true
 */
packageRoutes.get(
  "/",
  operationalRoles,
  validatePackageListQuery,
  (req, res, next) =>
    PackageController.index(
      req,
      res,
      next
    )
);

/**
 * GET /api/v1/packages/resident/:residentId/expected
 *
 * Lista encomendas esperadas por um morador.
 */
packageRoutes.get(
  "/resident/:residentId/expected",
  operationalRoles,
  validatePackageResidentId,
  (req, res, next) =>
    PackageController.expectedByResident(
      req,
      res,
      next
    )
);

/**
 * POST /api/v1/packages/expected
 *
 * Morador registra uma encomenda esperada.
 *
 * O ResidentService resolve o perfil do morador
 * pelo usuário autenticado.
 */
packageRoutes.post(
  "/expected",
  authorizeRoles(
    "RESIDENT"
  ),
  validateCreateExpectedPackage,
  (req, res, next) =>
    PackageController.createExpected(
      req,
      res,
      next
    )
);

/**
 * POST /api/v1/packages/received
 *
 * Portaria ou administração registra
 * uma encomenda que já chegou.
 */
packageRoutes.post(
  "/received",
  operationalRoles,
  validateCreateReceivedPackage,
  (req, res, next) =>
    PackageController.createReceived(
      req,
      res,
      next
    )
);

/**
 * GET /api/v1/packages/my
 *
 * Lista as encomendas do apartamento do morador
 * autenticado.
 *
 * Segurança:
 * - somente RESIDENT;
 * - residentId e apartmentId são resolvidos pelo backend;
 * - o frontend não consegue consultar outro apartamento.
 *
 * Deve ficar antes de "/:id".
 */
packageRoutes.get(
  "/my",
  authorizeRoles(
    "RESIDENT"
  ),
  (req, res, next) =>
    PackageController.myPackages(
      req,
      res,
      next
    )
);

/**
 * POST /api/v1/packages/:id/pickup-credential
 *
 * Morador gera/renova QR e codigo de 6 digitos
 * para uma encomenda RECEIVED do proprio apartamento.
 */
packageRoutes.post(
  "/:id/pickup-credential",
  authorizeRoles(
    "RESIDENT"
  ),
  validatePackageId,
  validatePickupCredentialRequest,
  (req, res, next) =>
    PackageController.pickupCredential(
      req,
      res,
      next
    )
);

/**
 * POST /api/v1/packages/pickup/validate
 *
 * Portaria valida QR ou codigo antes
 * da confirmacao da retirada.
 *
 * Precisa ficar antes de "/:id".
 */
packageRoutes.post(
  "/pickup/validate",
  operationalRoles,
  validatePickup,
  (req, res, next) =>
    PackageController.validatePickup(
      req,
      res,
      next
    )
);

/**
 * POST /api/v1/packages/:id/pickup/confirm
 *
 * Confirma quem retirou e invalida a credencial.
 */
packageRoutes.post(
  "/:id/pickup/confirm",
  operationalRoles,
  validatePackageId,
  validateConfirmPickup,
  packageProofFeature,
  (req, res, next) =>
    PackageController.confirmPickup(
      req,
      res,
      next
    )
);

/**
 * GET /api/v1/packages/:id
 *
 * Busca uma encomenda específica.
 */
/**
 * Opção 3 — retirada sem QR/código.
 * GET  /api/v1/packages/:id/pickup/manual  encomenda + moradores do apartamento
 * POST /api/v1/packages/:id/pickup/manual  confirma (pessoa + motivo obrigatório)
 */
packageRoutes.get(
  "/:id/pickup/manual",
  operationalRoles,
  validatePackageId,
  (req, res, next) => PackageController.manualPickupInfo(req, res, next)
);

packageRoutes.post(
  "/:id/pickup/manual",
  operationalRoles,
  validatePackageId,
  validateManualPickup,
  packageProofFeature,
  (req, res, next) => PackageController.confirmManualPickup(req, res, next)
);

packageRoutes.get(
  "/:id",
  operationalRoles,
  validatePackageId,
  (req, res, next) =>
    PackageController.show(
      req,
      res,
      next
    )
);

/**
 * PATCH /api/v1/packages/:id
 *
 * Atualiza os dados editáveis.
 */
packageRoutes.patch(
  "/:id",
  administrativeRoles,
  validatePackageId,
  validateUpdatePackage,
  (req, res, next) =>
    PackageController.update(
      req,
      res,
      next
    )
);

/**
 * PATCH /api/v1/packages/:id/received
 *
 * Marca uma encomenda esperada como recebida.
 */
packageRoutes.patch(
  "/:id/received",
  operationalRoles,
  validatePackageId,
  (req, res, next) =>
    PackageController.registerReceived(
      req,
      res,
      next
    )
);

/**
 * PATCH /api/v1/packages/:id/deliver
 *
 * Registra a retirada da encomenda.
 */
packageRoutes.patch(
  "/:id/deliver",
  operationalRoles,
  validatePackageId,
  validateDeliverPackage,
  (req, res, next) =>
    PackageController.deliver(
      req,
      res,
      next
    )
);

/**
 * PATCH /api/v1/packages/:id/cancel
 *
 * Cancela uma encomenda esperada ou recebida.
 */
packageRoutes.patch(
  "/:id/cancel",
  operationalRoles,
  validatePackageId,
  validateCancelPackage,
  (req, res, next) =>
    PackageController.cancel(
      req,
      res,
      next
    )
);

/**
 * DELETE /api/v1/packages/:id
 *
 * Executa exclusão lógica.
 *
 * O Service impede a remoção de encomendas
 * aguardando retirada.
 */
packageRoutes.delete(
  "/:id",
  administrativeRoles,
  validatePackageId,
  (req, res, next) =>
    PackageController.remove(
      req,
      res,
      next
    )
);

export default packageRoutes;
