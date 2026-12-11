import { useEffect, useState } from "react";
import dashboardApi from "../../Services/dashboardApi.js";
import { dataHora, rotuloTurno } from "../../utils/porteiro.js";
import { rotuloUnidade } from "../../utils/unidade.js";

function DashboardPorteiro() {
  const [dados, setDados] = useState({ visitantes: 0, encomendas: 0, moradores: 0, esperadas: 0, ocorrencias: 0, ocorrenciasResolvidas: 0, visitantesDentro: 0, moradoresPrincipais: 0, dependentes: 0 });
  const [movimentacoes, setMovimentacoes] = useState([]);
  const [porteiro, setPorteiro] = useState(null);

  useEffect(() => { carregarDashboard(); }, []);

  async function carregarDashboard() {
    try {
      const { dashboard, residents, packages, occurrences, me } = await dashboardApi.doorman();
      const usuario = me?.user ?? me ?? null;
      setPorteiro(usuario ? {
        nome: usuario.name ?? usuario.nome ?? "Porteiro",
        turno: rotuloTurno(usuario.doorman?.shift),
      } : null);
      const indicators = dashboard?.indicators || {};
      const moradores = Array.isArray(residents) ? residents : [];
      const encomendas = Array.isArray(packages) ? packages : [];
      const ocorrenciasLista = Array.isArray(occurrences) ? occurrences : [];
      const esperadas = encomendas.filter((e) => String(e.status || "").toUpperCase() === "EXPECTED").length;
      const resolvidas = ocorrenciasLista.filter((o) => String(o.status || "").toUpperCase() === "RESOLVED").length;
      const ativas = ocorrenciasLista.filter((o) => !["RESOLVED", "CANCELED"].includes(String(o.status || "").toUpperCase())).length;
      const principais = moradores.filter((m) => Boolean(m.isPrimary ?? m.moradorPrincipal)).length;
      setDados({
        visitantes: Number(indicators.visitorsWaiting || 0) + Number(indicators.visitorsAuthorized || 0) + Number(indicators.visitorsInside || 0),
        visitantesDentro: Number(indicators.visitorsInside || 0),
        encomendas: Number(indicators.packagesPending || 0),
        moradores: moradores.length,
        moradoresPrincipais: principais,
        dependentes: Math.max(0, moradores.length - principais),
        esperadas, ocorrencias: ativas, ocorrenciasResolvidas: resolvidas
      });
      // Monta um texto legível para cada movimentação (antes aparecia só "- • Sistema").
      const unidade = (item) => rotuloUnidade(item?.apartment) || "";
      const STATUS_VISITANTE = { WAITING: "aguardando autorização", AUTHORIZED: "autorizado", INSIDE: "entrou", EXITED: "saiu", DENIED: "recusado", CANCELED: "cancelado" };
      const recentes = [
        ...(dashboard?.recentVisitors || []).map((v) => ({
          id: `v-${v.id}`,
          tipo: "visitante",
          mensagem: `Visitante ${v.name ?? ""}${STATUS_VISITANTE[v.status] ? ` ${STATUS_VISITANTE[v.status]}` : ""}`.trim(),
          detalhe: unidade(v),
          quando: v.exitedAt ?? v.enteredAt ?? v.updatedAt ?? v.createdAt,
        })),
        ...(dashboard?.recentPackages || []).map((e) => ({
          id: `e-${e.id}`,
          tipo: e.status === "DELIVERED" ? "encomenda_retirada" : "encomenda_recebida",
          mensagem: `${e.status === "DELIVERED" ? "Encomenda retirada" : "Encomenda recebida"}${e.description ? `: ${e.description}` : ""}`,
          detalhe: unidade(e),
          quando: e.deliveredAt ?? e.receivedAt ?? e.createdAt,
        })),
        ...(dashboard?.activeOccurrences || []).map((o) => ({
          id: `o-${o.id}`,
          tipo: "ocorrencia",
          mensagem: `Ocorrência: ${o.title ?? "sem título"}`,
          detalhe: unidade(o),
          quando: o.createdAt,
        })),
      ]
        .sort((a, b) => new Date(b.quando || 0) - new Date(a.quando || 0))
        .slice(0, 8)
        .map((item) => ({ ...item, data: dataHora(item.quando) }));
      setMovimentacoes(recentes);
    } catch (error) {
      console.error("Erro ao carregar dashboard do porteiro:", error);
    }
  }

  return (

    <div style={styles.container}>

      {/* HERO */}

      <div style={styles.hero}>

        <div>

          <span style={styles.heroBadge}>
            🛡️ Central operacional
          </span>

          <h1 style={styles.title}>
            Dashboard da Portaria
          </h1>

          <p style={styles.subtitle}>
            Acompanhe encomendas, visitantes, moradores,
            movimentações e ocorrências do plantão.
          </p>

          {porteiro && (

            <div style={styles.userLine}>

              <span style={styles.statusDot}></span>

              <span>
                Plantão ativo:{" "}
                <strong>
                  {porteiro.nome}
                </strong>
              </span>

              {porteiro.turno && (
                <span style={styles.turnoBadge}>
                  {porteiro.turno}
                </span>
              )}

            </div>

          )}

        </div>

        <div style={styles.datePanel}>

          <p style={styles.dateLabel}>
            Hoje
          </p>

          <h3 style={styles.date}>
            {new Date().toLocaleDateString()}
          </h3>

          <span style={styles.dateStatus}>
            Operação em andamento
          </span>

        </div>

      </div>

      {/* CARDS */}

      <div className="ic-por-stats" style={styles.cards}>

        <div style={styles.cardPrimary}>

          <div>

            <p style={styles.cardLabelLight}>
              Encomendas pendentes
            </p>

            <h1 style={styles.cardNumberLight}>
              {dados.encomendas}
            </h1>

            <span style={styles.cardHintLight}>
              Aguardando retirada
            </span>

          </div>

          <div style={styles.cardIconLight}>
            📦
          </div>

        </div>

        <div style={styles.card}>

          <div style={styles.cardTop}>

            <div style={styles.iconBlue}>
              🚶
            </div>

            <span style={styles.badgeBlue}>
              Ativos
            </span>

          </div>

          <p style={styles.cardLabel}>
            Visitantes registrados
          </p>

          <h1 style={styles.cardNumber}>
            {dados.visitantes}
          </h1>

        </div>

        <div style={styles.card}>

          <div style={styles.cardTop}>

            <div style={styles.iconGreen}>
              👥
            </div>

            <span style={styles.badgeGreen}>
              Base
            </span>

          </div>

          <p style={styles.cardLabel}>
            Moradores cadastrados
          </p>

          <h1 style={styles.cardNumber}>
            {dados.moradores}
          </h1>

        </div>

        <div style={styles.card}>

          <div style={styles.cardTop}>

            <div style={styles.iconYellow}>
              📬
            </div>

            <span style={styles.badgeYellow}>
              Esperadas
            </span>

          </div>

          <p style={styles.cardLabel}>
            Entregas aguardadas
          </p>

          <h1 style={styles.cardNumber}>
            {dados.esperadas}
          </h1>

        </div>

      </div>

      {/* SEGUNDA LINHA */}

      <div style={styles.secondaryGrid}>

        <div style={styles.operationCard}>

          <div style={{ flex: "1 1 260px", minWidth: 0 }}>

            <span style={styles.operationBadge}>
              📘 Livro de Ocorrências
            </span>

            <h2 style={styles.operationTitle}>
              Ocorrências encaminhadas
            </h2>

            <p style={styles.operationText}>
              Registros feitos pela portaria ou enviados por moradores
              ficam aguardando resolução do síndico.
            </p>

          </div>

          <div style={styles.operationNumbers}>

            <div>

              <p style={styles.operationLabel}>
                Aguardando síndico
              </p>

              <h1 style={styles.operationNumber}>
                {dados.ocorrencias}
              </h1>

            </div>

            <div style={styles.operationDivider}></div>

            <div>

              <p style={styles.operationLabel}>
                Resolvidas
              </p>

              <h1 style={styles.operationNumberGreen}>
                {dados.ocorrenciasResolvidas}
              </h1>

            </div>

          </div>

        </div>

        <div style={styles.quickStatus}>

          <h2 style={styles.quickTitle}>
            Situação do plantão
          </h2>

          <div style={styles.statusList}>

            <div style={styles.statusItem}>
              <span style={styles.statusIconGreen}>
                ●
              </span>
              <span>
                Sistema operacional ativo
              </span>
            </div>

            <div style={styles.statusItem}>
              <span style={styles.statusIconBlue}>
                ●
              </span>
              <span>
                Dados atualizados da operação
              </span>
            </div>

            <div style={styles.statusItem}>
              <span style={styles.statusIconYellow}>
                ●
              </span>
              <span>
                Ocorrências integradas ao síndico
              </span>
            </div>

            <div style={styles.statusItem}>
              <span style={styles.statusIconGreen}>
                ●
              </span>
              <span>
                Morador principal e dependentes integrados
              </span>
            </div>

          </div>

        </div>

      </div>

      {/* GRID */}

      <div style={styles.bottomGrid}>

        {/* MOVIMENTAÇÕES */}

        <div style={styles.history}>

          <div style={styles.sectionHeader}>

            <div>

              <h2 style={styles.historyTitle}>
                Movimentações recentes
              </h2>

              <p style={styles.sectionSubtitle}>
                Últimos registros operacionais do condomínio
              </p>

            </div>

            <span style={styles.live}>
              ● AO VIVO
            </span>

          </div>

          {movimentacoes.length === 0 && (

            <div style={styles.empty}>

              <div style={styles.emptyIcon}>
                📭
              </div>

              <h3 style={styles.emptyTitle}>
                Nenhuma movimentação encontrada
              </h3>

              <p style={styles.emptyText}>
                As movimentações aparecerão aqui conforme o uso do sistema.
              </p>

            </div>

          )}

          {movimentacoes.map((item) => (

            <div
              key={item.id}
              style={styles.historyItem}
            >

              <div style={styles.historyIcon}>

                {item.tipo ===
                "encomenda_recebida"

                  ? "📦"

                  : item.tipo ===
                    "encomenda_retirada"

                  ? "✅"

                  : item.tipo ===
                    "visitante"

                  ? "🚶"

                  : item.tipo ===
                    "ocorrencia"

                  ? "📘"

                  : "📌"}

              </div>

              <div>

                <p style={styles.historyText}>
                  {item.mensagem}
                </p>

                <span style={styles.historyTime}>

                  {item.data}{item.detalhe ? ` • ${item.detalhe}` : ""}

                </span>

              </div>

            </div>

          ))}

        </div>

        {/* ALERTAS */}

        <div style={styles.alerts}>

          <h2 style={styles.alertTitle}>
            Alertas operacionais
          </h2>

          <p style={styles.alertSubtitle}>
            Pontos que precisam de atenção no plantão.
          </p>

          {dados.ocorrencias > 0 && (

            <div style={styles.alertCardDark}>

              <h3 style={styles.alertCardTitle}>
                📘 Ocorrências encaminhadas
              </h3>

              <p style={styles.alertText}>
                Existem registros aguardando resolução do síndico.
              </p>

            </div>

          )}

          {dados.encomendas > 0 && (

            <div style={styles.alertCardWarning}>

              <h3 style={styles.alertCardTitle}>
                ⚠️ Encomendas pendentes
              </h3>

              <p style={styles.alertText}>
                Existem encomendas aguardando retirada.
              </p>

            </div>

          )}

          {dados.esperadas > 0 && (

            <div style={styles.alertCardBlue}>

              <h3 style={styles.alertCardTitle}>
                📬 Entregas esperadas
              </h3>

              <p style={styles.alertText}>
                Existem entregas aguardadas pelos moradores.
              </p>

            </div>

          )}

          {dados.visitantes > 0 && (

            <div style={styles.alertCardGreen}>

              <h3 style={styles.alertCardTitle}>
                🚶 Visitantes registrados
              </h3>

              <p style={styles.alertText}>
                Existem visitantes registrados no sistema.
              </p>

            </div>

          )}

          {dados.encomendas === 0 &&
            dados.visitantes === 0 &&
            dados.esperadas === 0 &&
            dados.ocorrencias === 0 && (

            <div style={styles.alertCardNeutral}>

              <h3 style={styles.alertCardTitle}>
                ✅ Operação tranquila
              </h3>

              <p style={styles.alertText}>
                Nenhum alerta operacional no momento.
              </p>

            </div>

          )}

        </div>

      </div>

    </div>

  );

}

/* =========================
   STYLES
========================= */

const styles = {

  container: {
    width: "100%",
    fontFamily: "Arial",
    color: "#111827"
  },

  hero: {
    background:
      "linear-gradient(135deg,var(--ic-primary-deep),var(--ic-primary-dark),var(--ic-primary-strong))",
    borderRadius: "30px",
    padding: "32px",
    color: "white",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "28px",
    marginBottom: "26px",
    boxShadow: "0 20px 45px rgb(var(--ic-primary-rgb) / 0.18)"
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

  userLine: {
    marginTop: "18px",
    display: "flex",
    alignItems: "center",
    gap: "10px",
    color: "var(--ic-primary-soft)",
    fontSize: "14px",
    fontWeight: "600"
  },

  statusDot: {
    width: "9px",
    height: "9px",
    borderRadius: "50%",
    background: "var(--ic-primary-bright)",
    boxShadow: "0 0 0 5px rgba(34,197,94,0.16)"
  },

  turnoBadge: {
    background: "rgba(255,255,255,0.14)",
    padding: "7px 11px",
    borderRadius: "999px",
    color: "white",
    fontWeight: "800",
    fontSize: "12px"
  },

  datePanel: {
    background: "rgba(255,255,255,0.12)",
    border: "1px solid rgba(255,255,255,0.14)",
    borderRadius: "24px",
    padding: "22px",
    width: "100%",
    maxWidth: "240px",
    textAlign: "center",
    backdropFilter: "blur(12px)"
  },

  dateLabel: {
    margin: 0,
    color: "rgba(255,255,255,0.68)",
    fontSize: "13px"
  },

  date: {
    margin: "8px 0 14px",
    color: "white",
    fontSize: "22px"
  },

  dateStatus: {
    background: "var(--ic-primary-soft)",
    color: "var(--ic-primary-strong)",
    padding: "8px 12px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "800"
  },

  cards: {
    display: "grid",
    gridTemplateColumns:
      "repeat(auto-fit,minmax(230px,1fr))",
    gap: "18px",
    marginBottom: "24px"
  },

  cardPrimary: {
    background:
      "linear-gradient(135deg,var(--ic-primary-dark),var(--ic-primary))",
    borderRadius: "24px",
    padding: "24px",
    color: "white",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    boxShadow: "0 14px 35px rgb(var(--ic-primary-rgb) / 0.18)"
  },

  card: {
    background: "white",
    borderRadius: "24px",
    padding: "24px",
    boxShadow: "0 12px 35px rgba(15,23,42,0.07)",
    border: "1px solid #eef2f7"
  },

  cardTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "18px"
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

  iconGreen: {
    width: "50px",
    height: "50px",
    borderRadius: "17px",
    background: "var(--ic-primary-soft)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "24px"
  },

  iconBlue: {
    width: "50px",
    height: "50px",
    borderRadius: "17px",
    background: "var(--ic-primary-soft-2)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "24px"
  },

  iconYellow: {
    width: "50px",
    height: "50px",
    borderRadius: "17px",
    background: "#fef3c7",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "24px"
  },

  badgeBlue: {
    background: "var(--ic-primary-soft-2)",
    color: "var(--ic-primary-strong)",
    padding: "7px 12px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "800"
  },

  badgeGreen: {
    background: "var(--ic-primary-soft)",
    color: "var(--ic-primary-strong)",
    padding: "7px 12px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "800"
  },

  badgeYellow: {
    background: "#fef9c3",
    color: "#854d0e",
    padding: "7px 12px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "800"
  },

  cardLabel: {
    margin: 0,
    color: "#6b7280",
    fontSize: "14px"
  },

  cardNumber: {
    margin: "12px 0 0",
    fontSize: "38px",
    color: "#111827"
  },

  secondaryGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))",
    gap: "24px",
    marginBottom: "24px"
  },

  operationCard: {
    background: "white",
    borderRadius: "28px",
    padding: "26px",
    boxShadow: "0 14px 40px rgba(15,23,42,0.08)",
    border: "1px solid #eef2f7",
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "24px"
  },

  operationBadge: {
    display: "inline-block",
    background: "var(--ic-primary-soft-3)",
    color: "var(--ic-primary-strong)",
    padding: "9px 13px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "800",
    marginBottom: "14px"
  },

  operationTitle: {
    margin: 0,
    color: "var(--ic-primary-dark)",
    fontSize: "24px"
  },

  operationText: {
    margin: "9px 0 0",
    color: "#6b7280",
    lineHeight: "1.5",
    maxWidth: "560px"
  },

  operationNumbers: {
    display: "flex",
    alignItems: "center",
    gap: "22px",
    background: "#f9fafb",
    padding: "18px",
    borderRadius: "22px"
  },

  operationLabel: {
    margin: 0,
    color: "#6b7280",
    fontSize: "13px",
    whiteSpace: "nowrap"
  },

  operationNumber: {
    margin: "8px 0 0",
    color: "#92400e",
    fontSize: "34px"
  },

  operationNumberGreen: {
    margin: "8px 0 0",
    color: "var(--ic-primary-strong)",
    fontSize: "34px"
  },

  operationDivider: {
    width: "1px",
    height: "54px",
    background: "#e5e7eb"
  },

  quickStatus: {
    background:
      "linear-gradient(135deg,#ffffff,#f8fafc)",
    borderRadius: "28px",
    padding: "26px",
    boxShadow: "0 14px 40px rgba(15,23,42,0.08)",
    border: "1px solid #eef2f7"
  },

  quickTitle: {
    margin: "0 0 18px",
    color: "var(--ic-primary-dark)",
    fontSize: "22px"
  },

  statusList: {
    display: "flex",
    flexDirection: "column",
    gap: "13px"
  },

  statusItem: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    color: "#374151",
    fontSize: "14px",
    fontWeight: "600"
  },

  statusIconGreen: {
    color: "var(--ic-primary)"
  },

  statusIconBlue: {
    color: "var(--ic-primary)"
  },

  statusIconYellow: {
    color: "#d97706"
  },

  bottomGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))",
    gap: "24px"
  },

  history: {
    background: "white",
    borderRadius: "28px",
    padding: "26px",
    boxShadow: "0 14px 40px rgba(15,23,42,0.08)",
    border: "1px solid #eef2f7"
  },

  sectionHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: "22px",
    gap: "16px"
  },

  historyTitle: {
    margin: 0,
    color: "var(--ic-primary-dark)",
    fontSize: "23px"
  },

  sectionSubtitle: {
    margin: "6px 0 0",
    color: "#6b7280",
    fontSize: "14px"
  },

  live: {
    background: "var(--ic-primary-soft)",
    color: "var(--ic-primary-strong)",
    padding: "9px 13px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "800"
  },

  empty: {
    padding: "45px",
    textAlign: "center",
    color: "#6b7280",
    background: "#f9fafb",
    borderRadius: "22px",
    border: "1px dashed #d1d5db"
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

  historyItem: {
    display: "flex",
    alignItems: "flex-start",
    gap: "14px",
    padding: "17px",
    borderRadius: "18px",
    background: "#f9fafb",
    marginBottom: "12px",
    border: "1px solid #eef2f7"
  },

  historyIcon: {
    width: "44px",
    height: "44px",
    minWidth: "44px",
    borderRadius: "15px",
    background: "var(--ic-primary-soft)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "21px"
  },

  historyText: {
    margin: 0,
    color: "#111827",
    fontWeight: "700",
    lineHeight: "1.4"
  },

  historyTime: {
    display: "block",
    marginTop: "7px",
    color: "#6b7280",
    fontSize: "13px"
  },

  alerts: {
    background: "white",
    borderRadius: "28px",
    padding: "26px",
    boxShadow: "0 14px 40px rgba(15,23,42,0.08)",
    border: "1px solid #eef2f7"
  },

  alertTitle: {
    margin: 0,
    color: "var(--ic-primary-dark)",
    fontSize: "23px"
  },

  alertSubtitle: {
    margin: "6px 0 18px",
    color: "#6b7280",
    fontSize: "14px"
  },

  alertCardDark: {
    background: "var(--ic-primary-soft-3)",
    border: "1px solid var(--ic-primary-border-soft)",
    borderRadius: "18px",
    padding: "18px",
    marginBottom: "14px"
  },

  alertCardWarning: {
    background: "#fffbeb",
    border: "1px solid #fde68a",
    borderRadius: "18px",
    padding: "18px",
    marginBottom: "14px"
  },

  alertCardBlue: {
    background: "var(--ic-primary-soft-4)",
    border: "1px solid #bfdbfe",
    borderRadius: "18px",
    padding: "18px",
    marginBottom: "14px"
  },

  alertCardGreen: {
    background: "var(--ic-primary-soft-3)",
    border: "1px solid var(--ic-primary-border-soft)",
    borderRadius: "18px",
    padding: "18px",
    marginBottom: "14px"
  },

  alertCardNeutral: {
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: "18px",
    padding: "18px"
  },

  alertCardTitle: {
    margin: "0 0 8px",
    color: "#111827",
    fontSize: "16px"
  },

  alertText: {
    margin: 0,
    color: "#6b7280",
    fontSize: "14px",
    lineHeight: "1.5"
  }

};

export default DashboardPorteiro;
