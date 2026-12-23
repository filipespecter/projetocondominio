import { Router } from "express";
import { authorizeRoles } from "../middlewares/authMiddleware.js";
import { sugerirParaCondominio, usuarioEmUso, validarFormato, conferirPadraoNoCondominio, MENSAGEM_USUARIO_EM_USO } from "../services/UsernameService.js";

/**
 * Padrão de usuário (síndico/gestor do condomínio):
 * GET /api/v1/usernames/suggestion?nome=Carlos%20Eduardo%20Ferreira&outro=ferreira
 * GET /api/v1/usernames/available?usuario=carlosferrrvi01&ignorar=<userId>
 */
const usernameRoutes = Router();
usernameRoutes.use(authorizeRoles("CONDOMINIUM_ADMIN", "MANAGER"));

usernameRoutes.get("/suggestion", async (req, res, next) => {
  try {
    res.set("Cache-Control", "no-store");
    const nome = String(req.query.nome ?? "").slice(0, 160);
    const outro = String(req.query.outro ?? "").slice(0, 60);
    res.json({ success: true, data: await sugerirParaCondominio(req.user.condominiumId, { nome, outro }) });
  } catch (e) { next(e); }
});

export async function disponibilidade(query) {
  const bruto = String(query.usuario ?? "").slice(0, 60);
  try {
    const usuario = validarFormato(bruto);
    const emUso = await usuarioEmUso(usuario, { ignorarUserId: query.ignorar ? String(query.ignorar) : null });
    return { usuario, disponivel: !emUso, mensagem: emUso ? MENSAGEM_USUARIO_EM_USO : null };
  } catch (e) {
    return { usuario: bruto, disponivel: false, mensagem: e.message };
  }
}

usernameRoutes.get("/available", async (req, res, next) => {
  try {
    res.set("Cache-Control", "no-store");
    res.json({ success: true, data: await disponibilidade(req.query) });
  } catch (e) { next(e); }
});

// GET /api/v1/usernames/pattern?usuario=js1&nome=José%20Suárez → { segue, sugestao, exemplo }
usernameRoutes.get("/pattern", async (req, res, next) => {
  try {
    res.set("Cache-Control", "no-store");
    const usuario = String(req.query.usuario ?? "").slice(0, 60);
    const nome = String(req.query.nome ?? "").slice(0, 160);
    res.json({ success: true, data: await conferirPadraoNoCondominio(req.user.condominiumId, { usuario, nome }) });
  } catch (e) { next(e); }
});

export default usernameRoutes;
