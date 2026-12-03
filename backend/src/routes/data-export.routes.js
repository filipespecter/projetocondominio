import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { authorizeRoles } from "../middlewares/authMiddleware.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import DataExportService from "../services/DataExportService.js";

/**
 * Exportação de dados por período — somente síndico mestre.
 *
 * GET  /api/v1/data-export/options   períodos e tipos de dado
 * POST /api/v1/data-export/count     quantos registros entram (não grava)
 * POST /api/v1/data-export/export    linhas para a planilha (fica na auditoria)
 */

const router = Router();

const limite = (limit, message) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ success: false, message }),
  });

// A contagem é chamada a cada troca de período ou tipo na tela.
const limiteContagem = limite(150, "Muitas consultas seguidas. Aguarde alguns minutos e tente de novo.");
const limiteExportacao = limite(30, "Muitas exportações seguidas. Aguarde alguns minutos e tente de novo.");

router.use(authorizeRoles("CONDOMINIUM_ADMIN"));

const rota = (acao) => async (req, res, next) => {
  try {
    const { mensagem, dados } = await acao(req);
    return ApiResponse.success(res, mensagem, dados);
  } catch (erro) {
    return next(erro);
  }
};

router.get(
  "/options",
  rota(async () => ({ mensagem: "Opções de exportação.", dados: DataExportService.opcoes() }))
);

router.post(
  "/count",
  limiteContagem,
  rota(async (req) => ({
    mensagem: "Registros do período.",
    dados: await DataExportService.contagens(req.user, req.body ?? {}),
  }))
);

router.post(
  "/export",
  limiteExportacao,
  rota(async (req) => ({
    mensagem: "Dados exportados.",
    dados: await DataExportService.exportar(req.user, req.body ?? {}, { supportSessionId: req.supportSessionId ?? null }),
  }))
);

export default router;
