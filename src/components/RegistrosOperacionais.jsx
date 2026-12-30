import { useEffect, useState } from "react";
import operationalRecordApi from "../Services/operationalRecordApi.js";
import { confirmDialog, notify } from "./GlobalDialogs.jsx";
import "./RegistrosOperacionais.css";

/**
 * Controle operacional COMPESA / Poço (28/12/2026).
 * Quem preenche diariamente é a portaria (modo "porteiro"): formulário + histórico; o porteiro
 * corrige só os próprios registros enquanto o plantão está aberto.
 * O síndico (modo "sindico") acompanha o histórico e pode corrigir ou excluir.
 * 30/12/2026: o porteiro também exclui os próprios registros do plantão aberto (lançamento errado).
 * Layout e cores iguais nas duas telas (RegistrosOperacionais.css, escopo .ic-operacional).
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
    if (!await confirmDialog("Deseja excluir este registro da COMPESA / Poço? Ele sai da lista e a exclusão fica na auditoria.")) return;
    try { await operationalRecordApi.remove(id); if (editandoId === id) cancelarEdicao(); notify("Registro excluído.", "success"); await carregar(); } catch (e) { notify(e?.message ?? "Não foi possível excluir o registro.", "error"); }
  }
  const ultimoRegistroOperacional = operacional[0];
  const campo = (rotulo, el, cls = "") => (<label className={`ic-cps-field ${cls}`}><span>{rotulo}</span>{el}</label>);

  return (
    <section className="ic-operacional">
      <header className="ic-cps-head">
        <div>
          <span className="ic-cps-chip">💧 Controle técnico</span>
          <h2 className="ic-cps-title">COMPESA / Poço</h2>
        </div>
        <div className="ic-cps-resumo">
          <div className="ic-cps-metric"><span>Registros</span><strong>{operacional.length}</strong></div>
          <div className="ic-cps-metric"><span>Último consumo</span><strong>{ultimoRegistroOperacional?.consumo || "0"} m³</strong></div>
          <div className="ic-cps-metric"><span>Poço</span><strong>{ultimoRegistroOperacional?.poco || "Sem registro"}</strong></div>
        </div>
      </header>

      {mostrarFormulario && (
        <div id="ic-operacional-form" className="ic-cps-box ic-cps-form">
          <div className="ic-cps-secao"><span>01</span>{editandoId ? "Corrigir registro" : "Dados do registro"}</div>
          <div className="ic-cps-grid">
            {campo("Data", <input type="date" value={novoOperacional.data} onChange={(e) => atualizarOperacional("data", e.target.value)} />)}
            {campo("Horário", <input type="time" value={novoOperacional.horario} onChange={(e) => atualizarOperacional("horario", e.target.value)} />)}
            {campo("Porteiro responsável", <input placeholder="Nome do porteiro" value={novoOperacional.porteiro} onChange={(e) => atualizarOperacional("porteiro", e.target.value)} />)}
            {campo("Poço", <select value={novoOperacional.poco} onChange={(e) => atualizarOperacional("poco", e.target.value)}><option>Ligado</option><option>Desligado</option></select>)}
          </div>

          <div className="ic-cps-secao"><span>02</span>Leitura e consumo</div>
          <div className="ic-cps-grid ic-cps-grid-3">
            {campo("Leitura anterior", <input type="number" placeholder="Ex: 1200" value={novoOperacional.leituraAnterior} onChange={(e) => atualizarOperacional("leituraAnterior", e.target.value)} />, "ic-cps-field-agua")}
            {campo("Leitura atual", <input type="number" placeholder="Ex: 1230" value={novoOperacional.leituraAtual} onChange={(e) => atualizarOperacional("leituraAtual", e.target.value)} />, "ic-cps-field-agua")}
            <div className="ic-cps-consumo"><span>Consumo calculado</span><strong>{novoOperacional.consumo || "0"} m³</strong></div>
          </div>

          {campo("Observações", <textarea placeholder="Observações operacionais" value={novoOperacional.observacao} onChange={(e) => atualizarOperacional("observacao", e.target.value)} />, "ic-cps-field-full")}

          <div className="ic-cps-form-acoes">
            <button type="button" className="ic-cps-btn ic-cps-btn-salvar" onClick={salvarOperacional} disabled={salvando}>
              {salvando ? "Salvando..." : editandoId ? "Salvar correção" : "Salvar controle operacional"}
            </button>
            {editandoId && (<button type="button" className="ic-cps-btn ic-cps-btn-neutro" onClick={cancelarEdicao}>Cancelar correção</button>)}
          </div>
        </div>
      )}

      <div className="ic-cps-box">
        <div className="ic-cps-hist-head">
          <div>
            <span className="ic-cps-chip">Histórico operacional</span>
            <h2 className="ic-cps-subtitle">Registros COMPESA / Poço</h2>
          </div>
          <span className="ic-cps-chip ic-cps-chip-forte">{operacional.length} registro(s)</span>
        </div>

        {operacional.length === 0 ? (
          <div className="ic-cps-vazio">
            <div className="ic-cps-vazio-icone">💧</div>
            <h3>Nenhum registro operacional</h3>
            <p>{modo === "sindico" ? "Os registros são feitos pela portaria, no menu Operacional / COMPESA." : "Registre leituras para acompanhar consumo, poço e controle técnico."}</p>
          </div>
        ) : (
          <div className="ic-cps-lista">
            {operacional.map((o) => {
              const pode = modo === "sindico" || o.podeEditar;
              return (
                <article key={o.id} className="ic-cps-card">
                  <div className="ic-cps-card-top">
                    <div className="ic-cps-icone" aria-hidden="true">💧</div>
                    <div className="ic-cps-card-id">
                      <h3>{formatarData(o.data)} às {o.horario || "-"}</h3>
                      <p>Porteiro: <strong>{o.porteiro || "-"}</strong></p>
                    </div>
                    <span className={`ic-cps-poco ${o.poco === "Ligado" ? "ic-cps-poco-ligado" : ""}`}>{o.poco}</span>
                  </div>
                  <div className="ic-cps-leituras">
                    <div><span>Anterior</span><strong>{o.leituraAnterior || "-"}</strong></div>
                    <div><span>Atual</span><strong>{o.leituraAtual || "-"}</strong></div>
                    <div className="ic-cps-leitura-consumo"><span>Consumo</span><strong>{o.consumo || "0"} m³</strong></div>
                  </div>
                  {o.observacao && <p className="ic-cps-obs">{o.observacao}</p>}
                  {pode && (
                    <div className="ic-cps-card-acoes">
                      <button type="button" className="ic-cps-btn ic-cps-btn-corrigir" onClick={() => editar(o)}>Corrigir</button>
                      <button type="button" className="ic-cps-btn ic-cps-btn-excluir" onClick={() => excluirOperacional(o.id)}>Excluir registro</button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
