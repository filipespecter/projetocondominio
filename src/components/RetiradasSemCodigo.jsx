import { useEffect, useState } from "react";
import api from "../Services/api.js";

// Síndico: lista das encomendas retiradas sem código (opção 3), com o motivo.

const quemRetirou = { PRIMARY_RESIDENT: "Responsável", DEPENDENT_RESIDENT: "Morador da unidade", OTHER_PERSON: "Outra pessoa" };
const dataHora = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "-");

export default function RetiradasSemCodigo() {
  const [mes, setMes] = useState("");
  const [pagina, setPagina] = useState(1);
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let ativo = true;
    setErro("");
    api
      .get(`/v1/dashboard/operations/packages/manual-pickups?${new URLSearchParams({ page: pagina, ...(mes ? { month: mes } : {}) })}`)
      .then((r) => ativo && setDados(r.data))
      .catch((e) => ativo && setErro(e.message || "Não foi possível carregar as retiradas sem código."));
    return () => {
      ativo = false;
    };
  }, [mes, pagina]);

  const paginas = dados?.pages ?? 1;

  return (
    <section className="ic-nocode" aria-label="Retiradas sem código">
      <div className="ic-nocode-top">
        <div>
          <h2>Retiradas sem código</h2>
          <p>Encomendas baixadas pela opção 3, com quem retirou, quem deu baixa e o motivo.</p>
        </div>
        <label>
          Mês
          <input type="month" value={mes} onChange={(e) => { setMes(e.target.value); setPagina(1); }} />
        </label>
        {mes && <button type="button" onClick={() => { setMes(""); setPagina(1); }}>Todos os meses</button>}
      </div>
      {erro && <p className="ic-pkg-failed" role="alert">{erro}</p>}
      {!dados && !erro && <p className="ic-pkg-empty">Carregando…</p>}
      {dados && !dados.total && <p className="ic-pkg-empty">Nenhuma retirada sem código{mes ? " neste mês" : ""}.</p>}
      {dados?.items?.length > 0 && (
        <div className="ic-pkg-table-wrap">
          <table className="ic-pkg-table">
            <thead>
              <tr>
                <th>Retirada em</th>
                <th>Unidade</th>
                <th>Encomenda</th>
                <th>Retirado por</th>
                <th>Baixa feita por</th>
                <th>Motivo</th>
              </tr>
            </thead>
            <tbody>
              {dados.items.map((p) => (
                <tr key={p.id}>
                  <td data-label="Retirada em">{dataHora(p.deliveredAt)}</td>
                  <td data-label="Unidade">{p.apartment ? `${p.apartment.block} - ${p.apartment.number}` : "-"}</td>
                  <td data-label="Encomenda">
                    <strong>{p.description || p.type || "Encomenda"}</strong>
                    <small>{[p.carrier, p.trackingCode].filter(Boolean).join(" · ")}</small>
                  </td>
                  <td data-label="Retirado por">
                    {p.withdrawnBy || "-"}
                    <small>{quemRetirou[p.pickupPersonType] ?? ""}</small>
                  </td>
                  <td data-label="Baixa feita por">{p.deliveredBy?.name || "-"}</td>
                  <td data-label="Motivo">{p.pickupReason || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {paginas > 1 && (
        <nav className="ic-pkg-pagination" aria-label="Páginas">
          <button type="button" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>‹ Anterior</button>
          <span>Página {pagina} de {paginas}</span>
          <button type="button" disabled={pagina >= paginas} onClick={() => setPagina(pagina + 1)}>Próxima ›</button>
        </nav>
      )}
    </section>
  );
}
