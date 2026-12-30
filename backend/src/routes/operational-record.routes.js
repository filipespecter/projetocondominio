import { Router } from "express";
import OperationalRecordController from "../controllers/OperationalRecordController.js";
import { authMiddleware, authorizeRoles } from "../middlewares/authMiddleware.js";
import { validateCreateOperationalRecord, validateOperationalRecordId } from "../validators/operationalRecordValidator.js";
const operationalRecordRoutes=Router();
operationalRecordRoutes.use(authMiddleware);
// 28/12/2026: a portaria preenche o controle diário (ver, registrar e corrigir os próprios no plantão).
const portaria=authorizeRoles("CONDOMINIUM_ADMIN","MANAGER","DOORMAN");
operationalRecordRoutes.get("/",portaria,(req,res,next)=>OperationalRecordController.index(req,res,next));
operationalRecordRoutes.post("/",portaria,validateCreateOperationalRecord,(req,res,next)=>OperationalRecordController.create(req,res,next));
operationalRecordRoutes.patch("/:id",portaria,validateOperationalRecordId,validateCreateOperationalRecord,(req,res,next)=>OperationalRecordController.update(req,res,next));
// 30/12/2026: o porteiro também exclui (só os próprios do plantão aberto — regra no service).
operationalRecordRoutes.delete("/:id",portaria,validateOperationalRecordId,(req,res,next)=>OperationalRecordController.remove(req,res,next));
export default operationalRecordRoutes;