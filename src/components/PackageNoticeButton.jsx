import { useEffect, useRef, useState } from "react";
import api from "../Services/api.js";
import "./PackageMessaging.css";
const unwrap = r => r.data?.data ?? r.data;
// Situação de cada canal para a unidade (21/12/2026): mostra ao porteiro/síndico por que um canal
// não pode ser usado, em vez de simplesmente não aparecer a opção.
export function canaisDisponiveis(preview) {
  if (!preview) return { whatsapp: false, email: false, whatsappTexto: "", emailTexto: "" };
  const pessoas = preview.availability || (preview.recipients || []).map(r => ({ name: r.name, whatsapp: Boolean(r.phone), email: Boolean(r.email), whatsappStatus: r.phone ? null : "NOT_AUTHORIZED", emailStatus: r.email ? null : "NO_EMAIL" }));
  const nomes = lista => lista.map(p => p.name).join(", ");
  const conectado = preview.whatsappConnected !== false;
  const comWhats = pessoas.filter(p => p.whatsapp), comEmail = pessoas.filter(p => p.email);
  const semAutorizacao = pessoas.filter(p => p.whatsappStatus === "NOT_AUTHORIZED"), semTelefone = pessoas.filter(p => p.whatsappStatus === "NO_PHONE" || p.whatsappStatus === "INVALID_PHONE");
  const whatsapp = conectado && comWhats.length > 0, email = comEmail.length > 0;
  let whatsappTexto;
  if (!pessoas.length) whatsappTexto = "nenhum morador ou contato ativo nesta unidade.";
  else if (!conectado) whatsappTexto = "o WhatsApp do condomínio não está conectado. Use o e-mail.";
  else if (whatsapp) whatsappTexto = `disponível para ${nomes(comWhats)}.` + (semAutorizacao.length ? ` O síndico não cadastrou ${nomes(semAutorizacao)} para receber WhatsApp.` : "");
  else if (semAutorizacao.length) whatsappTexto = `o síndico não cadastrou ${nomes(semAutorizacao)} para receber WhatsApp (falta marcar a autorização no cadastro do morador).`;
  else whatsappTexto = `sem telefone válido no cadastro de ${nomes(semTelefone)}.`;
  const semEmail = pessoas.filter(p => !p.email);
  const emailTexto = !pessoas.length ? "nenhum morador ou contato ativo nesta unidade." : email ? `disponível para ${nomes(comEmail)}.` + (semEmail.length ? ` Sem e-mail: ${nomes(semEmail)}.` : "") : `nenhum e-mail cadastrado (${nomes(semEmail)}).`;
  return { whatsapp, email, whatsappTexto, emailTexto };
}

// Bolinha da situação do aviso: verde = enviado (aceito/entregue), laranja = não enviado ou com falha.
export function situacaoAviso(notices) {
  const lista = notices || [];
  if (lista.some(n => n.status === "SENT" || n.status === "DELIVERED")) return { ok: true, texto: "Aviso enviado" };
  if (lista.some(n => n.status === "PENDING")) return { ok: false, texto: "Aviso pendente" };
  if (lista.some(n => n.status === "FAILED")) return { ok: false, texto: "Aviso com falha" };
  return { ok: false, texto: "Aviso não enviado" };
}

export function AvisoStatus({ notices }) {
  const s = situacaoAviso(notices);
  return <span className={`ic-notice-status ${s.ok ? "ok" : "warn"}`}><span className="ic-notice-dot" aria-hidden="true" />{s.texto}</span>;
}

export default function PackageNoticeButton({ id, compact = false, icon = null, autoOpen = false, hideButton = false, showStatus = false, onDone = null }) {
  const dialog = useRef(null), guard = useRef(false);
  const [preview, setPreview] = useState(null), [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const [history,setHistory]=useState([]),[historyError,setHistoryError]=useState(""),[retryId,setRetryId]=useState(null);
  const [observation, setObservation] = useState("");
  const [mode, setMode] = useState("BOTH"), [emailRecipient, setEmailRecipient] = useState(""), [whatsappRecipient, setWhatsappRecipient] = useState("");
  useEffect(() => { if (preview && !dialog.current?.open) dialog.current?.showModal(); }, [preview]);
  const [statusRows, setStatusRows] = useState(null);
  const abriu = useRef(false);
  // Logo após registrar a encomenda, a tela já abre a conferência do aviso.
  useEffect(() => { if (autoOpen && !abriu.current) { abriu.current = true; prepare(); } });
  useEffect(() => {
    if (!showStatus) return undefined;
    let vivo = true;
    api.get(`/v1/packages/${id}/notice-v2/history`).then(r => { if (vivo) setStatusRows(unwrap(r)); }).catch(() => { if (vivo) setStatusRows([]); });
    return () => { vivo = false; };
  }, [id, showStatus]);
  async function prepare() {
    if (guard.current) return;
    guard.current = true; setBusy(true); setMessage("");
    try {
      const data = unwrap(await api.get(`/v1/packages/${id}/notice-v2/preview`));
      setHistory([]);setHistoryError("");setRetryId(null);
      setObservation("");
      const canais = canaisDisponiveis(data);
      setMode(canais.whatsapp && canais.email ? "BOTH" : canais.whatsapp ? "WHATSAPP" : "EMAIL");
      setEmailRecipient(data.recipients.find(r => r.email)?.key || ""); setWhatsappRecipient(canais.whatsapp ? data.recipients.find(r => r.phone)?.key || "" : ""); setPreview(data);await refreshHistory();
    } catch (error) { setMessage(error.message); }
    finally { guard.current = false; setBusy(false); }
  }
  async function refreshHistory() {
    try {setHistory(unwrap(await api.get(`/v1/packages/${id}/notice-v2/history`)));setHistoryError("");}
    catch(error){setHistoryError(error.message||"Histórico indisponível.");}
  }
  async function handleHistory(row, retry) {
    if(guard.current)return;
    guard.current=true;setBusy(true);setHistoryError("");
    try {
      const endpoint=retry?"retry":"check-delivery";
      const result=unwrap(await api.post(`/v1/configuration/messaging/${row.id}/${endpoint}`,retry?{confirmed:true}:{}));
      setRetryId(null);
      await refreshHistory();
      setMessage(result.message);
    }catch(error){setHistoryError(error.message);}
    finally{guard.current=false;setBusy(false);}
  }
  async function send() {
    if (guard.current) return;
    guard.current = true; setBusy(true);
    try {
      const data = unwrap(await api.post(`/v1/packages/${id}/notice-v2/confirm`, { confirmation: preview.confirmation, confirmed: true, observation, mode, emailRecipient: emailRecipient || null, whatsappRecipient: whatsappRecipient || null }));
      setMessage(data.results.map(r => `${r.channel === "EMAIL" ? "E-mail" : "WhatsApp"}: ${r.failed ? r.message : r.deduplicated ? "aviso existente preservado; confira o histórico" : "solicitação aceita; entrega deve ser conferida no histórico"}`).join(" · ")); setPreview(null);
      if (showStatus) api.get(`/v1/packages/${id}/notice-v2/history`).then(r => setStatusRows(unwrap(r))).catch(() => {});
      onDone?.(data);
    } catch (error) { setMessage(error.message); setPreview(null); }
    finally { guard.current = false; setBusy(false); }
  }
  const selected = preview?.recipients || [];
  const canais = canaisDisponiveis(preview);
  const previews = preview ? (mode === "BOTH" ? ["EMAIL", "WHATSAPP"] : [mode]).flatMap(channel => {
    const recipient = selected.find(r => r.key === (channel === "EMAIL" ? emailRecipient : whatsappRecipient));
    if (!recipient) return [];
    if (channel === "WHATSAPP") {
      const field = (label, value) => value ? `${label}: ${String(value).replace(/[\r\n]+/g, " ").trim()}` : null;
      return [{ channel, text: [
        "📦 Encomenda recebida na portaria",
        [field("Condomínio", preview.condominiumName), field("Unidade", preview.apartment),
          field("Destinatário", recipient.name), field("Tipo", preview.type), field("Descrição", preview.description),
          field("Remetente / transportadora", preview.carrier)].filter(Boolean).join("\n"),
        field("Recado da portaria", observation.trim()),
        recipient.canPickup ? "🔑 Código de retirada: [incluído no envio]\nApresente o QR ou o código na portaria. Não compartilhe o QR nem o código."
          : "Avise o responsável autorizado pela retirada. Este aviso não autoriza retirar a encomenda.",
      ].filter(Boolean).join("\n\n") }];
    }
    const received = new Date(preview.receivedAt).toLocaleString("pt-BR", { timeZone: "America/Recife" });
    const lines = [
      preview.condominiumName, `Olá, ${recipient.name}.`, "Encomenda recebida na portaria",
      `Unidade: ${preview.apartment}`, preview.type && `Tipo: ${preview.type}`,
      preview.description && `Descrição: ${preview.description}`,
      preview.carrier && `Remetente / transportadora: ${preview.carrier}`, `Recebimento: ${received}`,
      observation.trim() && `Observação da portaria: ${observation.trim()}`,
      recipient.canPickup ? "O código e o QR de retirada serão incluídos no envio." : "Avise o responsável autorizado pela retirada. Este aviso não autoriza retirar a encomenda.",
      "Aviso enviado pelo InfinityCondo. Em caso de dúvida, procure a administração do condomínio."
    ];
    return [{ channel, text: lines.filter(Boolean).join("\n\n") }];
  }) : [];
  return <div className="ic-package-messaging">{showStatus && statusRows && <AvisoStatus notices={statusRows} />}{!hideButton && <button type="button" disabled={busy} onClick={prepare}>{icon}{busy ? "Aguarde…" : compact ? "Enviar aviso" : "Enviar aviso WhatsApp / e-mail"}</button>}
    {preview && <dialog ref={dialog} className="ic-message-dialog" aria-label="Conferir aviso de encomenda" onCancel={event => { if (busy) event.preventDefault(); else { setPreview(null); if (hideButton) onDone?.(null); } }}>
      <h2>Conferir aviso de encomenda</h2><p><strong>Apartamento:</strong> {preview.apartment}</p><p>{preview.type} · {preview.description || "Sem descrição"} · {preview.carrier || "Remetente não informado"}</p><p>Recebida: {new Date(preview.receivedAt).toLocaleString("pt-BR")}</p>
      <ul className="ic-notice-channels" aria-label="Situação dos canais">
        <li className={canais.whatsapp ? "ok" : "warn"}><span className="ic-notice-dot" aria-hidden="true" /><strong>WhatsApp:</strong> {canais.whatsappTexto}</li>
        <li className={canais.email ? "ok" : "warn"}><span className="ic-notice-dot" aria-hidden="true" /><strong>E-mail:</strong> {canais.emailTexto}</li>
      </ul>
      {!canais.whatsapp && !canais.email && <p role="alert">Nenhum canal disponível para esta unidade. Peça ao síndico para completar o cadastro do morador (e-mail ou autorização de WhatsApp).</p>}
      <label>Enviar por<select disabled={busy || (!canais.whatsapp && !canais.email)} value={mode} onChange={e => setMode(e.target.value)}><option value="BOTH" disabled={!canais.whatsapp || !canais.email}>WhatsApp + e-mail</option><option value="EMAIL" disabled={!canais.email}>Somente e-mail</option><option value="WHATSAPP" disabled={!canais.whatsapp}>Somente WhatsApp</option></select></label>
      {mode !== "WHATSAPP" && <label>Destinatário do e-mail<select disabled={busy} value={emailRecipient} onChange={e => setEmailRecipient(e.target.value)}><option value="">Nenhum e-mail selecionado</option>{selected.filter(r => r.email).map(r => <option key={r.key} value={r.key}>{r.name} · {r.email}{r.canPickup ? "" : " · somente aviso"}</option>)}</select></label>}
      {mode !== "EMAIL" && <label>Contato autorizado no WhatsApp<select disabled={busy} value={whatsappRecipient} onChange={e => setWhatsappRecipient(e.target.value)}><option value="">Nenhum telefone autorizado selecionado</option>{selected.filter(r => r.phone).map(r => <option key={r.key} value={r.key}>{r.name} · {r.phone}{r.canPickup ? "" : " · somente aviso"}</option>)}</select></label>}
      {((mode !== "WHATSAPP" && !emailRecipient) || (mode !== "EMAIL" && !whatsappRecipient)) && <p role="alert">Falta destinatário em um canal. Ao confirmar, esse canal terá falha registrada; o outro será tentado independentemente.</p>}
      <label>Recado da portaria (opcional)<textarea placeholder="Ex.: Sua encomenda está no armário 3 da portaria." rows={3} maxLength={400} value={observation} disabled={busy} onChange={e => setObservation(e.target.value)} /></label>
      <small>{observation.length}/400 caracteres</small>
      {previews.map(({channel, text}) => <div className="ic-message-preview" key={channel}>
        <strong>Prévia · {channel === "EMAIL" ? "E-mail" : "WhatsApp"}</strong>
        <p>{text}</p>
      </div>)}
      <details className="ic-message-preview">
        <summary>Tentativas desta encomenda ({history.length})</summary>
        <button type="button" className="ic-message-secondary" disabled={busy} onClick={refreshHistory}>Atualizar histórico</button>
        {historyError&&<p role="alert">{historyError}</p>}
        {message&&<p role="status">{message}</p>}
        {history.map(row=><div className="ic-message-preview" key={row.id}>
          <strong>{row.channel==="EMAIL"?"E-mail":"WhatsApp"} · {row.recipient}</strong>
          <p>{row.uncertain?"Resultado incerto · reenvio bloqueado":({FAILED:"Falha no envio",SENT:"Aceito pelo provedor",DELIVERED:"Entregue",PENDING:"Pendente",CANCELED:"Cancelado"})[row.status]}</p>
          {row.canCheck&&<button type="button" disabled={busy} onClick={()=>handleHistory(row,false)}>Conferir entrega</button>}
          {row.canRetry&&retryId!==row.id&&<button type="button" disabled={busy} onClick={()=>setRetryId(row.id)}>Reenviar somente este canal</button>}
          {row.canRetry&&retryId===row.id&&<div>
            <p>Você conferiu os dados? Deseja confirmar o reenvio somente deste canal? O código e o QR válidos serão preservados.</p>
            <button type="button" disabled={busy} onClick={()=>handleHistory(row,true)}>Confirmar reenvio</button>{" "}
            <button type="button" className="ic-message-secondary" disabled={busy} onClick={()=>setRetryId(null)}>Cancelar reenvio</button>
            {row.retryAfter&&new Date(row.retryAfter)>new Date()&&<small> Aguarde um minuto após a última tentativa antes de confirmar.</small>}
          </div>}
        </div>)}
      </details>
      <p>{preview.message}</p><p>A mensagem informa o condomínio, a unidade e os dados da encomenda. O QR e o código serão enviados apenas a destinatários autorizados à retirada.</p>
      <p><strong>Você conferiu os dados? Deseja confirmar o envio?</strong></p><div className="ic-message-actions"><button type="button" className="ic-message-secondary" disabled={busy} onClick={() => { setPreview(null); if (hideButton) onDone?.(null); }}>Cancelar</button><button type="button" disabled={busy || (mode === "EMAIL" ? !emailRecipient : mode === "WHATSAPP" ? !whatsappRecipient : !emailRecipient && !whatsappRecipient)} onClick={send}>{busy ? "Processando…" : "Confirmar envio"}</button></div>
    </dialog>}{message && <p role="status" aria-live="polite">{message}</p>}</div>;
}
