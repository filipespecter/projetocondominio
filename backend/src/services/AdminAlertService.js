import EmailProvider from "./providers/EmailProvider.js";
import { EVENTOS_ALERTA, lerPreferencias } from "../utils/condominiumPreferences.js";
import { Logger } from "../utils/logger.js";

/**
 * E-mails de alerta para a administração (Configurações > Preferências).
 * O síndico cadastra os e-mails e escolhe as situações. O envio nunca trava
 * a operação: falhas ficam só no log do servidor.
 */

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function montarEmail({ condominio, evento, titulo, linhas = [] }) {
  const assunto = `[${condominio || "InfinityCondo"}] ${titulo || EVENTOS_ALERTA[evento] || "Alerta"}`;
  const texto = [titulo, "", ...linhas.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`), "", "Mensagem automática do InfinityCondo. Para mudar os alertas, acesse Configurações > Preferências."].join("\n");
  const html = `<!doctype html><html><body style="margin:0;background:#f6f3fb;font-family:Arial,sans-serif;color:#1f1235">
<main style="max-width:560px;margin:0 auto;padding:24px">
<div style="background:#6d28d9;color:#fff;border-radius:14px 14px 0 0;padding:16px 20px"><small style="opacity:.85">${esc(condominio || "InfinityCondo")}</small><h1 style="margin:6px 0 0;font-size:19px">${esc(titulo)}</h1></div>
<table style="width:100%;background:#fff;border-collapse:collapse;border-radius:0 0 14px 14px">${linhas
    .filter(([, v]) => v)
    .map(([k, v]) => `<tr><td style="padding:10px 20px;color:#6b6079;font-size:13px;width:38%;border-top:1px solid #efe9f7">${esc(k)}</td><td style="padding:10px 20px;font-size:14px;border-top:1px solid #efe9f7"><strong>${esc(v)}</strong></td></tr>`)
    .join("")}</table>
<p style="font-size:12px;color:#6b6079;margin-top:14px">Mensagem automática do InfinityCondo. Para mudar os alertas, acesse Configurações &gt; Preferências.</p>
</main></body></html>`;
  return { assunto, texto, html };
}

class AdminAlertService {
  /** Dispara sem bloquear quem chamou. */
  enviar(condominiumId, evento, dados) {
    this.enviarAgora(condominiumId, evento, dados).catch((erro) =>
      Logger.warn("Falha ao enviar alerta por e-mail.", { evento, erro: erro?.message })
    );
  }

  async enviarAgora(condominiumId, evento, { titulo, linhas } = {}, { ignorarPreferencia = false, destinos = null } = {}) {
    if (!EVENTOS_ALERTA[evento] && evento !== "teste") return { enviados: 0, falhas: [] };
    const prefs = await lerPreferencias(condominiumId);
    if (!ignorarPreferencia && !prefs.alertasEmail[evento]) return { enviados: 0, falhas: [] };
    const lista = destinos ?? prefs.emailsAlerta;
    if (!lista.length) return { enviados: 0, falhas: [] };
    const { assunto, texto, html } = montarEmail({ condominio: prefs.condominio, evento, titulo, linhas });
    const resultados = await Promise.allSettled(lista.map((recipient) => EmailProvider.send({ recipient, subject: assunto, content: texto, html })));
    const falhas = resultados
      .map((r, i) => (r.status === "rejected" ? { email: lista[i], motivo: r.reason?.message ?? "Falha no envio." } : null))
      .filter(Boolean);
    return { enviados: resultados.length - falhas.length, falhas };
  }
}

export default new AdminAlertService();
