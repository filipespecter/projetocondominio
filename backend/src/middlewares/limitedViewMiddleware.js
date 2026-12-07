import { limparParaPerfilRestrito } from "../utils/residentView.js";

/**
 * Filtro de saída para perfis com visão limitada (morador e porteiro).
 *
 * Em todas as respostas da API (exceto login/sessão), remove hashes de
 * credenciais (QR/código de retirada, convite) e reduz os dados de
 * outros usuários (síndico, porteiros, moradores que registraram algo)
 * a { id, name } — sem e-mail, telefone, último login etc.
 *
 * Síndico, administração e plataforma continuam recebendo tudo.
 */
const PERFIS_LIMITADOS = new Set(["RESIDENT", "DOORMAN"]);
const ROTAS_IGNORADAS = [/^\/v1\/auth\b/, /^\/v1\/session\b/];

export function limitedViewMiddleware(req, res, next) {
  const caminho = req.path || "";
  if (ROTAS_IGNORADAS.some((regra) => regra.test(caminho))) {
    return next();
  }

  const jsonOriginal = res.json.bind(res);

  res.json = (corpo) => {
    if (
      PERFIS_LIMITADOS.has(req.user?.role) &&
      corpo &&
      typeof corpo === "object" &&
      "data" in corpo
    ) {
      return jsonOriginal({
        ...corpo,
        data: limparParaPerfilRestrito(corpo.data),
      });
    }
    return jsonOriginal(corpo);
  };

  return next();
}
