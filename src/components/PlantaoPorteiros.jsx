import { useEffect, useMemo, useState } from "react";
import api from "../Services/api.js";
import "../styles/plantaoPorteiros.css";

// Histórico do plantão dos porteiros (síndico): filtra por porteiro, período e
// tipo de ação, mostra o resumo do plantão e a linha do tempo das ações, e
// exporta tudo em Excel.

const GRUPOS = {
  PACKAGE: { texto: "Encomendas", icone: "📦" },
  VISITOR: { texto: "Visitantes e prestadores", icone: "🚪" },
  OCCURRENCE: { texto: "Ocorrências", icone: "📝" },
  SHIFT_HANDOVER: { texto: "Passagem de serviço", icone: "🔁" },
  COMMUNICATION: { texto: "Avisos ao morador", icone: "✉️" },
  AUTH: { texto: "Acessos ao sistema", icone: "🔑" },
  OTHER: { texto: "Outras ações", icone: "•" },
};

const ACOES = {
  CREATE: "Registro",
  UPDATE: "Atualização",
  STATUS_CHANGE: "Mudança de situação",
  DELETE: "Exclusão",
  LOGIN: "Entrou no sistema",
  PICKUP_NO_CODE: "Retirada sem código",
  ENTRY_NO_CODE: "Entrada sem código",
  SEND_REQUEST: "Aviso enviado",
  SEND_FAILED: "Aviso não enviado",
  DELIVER: "Retirada",
  AUTHORIZE: "Autorização",
  EXIT: "Saída",
};

const PERIODOS = [
  ["hoje", "Hoje", 0],
  ["ontem", "Ontem", 1],
  ["7d", "7 dias", 6],
  ["30d", "30 dias", 29],
];

const diaLocal = (d) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};
const somaDias = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return diaLocal(d); };
const intervalo = (chave) => {
  if (chave === "ontem") return { from: somaDias(1), to: somaDias(1) };
  const p = PERIODOS.find(([k]) => k === chave);
  return { from: somaDias(p ? p[2] : 6), to: somaDias(0) };
};
const hora = (iso) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const dataHora = (iso) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const tituloDia = (dia) => {
  if (dia === somaDias(0)) return "Hoje";
  if (dia === somaDias(1)) return "Ontem";
  const [y, m, d] = dia.split("-").map(Number);
  const t = new Date(y, m - 1, d).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const dataBR = (dia) => dia.split("-").reverse().join("/");
const iniciais = (nome) => String(nome || "?").trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("") || "?";
const textoAcao = (e) => (e.noCode ? (e.group === "VISITOR" ? "Entrada sem código" : "Retirada sem código") : ACOES[e.action] || e.actionLabel || e.action);

export default function PlantaoPorteiros() {
  const [porteiros, setPorteiros] = useState([]);
  const [operatorId, setOperatorId] = useState("");
  const [periodo, setPeriodo] = useState("7d");
  const [datas, setDatas] = useState(intervalo("7d"));
  const [grupo, setGrupo] = useState("");
  const [page, setPage] = useState(1);
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [exportando, setExportando] = useState(false);

  useEffect(() => {
    api.get("/v1/dashboard/operations/shift-log/doormen")
      .then((r) => setPorteiros(r.data?.items || []))
      .catch(() => setPorteiros([]));
  }, []);

  const params = useMemo(() => {
    const q = new URLSearchParams({ from: datas.from, to: datas.to });
    if (operatorId) q.set("operatorId", operatorId);
    if (grupo) q.set("group", grupo);
    return q;
  }, [datas, operatorId, grupo]);

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    api.get(`/v1/dashboard/operations/shift-log?${params}&page=${page}`)
      .then((r) => { if (ativo) { setDados(r.data); setErro(""); } })
      .catch((e) => { if (ativo) setErro(e.payload?.message || e.message || "Não foi possível carregar o histórico."); })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [params, page]);

  function escolherPeriodo(chave) { setPeriodo(chave); setDatas(intervalo(chave)); setPage(1); }
  function mudarData(campo, valor) { if (!valor) return; setPeriodo("custom"); setDatas((d) => ({ ...d, [campo]: valor })); setPage(1); }

  const porDia = useMemo(() => {
    const mapa = new Map();
    for (const e of dados?.items || []) {
      const dia = diaLocal(e.createdAt);
      if (!mapa.has(dia)) mapa.set(dia, []);
      mapa.get(dia).push(e);
    }
    return [...mapa.entries()];
  }, [dados]);

  const nomePorteiro = porteiros.find((p) => p.id === operatorId)?.name;
  const resumo = dados?.summary;

  async function exportar() {
    setExportando(true); setErro("");
    try {
      const r = await api.get(`/v1/dashboard/operations/shift-log?${params}&all=true`);
      const d = r.data;
      const { default: ExcelJS } = await import("exceljs");
      const wb = new ExcelJS.Workbook();
      wb.creator = "InfinityCondo";
      const res = wb.addWorksheet("Resumo");
      res.columns = [{ width: 34 }, { width: 46 }];
      res.addRows([
        ["Histórico do plantão dos porteiros"], [],
        ["Período", `${dataBR(d.from)} a ${dataBR(d.to)}`],
        ["Porteiro", nomePorteiro || "Todos os porteiros"],
        ["Tipo de ação", grupo ? GRUPOS[grupo].texto : "Todas"],
        ["Total de ações no período", d.summary.total],
        ...Object.entries(GRUPOS).map(([k, g]) => [g.texto, d.summary[k] || 0]),
        ["Retiradas/entradas sem código", d.summary.noCode],
        [], ["Por porteiro", "Ações · primeira e última"],
        ...d.operators.map((o) => [o.name, `${o.total} · ${dataHora(o.first)} até ${dataHora(o.last)}`]),
        [], ["Gerado em", new Date().toLocaleString("pt-BR")],
      ]);
      res.getRow(1).font = { bold: true, size: 14 };
      if (d.truncated) res.addRow(["Atenção", "Mais de 5.000 ações: a planilha traz as 5.000 mais recentes. Reduza o período."]);
      const ws = wb.addWorksheet("Ações");
      ws.columns = [
        { header: "Data", key: "data", width: 12 }, { header: "Hora", key: "hora", width: 8 },
        { header: "Porteiro", key: "porteiro", width: 26 }, { header: "Tipo", key: "tipo", width: 24 },
        { header: "Ação", key: "acao", width: 22 }, { header: "Sem código", key: "sem", width: 11 },
        { header: "Detalhes", key: "det", width: 90 },
      ];
      for (const e of d.items) {
        ws.addRow({ data: new Date(e.createdAt).toLocaleDateString("pt-BR"), hora: hora(e.createdAt), porteiro: e.userName, tipo: GRUPOS[e.group]?.texto || e.module, acao: textoAcao(e), sem: e.noCode ? "Sim" : "", det: e.details || "" });
      }
      ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
      ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF5B21B6" } };
      ws.views = [{ state: "frozen", ySplit: 1 }];
      ws.autoFilter = { from: "A1", to: "G1" };
      const buffer = await wb.xlsx.writeBuffer();
      const url = URL.createObjectURL(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const a = document.createElement("a");
      const quem = nomePorteiro ? `-${nomePorteiro.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}` : "";
      a.href = url; a.download = `plantao-porteiros${quem}-${d.from}-a-${d.to}.xlsx`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e) {
      setErro(e.payload?.message || e.message || "Não foi possível exportar.");
    } finally {
      setExportando(false);
    }
  }

  return (
    <section className="ic-plt" aria-label="Histórico do plantão dos porteiros">
      <header className="ic-plt-head">
        <div>
          <h3>Histórico do plantão</h3>
          <p>Veja o que cada porteiro fez, com data e hora, em qualquer período de até 92 dias.</p>
        </div>
        <button type="button" className="ic-plt-export" onClick={exportar} disabled={exportando || !dados?.total}>
          {exportando ? "Gerando planilha…" : "⬇ Exportar Excel"}
        </button>
      </header>

      <div className="ic-plt-filtros">
        <label className="ic-plt-campo">Porteiro
          <select value={operatorId} onChange={(e) => { setOperatorId(e.target.value); setPage(1); }}>
            <option value="">Todos os porteiros</option>
            {porteiros.map((p) => <option key={p.id} value={p.id}>{p.name}{p.status && p.status !== "ACTIVE" ? " (inativo)" : ""}</option>)}
          </select>
        </label>
        <div className="ic-plt-campo">Período
          <div className="ic-plt-chips" role="group" aria-label="Período rápido">
            {PERIODOS.map(([k, t]) => <button key={k} type="button" aria-pressed={periodo === k} onClick={() => escolherPeriodo(k)}>{t}</button>)}
          </div>
        </div>
        <label className="ic-plt-campo">De<input type="date" value={datas.from} max={datas.to} onChange={(e) => mudarData("from", e.target.value)} /></label>
        <label className="ic-plt-campo">Até<input type="date" value={datas.to} min={datas.from} max={somaDias(0)} onChange={(e) => mudarData("to", e.target.value)} /></label>
        <label className="ic-plt-campo">Tipo de ação
          <select value={grupo} onChange={(e) => { setGrupo(e.target.value); setPage(1); }}>
            <option value="">Todas</option>
            {Object.entries(GRUPOS).map(([k, g]) => <option key={k} value={k}>{g.texto}</option>)}
          </select>
        </label>
      </div>

      {erro && <p className="ic-plt-erro" role="alert">{erro}</p>}

      {resumo && (
        <div className="ic-plt-resumo">
          <div className="ic-plt-kpi destaque"><strong>{resumo.total}</strong><span>ações no período</span></div>
          <div className="ic-plt-kpi"><strong>{resumo.PACKAGE}</strong><span>encomendas</span></div>
          <div className="ic-plt-kpi"><strong>{resumo.VISITOR}</strong><span>visitantes e prestadores</span></div>
          <div className="ic-plt-kpi"><strong>{resumo.OCCURRENCE}</strong><span>ocorrências</span></div>
          <div className={`ic-plt-kpi ${resumo.noCode ? "alerta" : ""}`}><strong>{resumo.noCode}</strong><span>sem código</span></div>
        </div>
      )}

      {dados?.operators?.length > 0 && !operatorId && (
        <div className="ic-plt-operadores">
          {dados.operators.map((o) => (
            <button key={o.id} type="button" className="ic-plt-op" onClick={() => { setOperatorId(o.id); setPage(1); }} title={`Ver só ${o.name}`}>
              <span className="ic-plt-avatar" aria-hidden="true">{iniciais(o.name)}</span>
              <span><strong>{o.name}</strong><small>{o.total} ações · {hora(o.first)} {diaLocal(o.first) !== diaLocal(o.last) ? `(${new Date(o.first).toLocaleDateString("pt-BR")})` : ""} até {hora(o.last)} {diaLocal(o.first) !== diaLocal(o.last) ? `(${new Date(o.last).toLocaleDateString("pt-BR")})` : ""}</small></span>
            </button>
          ))}
        </div>
      )}
      {operatorId && <p className="ic-plt-filtrando">Mostrando só <strong>{nomePorteiro}</strong> · <button type="button" onClick={() => { setOperatorId(""); setPage(1); }}>ver todos</button></p>}

      {carregando && !dados && <p className="ic-plt-vazio">Carregando histórico…</p>}
      {dados && !dados.total && <p className="ic-plt-vazio">Nenhuma ação registrada neste período{nomePorteiro ? ` para ${nomePorteiro}` : ""}.</p>}

      {porDia.map(([dia, eventos]) => (
        <div key={dia} className="ic-plt-dia">
          <h4>{tituloDia(dia)} <span>{dataBR(dia)} · {eventos.length} {eventos.length === 1 ? "ação" : "ações"}</span></h4>
          <ol className="ic-plt-linha">
            {eventos.map((e) => {
              const g = GRUPOS[e.group] || GRUPOS.OTHER;
              return (
                <li key={e.id} className={`ic-plt-item ${e.noCode ? "alerta" : ""} ${e.group === "AUTH" ? "login" : ""}`}>
                  <time dateTime={e.createdAt}>{hora(e.createdAt)}</time>
                  <span className="ic-plt-ponto" aria-hidden="true">{g.icone}</span>
                  <div className="ic-plt-corpo">
                    <div className="ic-plt-linha1">
                      <strong>{e.userName}</strong>
                      <span className="ic-plt-tag">{g.texto}</span>
                      <span className={`ic-plt-tag acao ${e.noCode ? "alerta" : ""}`}>{textoAcao(e)}</span>
                    </div>
                    {e.details && <p>{e.details}</p>}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      ))}

      {dados?.pages > 1 && (
        <div className="ic-plt-paginas">
          <button type="button" disabled={page <= 1 || carregando} onClick={() => setPage((p) => p - 1)}>Anterior</button>
          <span>Página {page} de {dados.pages} · {dados.total} ações</span>
          <button type="button" disabled={page >= dados.pages || carregando} onClick={() => setPage((p) => p + 1)}>Próxima</button>
        </div>
      )}
    </section>
  );
}
