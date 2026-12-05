import {useRouteFilters} from "../../utils/useRouteFilters.js";
import {Link} from "react-router-dom";
import { useEffect, useState } from "react";
import residentApi from "../../Services/residentApi.js";
import { mascaraTelefone } from "../../utils/mascaras.js";
import { rotuloUnidade } from "../../utils/unidade.js";
import { rotuloTipoMorador } from "../../utils/porteiro.js";
import { situacaoIdade } from "../../utils/idade.js";

function MoradoresPorteiro() {

  const [moradores, setMoradores] =
    useState([]);

  const [routeFilters,setRouteFilters] = useRouteFilters({q:"",status:"Todos"},"consulta_");
  const [consulta, setConsulta] = useState(routeFilters.q);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [busca, setBusca] =
    useState(routeFilters.q);

  const [filtroStatus, setFiltroStatus] =
    useState(routeFilters.status);
  useEffect(()=>setRouteFilters({q:consulta,status:filtroStatus}),[consulta,filtroStatus,setRouteFilters]);

  useEffect(() => {

    carregarMoradores();

  }, []);

  async function carregarMoradores() {
    setCarregando(true); setErro("");
    try {
      const data = await residentApi.directory();
      setMoradores(Array.isArray(data) ? data.map(r => ({...r, nome:r.user?.name || "", apartamento:r.apartment?.number || "", bloco:r.apartment?.block || "", telefone:r.user?.phone || "", email:r.user?.email || "", status:r.user?.status === "ACTIVE" ? "Ativo" : "Inativo", tipoMorador:rotuloTipoMorador(r.residentType), unidade:rotuloUnidade(r.apartment), perfilMorador:r.isPrimary ? "1º responsável" : r.isSecondary ? "2º responsável" : "Morador da unidade"})) : []);
    } catch (error) {
      console.error("Erro ao carregar moradores para a portaria:", error);
      setErro(error.message || "Não foi possível carregar moradores.");
    } finally { setCarregando(false); }
  }

  function obterStatus(status) {

    const ativo =
      status === "ativo" ||
      status === "Ativo" ||
      !status;

    if (ativo) {

      return {
        texto: "Ativo",
        fundo: "var(--ic-primary-soft)",
        cor: "var(--ic-primary)",
        icone: "●"
      };

    }

    return {
      texto: "Inativo",
      fundo: "#fee2e2",
      cor: "#dc2626",
      icone: "●"
    };

  }

  const moradoresFiltrados =
    moradores.filter((item) => {

      const normalizar = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
      const texto = normalizar(consulta);

      const correspondeBusca = [item.nome,item.apartamento,item.bloco,item.telefone,item.email].some(v=>normalizar(v).includes(texto));

      const statusAtual =
        obterStatus(item.status).texto;

      const correspondeStatus =
        filtroStatus === "Todos" ||
        statusAtual === filtroStatus;

      return (
        correspondeBusca &&
        correspondeStatus
      );

    });

  const totalAtivos =
    moradores.filter(
      (m) =>
        obterStatus(m.status).texto === "Ativo"
    ).length;

  const totalInativos =
    moradores.filter(
      (m) =>
        obterStatus(m.status).texto === "Inativo"
    ).length;
  const apartamentosVinculados =
    new Set(
      moradores
        .map((m) =>
          m.apartamento || m.apto
        )
        .filter(Boolean)
    ).size;

  return (

    <div style={styles.container}>

      {erro && <div role="alert">{erro} <button onClick={carregarMoradores}>Tentar novamente</button></div>}
      {carregando && <p role="status">Carregando moradores…</p>}
      {/* HERO */}

      <div style={styles.hero}>

        <div>

          <span style={styles.heroBadge}>
            👥 Consulta operacional
          </span>

          <h1 style={styles.title}>
            Moradores
          </h1>

          <p style={styles.subtitle}>
            Consulte os moradores cadastrados pelo síndico,
            visualize apartamentos, contatos e status de forma rápida.
          </p>

        </div>

        <div style={styles.heroPanel}>

          <p style={styles.heroLabel}>
            Base cadastrada
          </p>

          <h3 style={styles.heroNumber}>
            {moradores.length}
          </h3>

          <span style={styles.heroStatus}>
            Moradores no sistema
          </span>

        </div>

      </div>

      {/* CARDS */}

      <div className="ic-por-stats ic-por-stats-3" style={styles.cards}>

        <div style={styles.cardPrimary}>

          <div>

            <p style={styles.cardLabelLight}>
              Moradores ativos
            </p>

            <h2 style={styles.cardNumberLight}>
              {totalAtivos}
            </h2>

            <span style={styles.cardHintLight}>
              liberados no condomínio
            </span>

          </div>

          <div style={styles.cardIconLight}>
            👥
          </div>

        </div>

        <div style={styles.card}>

          <div style={styles.cardIconBlue}>
            🏢
          </div>

          <div>

            <p style={styles.cardLabel}>
              Apartamentos vinculados
            </p>

            <h2 style={styles.cardNumberBlue}>
              {apartamentosVinculados}
            </h2>

          </div>

        </div>

        <div style={styles.card}>

          <div style={styles.cardIconRed}>
            🚫
          </div>

          <div>

            <p style={styles.cardLabel}>
              Inativos
            </p>

            <h2 style={styles.cardNumberRed}>
              {totalInativos}
            </h2>

          </div>

        </div>

      </div>

      {/* CONSULTA */}

      <div style={styles.listCard}>

        <div style={styles.listHeader}>

          <div>

            <h2 style={styles.sectionTitle}>
              Consulta de moradores
            </h2>

            <p style={styles.sectionSubtitle}>
              O porteiro apenas consulta. Cadastros e alterações são feitos pelo síndico.
            </p>

          </div>

          <div style={styles.filters}>

            <input
              aria-label="Buscar morador" placeholder="Nome, apartamento, bloco ou telefone"
              value={busca}
              onKeyDown={e=>{if(e.key === "Enter"){e.preventDefault();setConsulta(busca);}}}
              onChange={(e) =>
                setBusca(e.target.value)
              }
              style={styles.search}
            />
            <button type="button" className="ic-action" style={{whiteSpace:"nowrap"}} onClick={()=>setConsulta(busca)}>Pesquisar</button>
            <button type="button" className="ic-action-secondary" style={{whiteSpace:"nowrap"}} onClick={()=>{setBusca("");setConsulta("");setFiltroStatus("Todos");}}>Limpar filtros</button>

            <select
              value={filtroStatus}
              onChange={(e) =>
                setFiltroStatus(e.target.value)
              }
              style={styles.filter}
            >

              <option>Todos</option>
              <option>Ativo</option>
              <option>Inativo</option>

            </select>

          </div>

        </div>

        {moradoresFiltrados.length === 0 ? (

          <div style={styles.empty}>

            <div style={styles.emptyIcon}>
              🔎
            </div>

            <h3 style={styles.emptyTitle}>
              Nenhum morador encontrado
            </h3>

            <p style={styles.emptyText}>
              Verifique os filtros ou confirme se o síndico já cadastrou moradores.
            </p>

          </div>

        ) : (

          <div style={styles.grid}>

            {moradoresFiltrados.map((item) => {

              const status =
                obterStatus(item.status);

              const apartamento =
                item.apartamento ||
                item.apto ||
                "-";

              return (

                <div
                  key={item.id}
                  style={styles.cardMorador}
                >

                  <div style={styles.cardTop}>

                    <div style={styles.avatar}>
                      {item.nome
                        ? item.nome.charAt(0).toUpperCase()
                        : "M"}
                    </div>

                    <span
                      style={{
                        ...styles.statusBadge,
                        background: status.fundo,
                        color: status.cor
                      }}
                    >
                      {status.icone} {status.texto}
                    </span>

                  </div>

                  <h3 style={styles.nome}>
                    <Link style={styles.nomeLink} to={`?${new URLSearchParams({...Object.fromEntries(new URLSearchParams(location.search)),registro:item.id,tipo:"Morador"})}`}>{item.nome || "Morador"}</Link>
                  </h3>
                  <p style={styles.unidadeLinha}>
                    🏠 {item.unidade || `Apto ${apartamento}`}
                  </p>
                  <div style={styles.infoGrid}>
                    <div style={styles.infoItem}>
                      <span style={styles.infoLabel}>Telefone</span>
                      <strong>{item.telefone ? mascaraTelefone(item.telefone) : "-"}</strong>
                    </div>
                    <div style={styles.infoItem}>
                      <span style={styles.infoLabel}>Tipo</span>
                      <strong>{item.tipoMorador || "Morador"}</strong>
                    </div>
                    <div style={styles.infoItem}>
                      <span style={styles.infoLabel}>Responsabilidade</span>
                      <strong>{item.perfilMorador}</strong>
                    </div>
                    <div style={styles.infoItem}>
                      <span style={styles.infoLabel}>Idade</span>
                      {(() => {
                        const situacao = situacaoIdade(item.birthDate);
                        if (!situacao) return <strong>-</strong>;
                        return (
                          <strong>
                            {situacao.texto}{" "}
                            <span style={situacao.menor ? styles.seloMenor : styles.seloMaior}>{situacao.rotulo}</span>
                          </strong>
                        );
                      })()}
                    </div>
                    <div style={{ ...styles.infoItem, minWidth: 0 }}>
                      <span style={styles.infoLabel}>E-mail</span>
                      <strong style={{ overflowWrap: "anywhere" }}>{item.email || "-"}</strong>
                    </div>
                  </div>

                </div>

              );

            })}

          </div>

        )}

      </div>

    </div>

  );

}

const styles = {
  seloMenor: { display: "inline-block", marginLeft: 6, padding: "2px 8px", borderRadius: 999, background: "#fff4e5", color: "#9a5b00", fontSize: 11, fontWeight: 900 },
  seloMaior: { display: "inline-block", marginLeft: 6, padding: "2px 8px", borderRadius: 999, background: "var(--ic-primary-soft, #f1e9ff)", color: "var(--ic-primary-dark, #5b21b6)", fontSize: 11, fontWeight: 900 },

  container: {
    width: "100%",
    fontFamily: "Arial",
    color: "#111827",
    position: "relative"
  },

  hero: {
    background:
      "linear-gradient(135deg,var(--ic-primary-deep),var(--ic-primary-strong),var(--ic-primary))",
    borderRadius: "30px",
    padding: "32px",
    color: "white",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "28px",
    marginBottom: "26px",
    boxShadow:
      "0 22px 55px rgb(var(--ic-primary-rgb) / 0.24), 0 0 38px rgb(var(--ic-primary-bright-rgb) / 0.12)",
    border: "1px solid rgba(255,255,255,0.18)"
  },

  heroBadge: {
    background: "rgba(255,255,255,0.14)",
    padding: "10px 14px",
    borderRadius: "999px",
    fontSize: "13px",
    fontWeight: "800",
    display: "inline-block",
    marginBottom: "15px"
  },

  title: {
    margin: 0,
    fontSize: "36px",
    letterSpacing: "-0.5px"
  },

  subtitle: {
    margin: "10px 0 0",
    color: "rgba(255,255,255,0.78)",
    maxWidth: "680px",
    lineHeight: "1.5"
  },

  heroPanel: {
    background: "rgba(255,255,255,0.12)",
    border: "1px solid rgba(255,255,255,0.14)",
    borderRadius: "24px",
    padding: "22px",
    minWidth: "230px",
    textAlign: "center",
    backdropFilter: "blur(12px)"
  },

  heroLabel: {
    margin: 0,
    color: "rgba(255,255,255,0.68)",
    fontSize: "13px"
  },

  heroNumber: {
    margin: "8px 0 12px",
    color: "white",
    fontSize: "38px"
  },

  heroStatus: {
    background: "var(--ic-primary-soft)",
    color: "var(--ic-primary)",
    padding: "8px 12px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "800"
  },

  cards: {
    display: "grid",
    gridTemplateColumns:
      "repeat(auto-fit,minmax(220px,1fr))",
    gap: "18px",
    marginBottom: "26px"
  },

  cardPrimary: {
    background:
      "linear-gradient(135deg,var(--ic-primary-strong),var(--ic-primary-light))",
    borderRadius: "24px",
    padding: "24px",
    color: "white",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    boxShadow:
      "0 14px 35px rgb(var(--ic-primary-rgb) / 0.18)"
  },

  card: {
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.08),transparent 34%), white",
    borderRadius: "24px",
    padding: "24px",
    display: "flex",
    alignItems: "center",
    gap: "18px",
    boxShadow:
      "0 16px 40px rgba(88,28,135,0.08)",
    border: "1px solid var(--ic-primary-soft-2)"
  },

  cardLabelLight: {
    margin: 0,
    color: "rgba(255,255,255,0.75)",
    fontSize: "14px"
  },

  cardNumberLight: {
    margin: "10px 0 2px",
    color: "white",
    fontSize: "38px"
  },

  cardHintLight: {
    color: "rgba(255,255,255,0.72)",
    fontSize: "13px"
  },

  cardIconLight: {
    width: "58px",
    height: "58px",
    borderRadius: "18px",
    background: "rgba(255,255,255,0.16)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "29px"
  },

  cardIconBlue: {
    width: "54px",
    height: "54px",
    borderRadius: "18px",
    background: "var(--ic-primary-soft-2)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "27px"
  },

  cardIconRed: {
    width: "54px",
    height: "54px",
    borderRadius: "18px",
    background: "#fee2e2",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "27px"
  },

  cardLabel: {
    margin: 0,
    color: "#6b7280",
    fontSize: "14px"
  },

  cardNumberBlue: {
    margin: "8px 0 0",
    color: "var(--ic-primary)",
    fontSize: "34px"
  },

  cardNumberRed: {
    margin: "8px 0 0",
    color: "#dc2626",
    fontSize: "34px"
  },

  listCard: {
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.08),transparent 34%), white",
    borderRadius: "28px",
    padding: "26px",
    boxShadow:
      "0 18px 45px rgba(88,28,135,0.09)",
    border: "1px solid var(--ic-primary-soft-2)"
  },

  listHeader: {
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "18px",
    marginBottom: "22px"
  },

  sectionTitle: {
    margin: 0,
    color: "var(--ic-primary-strong)",
    fontSize: "24px"
  },

  sectionSubtitle: {
    margin: "7px 0 0",
    color: "#6b7280",
    fontSize: "14px",
    lineHeight: "1.5"
  },

  filters: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "stretch",
    justifyContent: "flex-end",
    gap: "10px",
    flex: "1 1 420px",
    minWidth: 0
  },

  search: {
    padding: "13px 14px",
    borderRadius: "15px",
    border: "1px solid var(--ic-primary-border)",
    outline: "none",
    background: "#fbfaff",
    minWidth: 0,
    flex: "1 1 220px"
  },

  filter: {
    padding: "13px 14px",
    borderRadius: "15px",
    border: "1px solid var(--ic-primary-border)",
    outline: "none",
    background: "#fbfaff"
  },

  empty: {
    background: "#fbfaff",
    border: "1px dashed var(--ic-primary-border)",
    borderRadius: "22px",
    padding: "45px",
    textAlign: "center"
  },

  emptyIcon: {
    fontSize: "42px",
    marginBottom: "12px"
  },

  emptyTitle: {
    margin: 0,
    color: "#111827"
  },

  emptyText: {
    margin: "8px 0 0",
    color: "#6b7280"
  },

  grid: {
    display: "grid",
    gridTemplateColumns:
      "repeat(auto-fit,minmax(310px,1fr))",
    gap: "18px"
  },

  cardMorador: {
    background: "#fbfaff",
    border: "1px solid var(--ic-primary-border-soft)",
    borderRadius: "24px",
    padding: "22px",
    boxShadow:
      "0 10px 25px rgba(15,23,42,0.04)"
  },

  cardTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "16px"
  },

  avatar: {
    width: "56px",
    height: "56px",
    borderRadius: "20px",
    background:
      "linear-gradient(135deg,var(--ic-primary-strong),var(--ic-primary-light))",
    color: "white",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "24px",
    fontWeight: "900"
  },

  statusBadge: {
    padding: "8px 12px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "800"
  },

  nome: {
    margin: "0 0 4px",
    color: "#111827",
    fontSize: "21px"
  },

  nomeLink: {
    color: "inherit",
    textDecoration: "none"
  },

  unidadeLinha: {
    margin: "0 0 14px",
    color: "var(--ic-primary-strong)",
    fontWeight: "800",
    fontSize: "14px"
  },

  infoGrid: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "10px",
    marginBottom: "16px"
  },

  infoItem: {
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.08),transparent 34%), white",
    border: "1px solid var(--ic-primary-soft-2)",
    borderRadius: "16px",
    padding: "12px"
  },

  infoLabel: {
    display: "block",
    color: "#6b7280",
    fontSize: "12px",
    marginBottom: "5px"
  },

  noticeBox: {
    background: "var(--ic-primary-soft-3)",
    border: "1px solid var(--ic-primary-border-soft)",
    borderRadius: "16px",
    padding: "14px",
    color: "var(--ic-primary)",
    fontSize: "13px"
  },

  noticeBoxP: {
    margin: 0
  }

};

export default MoradoresPorteiro;