import { useEffect, useState } from "react";
import operationalRecordApi from "../Services/operationalRecordApi.js";
import { confirmDialog, notify } from "./GlobalDialogs.jsx";

/**
 * Controle operacional COMPESA / Poço (28/12/2026).
 * Quem preenche diariamente é a portaria (modo "porteiro"): formulário + histórico; o porteiro
 * corrige só os próprios registros enquanto o plantão está aberto.
 * O síndico (modo "sindico") acompanha o histórico e pode corrigir ou excluir.
 */
const vazio = { data: "", horario: "", porteiro: "", leituraAnterior: "", leituraAtual: "", consumo: "", poco: "Desligado", observacao: "" };
const hoje = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Recife" });
const agora = () => new Date().toLocaleTimeString("pt-BR", { timeZone: "America/Recife", hour: "2-digit", minute: "2-digit" });
function mapOperational(o) {
  return { id: o.id, data: String(o.recordDate ?? "").slice(0, 10), horario: o.recordTime ?? "", porteiro: o.responsibleName ?? "", leituraAnterior: o.previousReading ?? "", leituraAtual: o.currentReading ?? "", consumo: o.consumption ?? "", poco: o.wellStatus ?? "Desligado", observacao: o.notes ?? "", podeEditar: Boolean(o.canEdit) };
}
function formatarData(data) { if (!data) return "-"; const p = data.split("-"); return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : data; }
function calcularConsumoManual(a, b) { if (a === "" || b === "") return ""; const x = Number(a), y = Number(b); if (!Number.isFinite(x) || !Number.isFinite(y) || y < x) return ""; return String(y - x); }

export default function RegistrosOperacionais({ modo = "porteiro", nomeResponsavel = "" }) {
  const novoVazio = () => ({ ...vazio, data: hoje(), horario: agora(), porteiro: modo === "porteiro" ? nomeResponsavel : "" });
  const [operacional, setOperacional] = useState([]);
  const [novoOperacional, setNovoOperacional] = useState(novoVazio);
  const [editandoId, setEditandoId] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const mostrarFormulario = modo === "porteiro" || Boolean(editandoId);

  async function carregar() {
    try { setOperacional(((await operationalRecordApi.list()) ?? []).map(mapOperational)); }
    catch (e) { notify(e?.message ?? "Não foi possível carregar os registros.", "error"); }
  }
  useEffect(() => { carregar(); }, []);
  useEffect(() => { if (modo === "porteiro" && nomeResponsavel && !editandoId) setNovoOperacional((p) => (p.porteiro ? p : { ...p, porteiro: nomeResponsavel })); }, [nomeResponsavel, modo, editandoId]);

  function atualizarOperacional(campo, valor) {
    setNovoOperacional((prev) => { const next = { ...prev, [campo]: valor }; next.consumo = calcularConsumoManual(campo === "leituraAnterior" ? valor : next.leituraAnterior, campo === "leituraAtual" ? valor : next.leituraAtual); return next; });
  }
  function editar(o) {
    setEditandoId(o.id);
    setNovoOperacional({ data: o.data, horario: o.horario, porteiro: o.porteiro, leituraAnterior: String(o.leituraAnterior ?? ""), leituraAtual: String(o.leituraAtual ?? ""), consumo: String(o.consumo ?? ""), poco: o.poco, observacao: o.observacao ?? "" });
    setTimeout(() => document.getElementById("ic-operacional-form")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  }
  function cancelarEdicao() { setEditandoId(null); setNovoOperacional(novoVazio()); }
  async function salvarOperacional() {
    if (!novoOperacional.data || !novoOperacional.horario || !novoOperacional.porteiro) { notify("Preencha data, horário e porteiro responsável.", "error"); return; }
    const payload = { recordDate: novoOperacional.data, recordTime: novoOperacional.horario, responsibleName: novoOperacional.porteiro, previousReading: novoOperacional.leituraAnterior === "" ? null : Number(novoOperacional.leituraAnterior), currentReading: novoOperacional.leituraAtual === "" ? null : Number(novoOperacional.leituraAtual), consumption: novoOperacional.consumo === "" ? null : Number(novoOperacional.consumo), wellStatus: novoOperacional.poco, notes: novoOperacional.observacao || null };
    setSalvando(true);
    try {
      if (editandoId) await operationalRecordApi.update(editandoId, payload); else await operationalRecordApi.create(payload);
      notify(editandoId ? "Registro corrigido." : "Controle operacional registrado.", "success");
      setEditandoId(null); setNovoOperacional(novoVazio()); await carregar();
    } catch (e) { notify(e?.message ?? "Não foi possível salvar o registro.", "error"); }
    finally { setSalvando(false); }
  }
  async function excluirOperacional(id) {
    if (!await confirmDialog("Deseja excluir este registro operacional?")) return;
    try { await operationalRecordApi.remove(id); await carregar(); } catch (e) { notify(e?.message ?? "Não foi possível excluir o registro.", "error"); }
  }
  const ultimoRegistroOperacional = operacional[0];

  return (
        <section style={styles.operationalPanel} className="ic-operacional">
          <div style={styles.operationalHeader}>
            <div>
              <span style={styles.operationalBadge}>
                💧 Controle técnico
              </span>

              <h2 style={styles.operationalTitle}>
                COMPESA / Poço
              </h2>
            </div>

            <div style={styles.operationalResume}>
              <div style={styles.yellowMetric}>
                <span>Registros: </span>
                <strong>{operacional.length}</strong>
              </div>

              <div style={styles.yellowMetric}>
                <span>Último consumo: </span>
                <strong>
                  {ultimoRegistroOperacional?.consumo || "0"} m³
                </strong>
              </div>

              <div style={styles.yellowMetric}>
                <span>Poço: </span>
                <strong>
                  {ultimoRegistroOperacional?.poco || "Sem registro"}
                </strong>
              </div>
            </div>
          </div>

          {mostrarFormulario && (
          <div id="ic-operacional-form">
          <div style={styles.operationalFormCard}>
            <div style={styles.operationalSectionTitle}>
              <span>01</span>
              {editandoId ? "Corrigir registro" : "Dados do registro"}
            </div>

            <div style={styles.operationalGrid}>
              <div style={styles.formRow}>
                <label style={styles.label}>Data</label>

                <input
                  type="date"
                  value={novoOperacional.data}
                  onChange={(e) =>
                    atualizarOperacional("data", e.target.value)
                  }
                  style={styles.input}
                />
              </div>

              <div style={styles.formRow}>
                <label style={styles.label}>Horário</label>

                <input
                  type="time"
                  value={novoOperacional.horario}
                  onChange={(e) =>
                    atualizarOperacional("horario", e.target.value)
                  }
                  style={styles.input}
                />
              </div>

              <div style={styles.formRow}>
                <label style={styles.label}>Porteiro responsável</label>

                <input
                  placeholder="Nome do porteiro"
                  value={novoOperacional.porteiro}
                  onChange={(e) =>
                    atualizarOperacional("porteiro", e.target.value)
                  }
                  style={styles.input}
                />
              </div>

              <div style={styles.formRow}>
                <label style={styles.label}>Poço</label>

                <select
                  value={novoOperacional.poco}
                  onChange={(e) =>
                    atualizarOperacional("poco", e.target.value)
                  }
                  style={styles.input}
                >
                  <option>Ligado</option>
                  <option>Desligado</option>
                </select>
              </div>
            </div>

            <div style={styles.operationalSectionTitle}>
              <span>02</span>
              Leitura e consumo
            </div>

            <div style={styles.readingGrid}>
              <div style={styles.readingBox}>
                <label style={styles.yellowLabel}>
                  Leitura anterior
                </label>

                <input
                  type="number"
                  placeholder="Ex: 1200"
                  value={novoOperacional.leituraAnterior}
                  onChange={(e) =>
                    atualizarOperacional("leituraAnterior", e.target.value)
                  }
                  style={styles.yellowInput}
                />
              </div>

              <div style={styles.readingBox}>
                <label style={styles.yellowLabel}>
                  Leitura atual
                </label>

                <input
                  type="number"
                  placeholder="Ex: 1230"
                  value={novoOperacional.leituraAtual}
                  onChange={(e) =>
                    atualizarOperacional("leituraAtual", e.target.value)
                  }
                  style={styles.yellowInput}
                />
              </div>

              <div style={styles.consumptionBox}>
                <span>Consumo calculado</span>

                <strong>
                  {novoOperacional.consumo || "0"} m³
                </strong>
              </div>
            </div>

            <div style={styles.formRowFull}>
              <label style={styles.label}>Observações</label>

              <textarea
                placeholder="Observações operacionais"
                value={novoOperacional.observacao}
                onChange={(e) =>
                  atualizarOperacional("observacao", e.target.value)
                }
                style={styles.textarea}
              />
            </div>

            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button
                type="button"
                style={{ ...styles.saveOperationalButton, margin: 0 }}
                onClick={salvarOperacional}
                disabled={salvando}
              >
                {salvando ? "Salvando..." : editandoId ? "Salvar correção" : "Salvar controle operacional"}
              </button>
              {editandoId && (
                <button type="button" style={{ ...styles.deleteOperationalButton, margin: 0 }} onClick={cancelarEdicao}>
                  Cancelar correção
                </button>
              )}
            </div>
          </div>

          </div>
          )}

          <div style={styles.operationalHistory}>
            <div style={styles.panelHeader}>
              <div>
                <span style={styles.panelLabel}>
                  Histórico operacional
                </span>

                <h2 style={styles.panelTitle}>
                  Registros COMPESA / Poço
                </h2>
              </div>

              <span style={styles.resultBadgeYellow}>
                {operacional.length} registro(s)
              </span>
            </div>

            {operacional.length === 0 ? (
              <div style={styles.emptyYellow}>
                <div style={styles.emptyIcon}>💧</div>

                <h3 style={styles.emptyTitle}>
                  Nenhum registro operacional
                </h3>

                <p style={styles.emptyText}>
                    {modo === "sindico" ? "Os registros são feitos pela portaria, no menu Operacional / COMPESA." : "Registre leituras para acompanhar consumo, poço e controle técnico."}
                </p>
              </div>
            ) : (
              <div style={styles.operationalList}>
                {operacional.map((o) => (
                  <article key={o.id} style={styles.operationalCard}>
                    <div style={styles.operationalIcon}>
                      💧
                    </div>

                    <div style={styles.operationalInfo}>
                      <div style={styles.operationalCardTop}>
                        <div>
                          <h3 style={styles.operationalCardTitle}>
                            {formatarData(o.data)} às {o.horario || "-"}
                          </h3>

                          <p style={styles.operationalText}>
                            Porteiro: <strong>{o.porteiro || "-"}</strong>
                          </p>
                        </div>

                        <span style={styles.pocoBadge}>
                          {o.poco}
                        </span>
                      </div>

                      <div style={styles.meterGrid}>
                        <div style={styles.meterItem}>
                          <span>Anterior: </span>
                          <strong>{o.leituraAnterior || "-"}</strong>
                        </div>

                        <div style={styles.meterItem}>
                          <span>Atual: </span>
                          <strong>{o.leituraAtual || "-"}</strong>
                        </div>

                        <div style={styles.meterItemYellow}>
                          <span>Consumo: </span>
                          <strong>{o.consumo || "0"} m³</strong>
                        </div>
                      </div>

                      {o.observacao && (
                        <p style={styles.observation}>
                          {o.observacao}
                        </p>
                      )}

                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                        {(modo === "sindico" || o.podeEditar) && (
                          <button type="button" style={{ ...styles.deleteOperationalButton, margin: 0, background: "#f5f0ff", color: "#5b21b6", border: "1px solid #ddd0f3" }} onClick={() => editar(o)}>
                            Corrigir
                          </button>
                        )}
                        {modo === "sindico" && (
                          <button type="button" style={{ ...styles.deleteOperationalButton, margin: 0 }} onClick={() => excluirOperacional(o.id)}>
                            Excluir registro
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
  );
}

const styles = {
  consumptionBox: {
    background: "linear-gradient(135deg,#facc15,#fef3c7)",
    border: "1px solid #eab308",
    color: "#713f12",
    borderRadius: "20px",
    padding: "14px",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center"
  },
  deleteOperationalButton: {
    marginTop: "12px",
    background: "#fee2e2",
    color: "#dc2626",
    border: "none",
    padding: "10px 12px",
    borderRadius: "13px",
    cursor: "pointer",
    fontWeight: "900"
  },
  emptyIcon: {
    fontSize: "44px",
    marginBottom: "12px"
  },
  emptyText: {
    margin: "8px 0 18px",
    color: "#6b7280"
  },
  emptyTitle: {
    margin: 0,
    color: "#111827"
  },
  emptyYellow: {
    background: "#fffbeb",
    border: "1px dashed #fde68a",
    borderRadius: "26px",
    padding: "48px",
    textAlign: "center"
  },
  formRow: {
    display: "flex",
    flexDirection: "column",
    gap: "7px"
  },
  formRowFull: {
    gridColumn: "1 / -1",
    display: "flex",
    flexDirection: "column",
    gap: "7px"
  },
  input: {
    padding: "15px",
    borderRadius: "16px",
    border: "1px solid var(--ic-primary-border)",
    outline: "none",
    fontSize: "14px",
    background: "white"
  },
  label: {
    color: "#374151",
    fontSize: "13px",
    fontWeight: "900"
  },
  meterGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(120px,1fr))",
    gap: "8px",
    marginTop: "10px"
  },
  meterItem: {
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.10),transparent 34%), white",
    border: "1px solid var(--ic-primary-border-soft)",
    borderRadius: "14px",
    padding: "10px"
  },
  meterItemYellow: {
    background: "#fffbeb",
    border: "1px solid #fde68a",
    color: "#92400e",
    borderRadius: "14px",
    padding: "10px"
  },
  observation: {
    marginTop: "10px",
    background: "#fffbeb",
    border: "1px solid #fde68a",
    color: "#92400e",
    padding: "10px",
    borderRadius: "14px"
  },
  operationalBadge: {
    background: "#fef3c7",
    color: "#92400e",
    border: "1px solid #fde68a",
    padding: "7px 11px",
    borderRadius: "999px",
    fontSize: "11px",
    fontWeight: "900"
  },
  operationalCard: {
    display: "flex",
    gap: "14px",
    background: "linear-gradient(180deg,#ffffff,#fbfaff)",
    border: "1px solid #fde68a",
    borderRadius: "24px",
    padding: "18px"
  },
  operationalCardTitle: {
    margin: 0,
    color: "#111827"
  },
  operationalCardTop: {
    display: "flex",
    justifyContent: "space-between",
    gap: "12px",
    alignItems: "flex-start"
  },
  operationalFormCard: {
    background: "#fbfaff",
    border: "1px solid var(--ic-primary-border-soft)",
    borderRadius: "28px",
    padding: "24px",
    marginBottom: "24px"
  },
  operationalGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))",
    gap: "15px",
    marginBottom: "22px"
  },
  operationalHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "20px",
    marginBottom: "24px",
    flexWrap: "wrap"
  },
  operationalHistory: {
    background: "#ffffff",
    border: "1px solid var(--ic-primary-border-soft)",
    borderRadius: "28px",
    padding: "24px"
  },
  operationalIcon: {
    width: "58px",
    height: "58px",
    borderRadius: "20px",
    background: "linear-gradient(135deg,#facc15,#92400e)",
    color: "white",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "27px"
  },
  operationalInfo: {
    flex: 1
  },
  operationalList: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(360px,1fr))",
    gap: "14px"
  },
  operationalPanel: {
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.10),transparent 34%), white",
    border: "1px solid var(--ic-primary-border-soft)",
    borderRadius: "34px",
    padding: "28px",
    boxShadow: "0 18px 55px rgba(88,28,135,0.09)"
  },
  operationalResume: {
    display: "flex",
    gap: "12px",
    flexWrap: "wrap"
  },
  operationalSectionTitle: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    color: "var(--ic-primary-deep)",
    fontWeight: "900",
    marginBottom: "16px",
    marginTop: "8px"
  },
  operationalText: {
    margin: "6px 0",
    color: "#6b7280"
  },
  operationalTitle: {
    margin: "12px 0 0",
    color: "var(--ic-primary-deep)",
    fontSize: "30px"
  },
  panelHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: "24px"
  },
  panelLabel: {
    background: "var(--ic-primary-soft)",
    color: "var(--ic-primary)",
    padding: "7px 11px",
    borderRadius: "999px",
    fontSize: "11px",
    fontWeight: "900"
  },
  panelTitle: {
    margin: "12px 0 0",
    color: "var(--ic-primary-deep)",
    fontSize: "28px"
  },
  pocoBadge: {
    background: "#fef3c7",
    color: "#92400e",
    border: "1px solid #fde68a",
    padding: "7px 11px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "900"
  },
  readingBox: {
    background: "#fffbeb",
    border: "1px solid #fde68a",
    borderRadius: "20px",
    padding: "14px"
  },
  readingGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))",
    gap: "15px",
    marginBottom: "20px"
  },
  resultBadgeYellow: {
    background: "#fef3c7",
    color: "#92400e",
    border: "1px solid #fde68a",
    padding: "9px 13px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "900"
  },
  saveOperationalButton: {
    width: "100%",
    marginTop: "18px",
    background:
      "linear-gradient(135deg,#92400e,#facc15)",
    color: "white",
    border: "none",
    padding: "14px",
    borderRadius: "17px",
    cursor: "pointer",
    fontWeight: "900"
  },
  textarea: {
    minHeight: "100px",
    resize: "vertical",
    padding: "15px",
    borderRadius: "16px",
    border: "1px solid var(--ic-primary-border)",
    outline: "none",
    fontSize: "14px",
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.10),transparent 34%), white",
    fontFamily: "Arial"
  },
  yellowInput: {
    width: "100%",
    padding: "14px",
    borderRadius: "14px",
    border: "1px solid #facc15",
    outline: "none",
    fontSize: "14px",
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.10),transparent 34%), white",
    boxSizing: "border-box"
  },
  yellowLabel: {
    display: "block",
    color: "#92400e",
    fontSize: "13px",
    fontWeight: "900",
    marginBottom: "8px"
  },
  yellowMetric: {
    minWidth: "135px",
    background: "#fffbeb",
    border: "1px solid #fde68a",
    color: "#92400e",
    padding: "14px",
    borderRadius: "18px"
  },
};
