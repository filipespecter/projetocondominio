import { useEffect, useState } from "react";
import api from "../../Services/api.js";
import { confirmDialog, notify } from "../GlobalDialogs.jsx";

// Portaria: entrada de visitante com convite válido, mas sem o QR.
// Conferência do documento e motivo são obrigatórios; fica no histórico e na auditoria.

const dataHora = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "-");
const unidade = (a) => (a ? `${a.block} - ${a.number}` : "-");

export default function VisitaSemCodigoModal({ onClose, onCompleted }) {
  const [busca, setBusca] = useState("");
  const [convites, setConvites] = useState(null);
  const [escolhido, setEscolhido] = useState(null);
  const [motivo, setMotivo] = useState("");
  const [conferiu, setConferiu] = useState(false);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let ativo = true;
    const t = setTimeout(async () => {
      try {
        const r = await api.get(`/v1/visitors/invitations/pending?${new URLSearchParams({ q: busca.trim() })}`);
        if (ativo) setConvites(Array.isArray(r?.data) ? r.data : []);
      } catch (e) {
        if (ativo) {
          setConvites([]);
          notify(e?.message || "Não foi possível carregar os convites.", "error");
        }
      }
    }, 250);
    return () => {
      ativo = false;
      clearTimeout(t);
    };
  }, [busca]);

  useEffect(() => {
    const tecla = (e) => e.key === "Escape" && !salvando && onClose?.();
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onClose, salvando]);

  async function confirmar() {
    if (!escolhido) return;
    if (!conferiu) {
      notify("Confirme que conferiu o documento do visitante.", "error");
      return;
    }
    if (motivo.trim().length < 5) {
      notify("Descreva o motivo da entrada sem código (mínimo de 5 caracteres).", "error");
      return;
    }
    const ok = await confirmDialog(
      `Liberar a entrada SEM CÓDIGO de ${escolhido.name} para o apartamento ${unidade(escolhido.apartment)}?\n\nConvidado por: ${escolhido.responsibleResident?.name ?? "morador"}\nMotivo: ${motivo.trim()}\n\nA entrada fica registrada no histórico da portaria e no relatório do síndico.`,
      { title: "Entrada sem código", confirmText: "Sim, liberar entrada", cancelText: "Cancelar" }
    );
    if (!ok) return;
    setSalvando(true);
    try {
      await api.post(`/v1/visitors/invitations/${escolhido.id}/manual-entry`, { reason: motivo.trim(), documentChecked: true });
      notify(`Entrada de ${escolhido.name} registrada.`, "success");
      await onCompleted?.();
      onClose?.();
    } catch (e) {
      notify(e?.message || "Não foi possível liberar a entrada.", "error");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="ic-modal-overlay" style={s.fundo} role="dialog" aria-modal="true" aria-label="Entrada sem código">
      <div style={s.janela}>
        <header style={s.topo}>
          <div>
            <span style={s.selo}>📝 Sem código</span>
            <h2 style={s.titulo}>Entrada de visitante sem código</h2>
            <p style={s.sub}>Para visitante com convite válido que está sem o QR. Confira o documento antes de liberar.</p>
          </div>
          <button type="button" style={s.fechar} onClick={onClose} aria-label="Fechar">×</button>
        </header>

        {!escolhido ? (
          <>
            <input
              autoFocus
              style={s.input}
              placeholder="Buscar por nome, documento ou apartamento"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              aria-label="Buscar convite"
            />
            {!convites ? (
              <p style={s.vazio}>Carregando convites…</p>
            ) : !convites.length ? (
              <p style={s.vazio}>Nenhum convite válido encontrado.</p>
            ) : (
              <ul style={s.lista}>
                {convites.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      style={{ ...s.item, ...(c.disponivelAgora ? {} : s.itemOff) }}
                      disabled={!c.disponivelAgora}
                      onClick={() => setEscolhido(c)}
                    >
                      <strong>{c.name}</strong>
                      <span>
                        Apto {unidade(c.apartment)} · convidado por {c.responsibleResident?.name ?? "morador"}
                      </span>
                      <small>
                        {c.disponivelAgora ? `Válido até ${dataHora(c.validUntil)}` : `Começa em ${dataHora(c.validFrom)}`}
                      </small>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <div style={s.detalhe}>
            <div style={s.cartao}>
              <strong style={s.nome}>{escolhido.name}</strong>
              <span>Apartamento {unidade(escolhido.apartment)}</span>
              <span>Documento informado no convite: <b>{escolhido.document || "não informado"}</b></span>
              <span>Convidado por {escolhido.responsibleResident?.name ?? "morador"} · válido até {dataHora(escolhido.validUntil)}</span>
            </div>
            <label style={s.check}>
              <input type="checkbox" checked={conferiu} onChange={(e) => setConferiu(e.target.checked)} />
              Conferi o documento do visitante
            </label>
            <label style={s.rotulo}>
              Motivo da entrada sem código *
              <textarea
                style={{ ...s.input, minHeight: 70 }}
                maxLength={300}
                placeholder="Ex.: visitante sem celular; QR não abriu"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
              />
            </label>
            <div style={s.acoes}>
              <button type="button" style={s.sec} onClick={() => setEscolhido(null)} disabled={salvando}>Voltar</button>
              <button type="button" style={s.pri} onClick={confirmar} disabled={salvando}>
                {salvando ? "Liberando…" : "Liberar entrada sem código"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const s = {
  fundo: { position: "fixed", inset: 0, zIndex: 9999, background: "rgba(17,24,39,.62)", display: "grid", placeItems: "center", padding: 16 },
  janela: { width: "min(640px,100%)", maxHeight: "92vh", overflowY: "auto", background: "linear-gradient(180deg,#fff,#fbfaff)", border: "1px solid var(--ic-primary-border-soft)", borderRadius: 26, padding: 22, display: "grid", gap: 14, fontFamily: "Arial" },
  topo: { display: "flex", justifyContent: "space-between", gap: 14, alignItems: "flex-start" },
  selo: { display: "inline-block", background: "#fff4e5", color: "#9a5b00", padding: "6px 10px", borderRadius: 999, fontSize: 11, fontWeight: 900 },
  titulo: { margin: "10px 0 4px", color: "var(--ic-primary-deep)", fontSize: 22 },
  sub: { margin: 0, color: "#6b7280", fontSize: 14, lineHeight: 1.45 },
  fechar: { border: 0, background: "var(--ic-primary-soft)", color: "var(--ic-primary-dark)", width: 38, height: 38, borderRadius: 12, fontSize: 22, cursor: "pointer" },
  input: { width: "100%", boxSizing: "border-box", padding: "12px 14px", border: "1px solid var(--ic-primary-border-soft)", borderRadius: 14, fontSize: 14, fontFamily: "inherit" },
  vazio: { margin: 0, color: "#6b7280" },
  lista: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 },
  item: { width: "100%", textAlign: "left", display: "grid", gap: 3, padding: "12px 14px", border: "1px solid var(--ic-primary-border-soft)", borderRadius: 14, background: "#fff", cursor: "pointer", color: "#1f1235", fontSize: 13.5 },
  itemOff: { opacity: 0.55, cursor: "not-allowed" },
  detalhe: { display: "grid", gap: 12 },
  cartao: { display: "grid", gap: 4, padding: 14, borderRadius: 16, background: "var(--ic-primary-soft-3)", border: "1px solid var(--ic-primary-border-soft)", color: "#3f3552", fontSize: 14 },
  nome: { fontSize: 18, color: "var(--ic-primary-deep)" },
  check: { display: "flex", gap: 8, alignItems: "center", fontWeight: 800, color: "#1f1235" },
  rotulo: { display: "grid", gap: 6, fontWeight: 800, color: "var(--ic-primary-deep)" },
  acoes: { display: "flex", justifyContent: "flex-end", gap: 10, flexWrap: "wrap" },
  sec: { border: "1px solid var(--ic-primary-border-soft)", background: "#fff", color: "var(--ic-primary-dark)", borderRadius: 14, padding: "12px 16px", fontWeight: 800, cursor: "pointer" },
  pri: { border: 0, background: "linear-gradient(135deg,var(--ic-primary-dark),var(--ic-primary))", color: "#fff", borderRadius: 14, padding: "12px 18px", fontWeight: 800, cursor: "pointer" },
};
