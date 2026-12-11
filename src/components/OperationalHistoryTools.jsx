import { useEffect, useState } from "react";
import api from "../Services/api.js";
import "./OperationalReview.css";

// Acompanhamento da portaria (síndico): filtros do mês e histórico dos
// operadores. Retiradas/entradas "sem código" aparecem destacadas e podem ser
// filtradas.

const ACOES = {
  CREATE: { texto: "Cadastro", tom: "neutro" },
  UPDATE: { texto: "Atualização", tom: "neutro" },
  DELETE: { texto: "Exclusão", tom: "perigo" },
  DELIVER: { texto: "Retirada", tom: "ok" },
  AUTHORIZE: { texto: "Autorização", tom: "ok" },
  EXIT: { texto: "Saída", tom: "neutro" },
  STATUS_CHANGE: { texto: "Mudança de situação", tom: "neutro" },
  PICKUP_NO_CODE: { texto: "Retirada sem código", tom: "alerta" },
  ENTRY_NO_CODE: { texto: "Entrada sem código", tom: "alerta" },
};

const iniciais = (nome) =>
  String(nome || "?")
    .trim()
    .split(/[\s.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("") || "?";

const dataHora = (iso) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default function OperationalHistoryTools({ kind, month, onMonth, page, onPage, total, error, updatedAt, showPagination = true }) {
  const [events, setEvents] = useState(null);
  const [eventsOpen, setEventsOpen] = useState(false);
  const [eventsPage, setEventsPage] = useState(1);
  const [eventError, setEventError] = useState("");
  const [filtro, setFiltro] = useState("all");
  const semCodigoTexto = kind === "packages" ? "Retiradas sem código" : "Entradas sem código";

  useEffect(() => {
    if (!eventsOpen) return undefined;
    let active = true;
    let running = false;
    async function load() {
      if (running || document.hidden) return;
      running = true;
      try {
        const r = await api.get(`/v1/dashboard/operations/${kind}/events?page=${eventsPage}${filtro === "noCode" ? "&filter=noCode" : ""}`);
        if (active) {
          setEvents(r.data);
          setEventError("");
        }
      } catch (e) {
        if (active) setEventError(e.message);
      } finally {
        running = false;
      }
    }
    load();
    const timer = setInterval(load, 10000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [kind, eventsOpen, eventsPage, filtro]);

  const paginas = events ? Math.max(1, Math.ceil((events.total || 0) / 25)) : 1;

  return (
    <section className="ic-operation-tools" aria-label="Acompanhamento da portaria">
      <div className="ic-op-head">
        <strong>Acompanhamento da portaria</strong>
        <small>
          {month ? "Inclui registros arquivados do mês" : "Pendências e registros não arquivados"} · Atualização automática a cada 10 s
          {updatedAt ? ` · ${new Date(updatedAt).toLocaleTimeString("pt-BR")}` : ""}
        </small>
      </div>
      <div className="ic-op-controls">
        <label>
          Histórico por mês
          <input aria-label="Histórico por mês" type="month" value={month} onChange={(e) => { onMonth(e.target.value); onPage(1); }} />
        </label>
        <button type="button" onClick={() => { onMonth(""); onPage(1); }}>Operação atual</button>
        {showPagination && (
          <div className="ic-op-pages">
            <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>Anterior</button>
            <span>Página {page} · {total} registros</span>
            <button type="button" disabled={page * 50 >= total} onClick={() => onPage(page + 1)}>Próxima</button>
          </div>
        )}
        <button type="button" className="ic-op-toggle" aria-expanded={eventsOpen} onClick={() => setEventsOpen(!eventsOpen)}>
          {eventsOpen ? "Fechar histórico dos operadores" : "Histórico dos operadores"}
        </button>
      </div>

      {eventsOpen && (
        <div className="ic-op-history">
          <div className="ic-op-filters" role="group" aria-label="Filtrar histórico">
            <button type="button" aria-pressed={filtro === "all"} onClick={() => { setFiltro("all"); setEventsPage(1); }}>
              Todas as ações
            </button>
            <button type="button" className="ic-op-filter-alert" aria-pressed={filtro === "noCode"} onClick={() => { setFiltro("noCode"); setEventsPage(1); }}>
              {semCodigoTexto}
              {typeof events?.totalNoCode === "number" && <em>{events.totalNoCode}</em>}
            </button>
          </div>
          {eventError && <p className="ic-review-error" role="alert">{eventError}</p>}
          {!events && !eventError && <p className="ic-op-empty">Carregando histórico…</p>}
          {events && !events.total && (
            <p className="ic-op-empty">{filtro === "noCode" ? "Nenhum registro sem código." : "Nenhuma movimentação registrada."}</p>
          )}
          {events?.items?.length > 0 && (
            <ul className="ic-op-list">
              {events.items.map((e) => {
                const acao = ACOES[e.action] ?? { texto: e.actionLabel || e.action, tom: "neutro" };
                return (
                  <li key={e.id} className={acao.tom === "alerta" ? "ic-op-item ic-op-item-alert" : "ic-op-item"}>
                    <span className="ic-op-avatar" aria-hidden="true">{iniciais(e.userName)}</span>
                    <div className="ic-op-body">
                      <div className="ic-op-line">
                        <strong>{e.userName || "Não identificado"}</strong>
                        <span className={`ic-op-chip ic-op-chip-${acao.tom}`}>{acao.texto}</span>
                        <time dateTime={e.createdAt}>{dataHora(e.createdAt)}</time>
                      </div>
                      <p>{e.details}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {events?.total > 25 && (
            <div className="ic-op-pages">
              <button type="button" disabled={eventsPage <= 1} onClick={() => setEventsPage((p) => p - 1)}>Anterior</button>
              <span>Página {eventsPage} de {paginas}</span>
              <button type="button" disabled={eventsPage >= paginas} onClick={() => setEventsPage((p) => p + 1)}>Próxima</button>
            </div>
          )}
        </div>
      )}
      {error && <p className="ic-review-error" role="alert">{error} Os dados exibidos podem estar desatualizados.</p>}
    </section>
  );
}
