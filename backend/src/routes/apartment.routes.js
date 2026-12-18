import {requireTrustedOrigin} from "../middlewares/securityMiddleware.js";
import {saveUnitDraft,readStructure,saveStructure,undoStructure, clearStructure} from "../services/CondominiumStructureService.js";
import ApartmentContactService from "../services/ApartmentContactService.js";
import { Router } from "express";

import ApartmentController from "../controllers/ApartmentController.js";

import {
  authMiddleware,
  authorizeRoles,
} from "../middlewares/authMiddleware.js";

import {
  validateApartmentId,
  validateApartmentListQuery,
  validateCreateApartment,
  validateUpdateApartment,
  validateChangeApartmentStatus,
} from "../validators/apartmentValidator.js";

const apartmentRoutes = Router();

/**
 * Todas as rotas de apartamentos exigem autenticação.
 */
apartmentRoutes.use(
  authMiddleware
);

/**
 * Perfis administrativos.
 */
const administrativeRoles =
  authorizeRoles(
    "CONDOMINIUM_ADMIN",
    "MANAGER"
  );

/**
 * Leitura operacional segura.
 */
const operationalReadRoles =
  authorizeRoles(
    "CONDOMINIUM_ADMIN",
    "MANAGER",
    "DOORMAN"
  );

apartmentRoutes.get("/structure",administrativeRoles,async(req,res,next)=>{try{res.json({success:true,data:await readStructure(req.user)});}catch(e){next(e);}});
apartmentRoutes.put("/structure/draft",administrativeRoles,requireTrustedOrigin,async(req,res,next)=>{try{res.json({success:true,data:await saveUnitDraft(req.user,req.body)});}catch(e){next(e);}});
apartmentRoutes.put("/structure",administrativeRoles,requireTrustedOrigin,async(req,res,next)=>{try{res.json({success:true,data:await saveStructure(req.user,req.body)});}catch(e){next(e);}});
apartmentRoutes.delete("/structure",administrativeRoles,requireTrustedOrigin,async(req,res,next)=>{try{res.json({success:true,data:await clearStructure(req.user,undefined,{removeEmpty:["1","true"].includes(String(req.query.removeEmpty??""))})});}catch(e){next(e);}});
apartmentRoutes.post("/structure/undo",administrativeRoles,requireTrustedOrigin,async(req,res,next)=>{try{res.json({success:true,data:await undoStructure(req.user)});}catch(e){next(e);}});
/**
 * GET /api/v1/apartments/statistics
 *
 * Retorna totais por status para o dashboard.
 *
 * Esta rota precisa ficar antes de "/:id"
 * para que "statistics" não seja interpretado como ID.
 */
apartmentRoutes.get(
  "/statistics",
  administrativeRoles,
  (req, res, next) =>
    ApartmentController.statistics(
      req,
      res,
      next
    )
);

/**
 * GET /api/v1/apartments
 *
 * Lista todos os apartamentos.
 * Aceita filtro opcional:
 *
 * ?status=VACANT
 */
apartmentRoutes.get(
  "/",
  administrativeRoles,
  validateApartmentListQuery,
  (req, res, next) =>
    ApartmentController.index(
      req,
      res,
      next
    )
);

/**
 * POST /api/v1/apartments
 *
 * Cadastra um novo apartamento.
 */
apartmentRoutes.post(
  "/",
  administrativeRoles,
  validateCreateApartment,
  (req, res, next) =>
    ApartmentController.create(
      req,
      res,
      next
    )
);

/**
 * GET /api/v1/apartments/directory
 *
 * Diretório operacional de unidades.
 * Deve ficar antes de "/:id".
 */
apartmentRoutes.get(
  "/directory",
  operationalReadRoles,
  (req, res, next) =>
    ApartmentController.directory(
      req,
      res,
      next
    )
);

apartmentRoutes.get("/:id/contacts", administrativeRoles, async (req,res,next) => {
  try { res.json({ success:true, data:await ApartmentContactService.list(req.params.id,req.user.condominiumId) }); } catch(e) { next(e); }
});
apartmentRoutes.put("/:id/contacts", authorizeRoles("CONDOMINIUM_ADMIN"), async (req,res,next) => {
  try { res.json({ success:true, data:await ApartmentContactService.save(req.user,req.params.id,req.body.contacts) }); } catch(e) { next(e); }
});

/**
 * GET /api/v1/apartments/:id
 *
 * Busca um apartamento específico.
 */
apartmentRoutes.get(
  "/:id",
  administrativeRoles,
  validateApartmentId,
  (req, res, next) =>
    ApartmentController.show(
      req,
      res,
      next
    )
);

/**
 * PATCH /api/v1/apartments/:id
 *
 * Atualiza parcialmente um apartamento.
 */
apartmentRoutes.patch(
  "/:id",
  administrativeRoles,
  validateApartmentId,
  validateUpdateApartment,
  (req, res, next) =>
    ApartmentController.update(
      req,
      res,
      next
    )
);

/**
 * PATCH /api/v1/apartments/:id/status
 *
 * Altera somente o status do apartamento.
 */
apartmentRoutes.patch(
  "/:id/status",
  administrativeRoles,
  validateApartmentId,
  validateChangeApartmentStatus,
  (req, res, next) =>
    ApartmentController.changeStatus(
      req,
      res,
      next
    )
);

/**
 * DELETE /api/v1/apartments/:id
 *
 * Executa exclusão lógica.
 *
 * O Service bloqueia a exclusão quando
 * existem moradores ativos vinculados.
 */
apartmentRoutes.delete(
  "/:id",
  administrativeRoles,
  validateApartmentId,
  (req, res, next) =>
    ApartmentController.remove(
      req,
      res,
      next
    )
);

export default apartmentRoutes;
