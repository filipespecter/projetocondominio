import { useEffect, useRef, useState } from "react";
import exportApi from "../Services/exportApi.js";
import { notify } from "./GlobalDialogs.jsx";
import "../styles/exportacaoDados.css";

// Exportar dados por período: o síndico escolhe o período e o que quer,
// e baixa uma planilha Excel com o que foi cadastrado, alterado ou excluído
// nesse período (uma aba por tipo).

const PERIODOS_PADRAO = [
  { id: "24h", nome: "Últimas 24 horas" },
  { id: "3d", nome: "Últimos 3 dias" },
  { id: "7d", nome: "Última semana" },
  { id: "30d", nome: "Último mês" },
  { id: "90d", nome: "Último trimestre" },
  { id: "180d", nome: "Últimos 6 meses" },
  { id: "tudo", nome: "Todo o histórico (backup completo)" },
];
const ROTULO_CURTO = { "24h": "24 horas", "3d": "3 dias", "7d": "1 semana", "30d": "1 mês", "90d": "3 meses", "180d": "6 meses", tudo: "backup completo" };

const MODULOS_PADRAO = [
  { id: "apartamentos", nome: "Apartamentos" },
  { id: "contatos", nome: "Contatos dos apartamentos" },
  { id: "moradores", nome: "Moradores" },
  { id: "porteiros", nome: "Porteiros" },
  { id: "areasComuns", nome: "Áreas comuns" },
  { id: "reservas", nome: "Reservas" },
  { id: "avisos", nome: "Avisos e assembleias" },
  { id: "fornecedores", nome: "Fornecedores" },
  { id: "contratos", nome: "Contratos" },
  { id: "encomendas", nome: "Encomendas" },
  { id: "visitantes", nome: "Visitantes" },
  { id: "ocorrencias", nome: "Ocorrências" },
  { id: "prestadores", nome: "Prestadores de serviço" },
  { id: "ativos", nome: "Ativos e patrimônio" },
  { id: "despesas", nome: "Despesas" },
];

const qtd = (n, singular, plural) => `${n} ${n === 1 ? singular : plural}`;
export const nomeArquivoSeguro = (texto) =>
  String(texto || "condominio")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase()
    .slice(0, 40);

export async function montarPlanilha(dados) {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  wb.creator = "InfinityCondo";
  wb.created = new Date();
  const roxo = "FF5B21B6";

  const resumo = wb.addWorksheet("Resumo");
  resumo.columns = [{ width: 34 }, { width: 46 }];
  resumo.addRow(["Exportação de dados — InfinityCondo"]).font = { bold: true, size: 14, color: { argb: roxo } };
  resumo.addRow([]);
  [
    ["Condomínio", dados.condominio],
    ["Período", `${dados.periodo.nome} (${dados.desde} até ${dados.ate})`],
    ["Gerado por", dados.geradoPor],
    ["Total de registros", dados.total],
  ].forEach((l) => {
    const r = resumo.addRow(l);
    r.getCell(1).font = { bold: true };
  });
  resumo.addRow([]);
  const cab = resumo.addRow(["Tipo de dado", "Registros"]);
  cab.font = { bold: true, color: { argb: "FFFFFFFF" } };
  cab.eachCell((c) => (c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: roxo } }));
  dados.abas.forEach((a) => resumo.addRow([a.nome, a.linhas.length]));
  resumo.addRow([]);
  resumo.addRow([dados.periodo?.id === "tudo" ? "Backup completo: todos os registros do condomínio, ativos e excluídos. A coluna \"Movimento\" indica a situação." : "Entram os registros cadastrados, alterados ou excluídos no período. A coluna \"Movimento\" de cada aba indica qual foi."]).font = { italic: true, color: { argb: "FF6B6079" } };
  if (dados.cortado) resumo.addRow([dados.periodo?.id === "tudo" ? "Atenção: alguma aba passou do limite de linhas e foi cortada. Fale com a Central antes de apagar os dados." : "Atenção: alguma aba passou de 20.000 linhas e foi cortada. Escolha um período menor."]).font = { bold: true, color: { argb: "FFB42318" } };

  for (const aba of dados.abas) {
    const ws = wb.addWorksheet(aba.nome.slice(0, 31), { views: [{ state: "frozen", ySplit: 1 }] });
    const topo = ws.addRow(aba.colunas);
    topo.font = { bold: true, color: { argb: "FFFFFFFF" } };
    topo.eachCell((c) => (c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: roxo } }));
    if (aba.linhas.length) ws.addRows(aba.linhas);
    else ws.addRow(["Nenhum registro no período."]);
    aba.colunas.forEach((nome, i) => {
      const col = ws.getColumn(i + 1);
      const maior = Math.max(nome.length, ...aba.linhas.slice(0, 500).map((l) => String(l[i] ?? "").length));
      col.width = Math.min(60, Math.max(10, maior + 2));
      if (nome.startsWith("Valor")) col.numFmt = '"R$" #,##0.00';
    });
    if (aba.linhas.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: aba.colunas.length } };
  }
  return wb.xlsx.writeBuffer();
}

export function baixar(buffer, nome) {
  const url = URL.createObjectURL(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export default function ExportacaoDados({ habilitado }) {
  const [periodos, setPeriodos] = useState(PERIODOS_PADRAO);
  const [modulos, setModulos] = useState(MODULOS_PADRAO);
  const [periodo, setPeriodo] = useState("7d");
  const [marcados, setMarcados] = useState(MODULOS_PADRAO.map((m) => m.id));
  const [contagem, setContagem] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [erro, setErro] = useState("");
  const pedido = useRef(0);

  useEffect(() => {
    if (!habilitado) return;
    exportApi
      .opcoes()
      .then((o) => {
        if (Array.isArray(o?.periodos) && o.periodos.length) setPeriodos(o.periodos);
        if (Array.isArray(o?.modulos) && o.modulos.length) setModulos(o.modulos);
      })
      .catch(() => {});
  }, [habilitado]);

  const chave = marcados.join(",");
  useEffect(() => {
    if (!habilitado) return undefined;
    if (!marcados.length) {
      setContagem(null);
      return undefined;
    }
    const meu = ++pedido.current;
    const t = setTimeout(async () => {
      setCarregando(true);
      setErro("");
      try {
        const r = await exportApi.contagens({ periodo, modulos: marcados });
        if (meu === pedido.current) setContagem(r);
      } catch (e) {
        if (meu === pedido.current) {
          setContagem(null);
          setErro(e?.payload?.message || e?.message || "Não foi possível consultar os dados do período.");
        }
      } finally {
        if (meu === pedido.current) setCarregando(false);
      }
    }, 250);
    return () => clearTimeout(t);
    // marcados entra pela chave
  }, [habilitado, periodo, chave]);

  const total = contagem?.total ?? 0;
  const nomePeriodo = periodos.find((p) => p.id === periodo)?.nome ?? "";

  function alternar(id) {
    setMarcados((atual) => (atual.includes(id) ? atual.filter((m) => m !== id) : modulos.map((m) => m.id).filter((m) => m === id || atual.includes(m))));
  }

  async function exportar() {
    if (!total || exportando) return;
    setExportando(true);
    try {
      const dados = await exportApi.exportar({ periodo, modulos: marcados });
      const buffer = await montarPlanilha(dados);
      const hoje = new Date().toLocaleDateString("sv-SE");
      baixar(buffer, `dados-${nomeArquivoSeguro(dados.condominio)}-${ROTULO_CURTO[periodo]?.replace(" ", "") ?? periodo}-${hoje}.xlsx`);
      notify(`Planilha gerada com ${qtd(dados.total, "registro", "registros")}.`, "success");
    } catch (e) {
      notify(e?.payload?.message || e?.message || "Não foi possível exportar os dados.", "error");
    } finally {
      setExportando(false);
    }
  }

  if (!habilitado) {
    return (
      <div className="ic-exp">
        <div className="ic-exp-card">
          <header>
            <span className="ic-exp-etiqueta">Exportar dados</span>
            <h3>Exportar dados por período</h3>
            <p>Somente o síndico mestre pode exportar os dados do condomínio.</p>
          </header>
        </div>
      </div>
    );
  }

  return (
    <div className="ic-exp">
      <div className="ic-exp-card">
        <header>
          <span className="ic-exp-etiqueta">Exportar dados</span>
          <h3>Exportar dados por período</h3>
          <p>
            Escolha o período e o que você quer exportar. A planilha Excel traz tudo o que foi cadastrado, alterado ou
            excluído nesse período, com uma aba para cada tipo de dado.
          </p>
        </header>

        <div className="ic-exp-bloco">
          <strong>1. Período</strong>
          <div className="ic-exp-periodos" role="radiogroup" aria-label="Período">
            {periodos.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={periodo === p.id}
                className={periodo === p.id ? "ic-exp-periodo ic-exp-periodo-on" : "ic-exp-periodo"}
                onClick={() => setPeriodo(p.id)}
                title={p.nome}
              >
                {ROTULO_CURTO[p.id] ?? p.nome}
              </button>
            ))}
          </div>
        </div>

        <div className="ic-exp-bloco">
          <div className="ic-exp-bloco-topo">
            <strong>2. O que exportar</strong>
            <button type="button" className="ic-exp-link" onClick={() => setMarcados(marcados.length === modulos.length ? [] : modulos.map((m) => m.id))}>
              {marcados.length === modulos.length ? "Desmarcar todos" : "Marcar todos"}
            </button>
          </div>
          <div className="ic-exp-modulos">
            {modulos.map((m) => {
              const on = marcados.includes(m.id);
              const n = contagem?.modulos?.find((x) => x.id === m.id)?.total;
              return (
                <label key={m.id} className={on ? "ic-exp-modulo ic-exp-modulo-on" : "ic-exp-modulo"}>
                  <input type="checkbox" checked={on} onChange={() => alternar(m.id)} />
                  <span>{m.nome}</span>
                  {on && typeof n === "number" && <em className={n ? "ic-exp-em-on" : ""}>{n}</em>}
                </label>
              );
            })}
          </div>
        </div>

        <div className="ic-exp-rodape">
          <p className={erro ? "ic-exp-erro" : total ? "ic-exp-total" : "ic-exp-vazio"} aria-live="polite">
            {!marcados.length
              ? "Marque pelo menos um tipo de dado."
              : erro
                ? erro
                : carregando && !contagem
                  ? "Consultando o período…"
                  : total
                    ? `${qtd(total, "registro", "registros")} no período (${nomePeriodo.toLowerCase()}).`
                    : `Nenhum registro desses tipos no período (${nomePeriodo.toLowerCase()}).`}
          </p>
          <button type="button" className="ic-exp-botao" disabled={!total || exportando || carregando} onClick={exportar}>
            {exportando ? "Gerando planilha…" : "Exportar dados (Excel)"}
          </button>
        </div>
      </div>
    </div>
  );
}
