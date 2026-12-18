import { useEffect, useState } from "react";
import api from "../../Services/api.js";
import occurrenceApi from "../../Services/occurrenceApi.js";
import { rotuloTurno } from "../../utils/porteiro.js";
import "../../styles/infinityModules.css";
import "../../styles/acervo.css";
export default function LivroPlantao() {
  const [entries, setEntries] = useState([]),
    [notes, setNotes] = useState([]),
    [error, setError] = useState(""),
    [time, setTime] = useState(""),
    [term, setTerm] = useState(""),
    [date, setDate] = useState(""),
    [page, setPage] = useState(1),
    [limit, setLimit] = useState(20);
  useEffect(() => {
    let live = true,
      busy = false;
    async function read() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const [list, hand] = await Promise.all([
          occurrenceApi.list(),
          api.get("/v1/handovers?page=" + page),
        ]);
        if (live) {
          setEntries(list.filter((row) => row.origin === "DOORMAN"));
          setNotes(hand.data);
          setTime(new Date().toLocaleTimeString("pt-BR"));
          setError("");
        }
      } catch {
        if (live)
          setError(
            "Falha ao atualizar. Os registros exibidos podem estar desatualizados.",
          );
      } finally {
        busy = false;
      }
    }
    read();
    const timer = setInterval(read, 10000);
    document.addEventListener("visibilitychange", read);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", read);
    };
  }, [page]);
  const rows = entries.filter(
    (x) =>
      (!date || String(x.dutyDate || x.createdAt).slice(0, 10) === date) &&
      [
        x.title,
        x.description,
        x.createdBy?.name,
        x.category,
        x.apartment?.number,
        rotuloTurno(x.shift),
      ]
        .join(" ")
        .toLowerCase()
        .includes(term.toLowerCase()),
  );
  return (
    <div className="icm-page">
      <section className="icm-hero">
        <div>
          <span className="icm-kicker">PORTARIA</span>
          <h1>Livro de ocorrências</h1>
          <p>
            Somente leitura ·{" "}
            {time ? "Atualizado às " + time : "Consultando registros…"}
          </p>
        </div>
      </section>
      {error && <p role="alert">{error}</p>}
      <section className="icm-card acervo">
        <h2>Passagem de serviço</h2>
        {notes.map((n) => (
          <details key={n.id}>
            <summary style={{ gridTemplateColumns: "minmax(0,1fr) auto 14px" }}>
              <strong>{n.title}</strong>
              <span>{n.resolvedAt ? "Resolvida" : "Pendente"}</span>
            </summary>
            <p>
              {n.createdBy?.name} ·{" "}
              {new Date(n.createdAt).toLocaleString("pt-BR")}
            </p>
            <p style={{ whiteSpace: "pre-wrap" }}>{n.notes}</p>
          </details>
        ))}
        {time && !notes.length && <p>Nenhuma passagem nesta página.</p>}
        <div className="acervo-bar">
          <button disabled={page === 1} onClick={() => setPage(page - 1)}>
            Anterior
          </button>
          {page}
          <button
            disabled={notes.length < 30}
            onClick={() => setPage(page + 1)}
          >
            Próxima
          </button>
        </div>
      </section>
      <section className="icm-card acervo">
        <h2>Diário da portaria</h2>
        <div className="acervo-bar">
          <input
            aria-label="Pesquisar registros"
            type="search"
            placeholder="Porteiro, turno ou texto"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
          <input
            aria-label="Data do plantão"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        {rows.slice(0, limit).map((x) => (
          <article
            key={x.id}
            style={{ borderTop: "1px solid #e6e2ef", paddingBlock: 14 }}
          >
            <strong>{x.title}</strong>
            <p>
              {x.createdBy?.name} · {rotuloTurno(x.shift)} ·{" "}
              {new Date(x.createdAt).toLocaleString("pt-BR")}
            </p>
            {x.dutyDate && (
              <small>
                Plantão de{" "}
                {String(x.dutyDate).slice(0, 10).split("-").reverse().join("/")}
              </small>
            )}
            <p style={{ whiteSpace: "pre-wrap" }}>{x.description}</p>
            {x.resolution && <p>{x.resolution}</p>}
          </article>
        ))}
        {time && !rows.length && <p>Nenhuma anotação encontrada.</p>}
        {rows.length > limit && (
          <button onClick={() => setLimit(limit + 20)}>Ver mais</button>
        )}
      </section>
    </div>
  );
}
