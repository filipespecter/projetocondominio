import { Router } from "express";
import OperationalRecordController from "../controllers/OperationalRecordController.js";
import { authMiddleware, authorizeRoles } from "../middlewares/authMiddleware.js";
import { validateCreateOperationalRecord, validateOperationalRecordId } from "../validators/operationalRecordValidator.js";
const operationalRecordRoutes=Router();
operationalRecordRoutes.use(authMiddleware);
const roles=authorizeRoles("CONDOMINIUM_ADMIN","MANAGER");
// 28/12/2026: a portaria preenche o controle diário (ver, registrar e corrigir os próprios no plantão).
const portaria=authorizeRoles("CONDOMINIUM_ADMIN","MANAGER","DOORMAN");
operationalRecordRoutes.get("/",portaria,(req,res,next)=>OperationalRecordController.index(req,res,next));
operationalRecordRoutes.post("/",portaria,validateCreateOperationalRecord,(req,res,next)=>OperationalRecordController.create(req,res,next));
operationalRecordRoutes.patch("/:id",portaria,validateOperationalRecordId,validateCreateOperationalRecord,(req,res,next)=>OperationalRecordController.update(req,res,next));
operationalRecordRoutes.delete("/:id",roles,validateOperationalRecordId,(req,res,next)=>OperationalRecordController.remove(req,res,next));
export default operationalRecordRoutes;