import {packageNotificationWarning} from "../../utils/packageNotificationStatus.js";
import { notify } from "../GlobalDialogs.jsx";
import { useEffect, useState } from "react";
import PackagePickupModal from "./PackagePickupModal.jsx";
import PackageNoticeButton from "../PackageNoticeButton.jsx";
import packageApi from "../../Services/packageApi.js";

function PackageModal({ apartamento, apartmentIdSelecionado = null, rotulo = "", onClose }) {
  const [avisoNovo, setAvisoNovo] = useState(null);
  const [encomendas, setEncomendas] = useState([]);
  const [morador, setMorador] = useState(null);
  const [tipo, setTipo] = useState("");
  const [descricao, setDescricao] = useState("");
  const [transportadora, setTransportadora] = useState("");
  const [rastreio, setRastreio] = useState("");
  // Baixa da encomenda escolhida (cada card abre a retirada segura da própria encomenda).
  const [baixa, setBaixa] = useState(null);
  const [abaAtiva, setAbaAtiva] = useState("pendentes");
  const [apartmentId, setApartmentId] = useState(null);

  function normalizarCodigo(valor) {
    return String(valor || "")
      .trim()
      .replace(/\s+/g, "")
      .replace(/[^a-zA-Z0-9._-]/g, "")
      .toUpperCase();
  }

  function obterCodigoRastreio(item = {}) {
    return normalizarCodigo(
      item.trackingCode ??
      item.codigoRastreio ??
      item.rastreio ??
      ""
    );
  }

  function mapPackage(item) {
    return {
      ...item,
      codigo:
        item.internalCode ??
        item.trackingCode ??
        "",
      codigoInterno:
        item.internalCode ??
        "",
      codigoRastreio:
        item.trackingCode ??
        "",
      tipo:
        item.type ??
        "Encomenda",
      descricao:
        item.description ??
        item.type ??
        "Encomenda",
      transportadora:
        item.carrier ??
        "",
      status:
        item.status === "RECEIVED"
          ? "pendente"
          : item.status === "DELIVERED"
            ? "retirada"
            : item.status === "EXPECTED"
              ? "esperada"
              : "cancelada",
      data:
        item.receivedAt
          ? new Date(item.receivedAt).toLocaleString("pt-BR")
          : item.createdAt
            ? new Date(item.createdAt).toLocaleString("pt-BR")
            : "",
      porteiroRecebimento:
        item.receivedBy?.name ??
        item.receivedBy?.user?.name ??
        "",
      retiradoPor:
        item.withdrawnBy ??
        "",
      retiradaEm:
        item.deliveredAt
          ? new Date(item.deliveredAt).toLocaleString("pt-BR")
          : "",
    };
  }

  async function carregarEncomendas() {
    try {
      const [
        apartments,
        residents,
      ] = await Promise.all([
        packageApi.apartmentsDirectory(),
        packageApi.residentsDirectory(),
      ]);

      // Usa o id do apartamento escolhido no mapa; o número sozinho
      // é ambíguo quando existe o mesmo número em blocos diferentes.
      const apartment =
        (apartments ?? []).find(
          (ap) =>
            apartmentIdSelecionado
              ? String(ap.id) === String(apartmentIdSelecionado)
              : String(ap.number) === String(apartamento)
        );

      if (!apartment?.id) {
        setEncomendas([]);
        setApartmentId(null);
        return;
      }

      setApartmentId(
        apartment.id
      );

      const resident =
        (residents ?? []).find(
          (r) =>
            String(
              r.apartmentId ??
              r.apartment?.id
            ) ===
              String(apartment.id) &&
            r.isPrimary
        ) ??
        (residents ?? []).find(
          (r) =>
            String(
              r.apartmentId ??
              r.apartment?.id
            ) ===
            String(apartment.id)
        );

      setMorador(
        resident
          ? {
              ...resident,
              nome:
                resident.user?.name ??
                resident.name ??
                "Morador",
            }
          : null
      );

      const data =
        await packageApi.list(
          `?apartmentId=${encodeURIComponent(
            apartment.id
          )}`
        );

      setEncomendas(
        (data ?? [])
          .map(mapPackage)
          .filter(
            (item) =>
              item.status ===
                "pendente" ||
              item.status ===
                "retirada"
          )
      );
    } catch (error) {
      notify(
        error?.message ??
        "Não foi possível carregar as encomendas do apartamento.", "error");
    }
  }

  useEffect(() => {
    carregarEncomendas();
  }, [apartamento, apartmentIdSelecionado]);

  function limparFormulario() {
    setTipo("");
    setDescricao("");
    setTransportadora("");
    setRastreio("");
  }

  async function registrarEncomenda() {
    if (
      !apartmentId ||
      !tipo ||
      !descricao.trim()
    ) {
      notify(
        "Preencha o tipo e a descrição da encomenda.", "error");
      return;
    }

    try {
      const received=await packageApi.createReceived({
        apartmentId,
        expectedByResidentId:
          morador?.id ??
          null,
        type:
          tipo,
        description:
          descricao.trim(),
        carrier:
          transportadora?.trim() ||
          null,
        trackingCode:
          normalizarCodigo(
            rastreio
          ) || null,
        notes: null,
        expectedAt: null,
      });

      const warning=packageNotificationWarning(received); if(warning) notify(warning, "info");
      limparFormulario();
      setAbaAtiva("pendentes");
      await carregarEncomendas();

      // O cadastro não envia mensagem sozinho: já abre a conferência do aviso (WhatsApp, e-mail ou os dois).
      notify(
        "Encomenda registrada. Confira e envie o aviso ao morador.", "success");
      if (received?.id) setAvisoNovo(received.id);
    } catch (error) {
      notify(
        error?.message ??
        "Não foi possível registrar a encomenda.", "error");
    }
  }



  function excluirEncomenda() {
    notify(
      "A exclusão de encomendas é restrita ao síndico/administrador.", "info");
  }

  const pendentes =
    encomendas.filter(
      (item) =>
        item.status ===
        "pendente"
    );

  const retiradas =
    encomendas.filter(
      (item) =>
        item.status ===
        "retirada"
    );

  const listaExibida =
    abaAtiva === "pendentes"
      ? pendentes
      : retiradas;


  return (
    <div className="ic-modal-overlay" style={styles.overlay}>
      {avisoNovo && (
        <PackageNoticeButton key={avisoNovo} id={avisoNovo} autoOpen hideButton onDone={() => setAvisoNovo(null)} />
      )}
      {baixa && (
        <PackagePickupModal
          method={baixa.method}
          expectedPackageId={baixa.id}
          pendingPackages={[]}
          onClose={() => setBaixa(null)}
          onCompleted={async () => {
            setBaixa(null);
            await carregarEncomendas();
          }}
        />
      )}
      <div style={styles.modal}>
        <div style={styles.hero}>
          <div>
            <span style={styles.heroBadge}>
              📦 Gestão logística
            </span>

            <h2 style={styles.title}>
              {rotulo || `Apartamento ${apartamento}`}
            </h2>

            <p style={styles.subtitle}>
              Registro, retirada e histórico de encomendas
              vinculadas ao apartamento.
            </p>

            <div style={styles.ownerBox}>
              <span style={styles.ownerIcon}>
                👤
              </span>

              <div>
                <p style={styles.ownerLabel}>
                  Morador vinculado
                </p>

                <strong style={styles.ownerName}>
                  {morador?.nome || "Nenhum morador vinculado"}
                </strong>
              </div>
            </div>
          </div>

          <div style={styles.heroStats}>
            <div style={styles.statBoxLight}>
              <p style={styles.statLabelLight}>
                Pendentes
              </p>

              <h3 style={styles.statNumberLight}>
                {pendentes.length}
              </h3>
            </div>

            <div style={styles.statBoxGlass}>
              <p style={styles.statLabelLight}>
                Retiradas
              </p>

              <h3 style={styles.statNumberLight}>
                {retiradas.length}
              </h3>
            </div>
          </div>
        </div>

        <div style={styles.formCard}>
          <div style={styles.sectionHeader}>
            <div>
              <h3 style={styles.sectionTitle}>
                Registrar nova encomenda
              </h3>

              <p style={styles.sectionSubtitle}>
                Ao registrar, a encomenda fica pendente
                aguardando retirada.
              </p>
            </div>

            <span style={styles.sectionBadge}>
              Recebimento
            </span>
          </div>

          <div style={styles.formGrid}>
            <select
              value={tipo}
              onChange={(e) => setTipo(e.target.value)}
              style={styles.input}
            >
              <option value="">
                Tipo da encomenda
              </option>

              <option value="Pacote pequeno">
                Pacote pequeno
              </option>

              <option value="Pacote médio">
                Pacote médio
              </option>

              <option value="Pacote grande">
                Pacote grande
              </option>

              <option value="Documento">
                Documento
              </option>

              <option value="Caixa">
                Caixa
              </option>

              <option value="Outro">
                Outro
              </option>
            </select>

            <input
              placeholder="Transportadora"
              value={transportadora}
              onChange={(e) => setTransportadora(e.target.value)}
              style={styles.input}
            />
          </div>

          <input
            placeholder="Código de rastreio"
            value={rastreio}
            onChange={(e) => setRastreio(e.target.value)}
            style={styles.input}
          />

          <textarea
            placeholder="Descrição / observação da encomenda"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            style={styles.textarea}
          />

          <button
            style={styles.primary}
            onClick={registrarEncomenda}
          >
            + Registrar encomenda
          </button>
        </div>

        <div style={styles.tabs}>
          <button
            style={{
              ...styles.tab,
              ...(abaAtiva === "pendentes" ? styles.tabActive : {})
            }}
            onClick={() => setAbaAtiva("pendentes")}
          >
            Pendentes
          </button>

          <button
            style={{
              ...styles.tab,
              ...(abaAtiva === "retiradas" ? styles.tabActive : {})
            }}
            onClick={() => setAbaAtiva("retiradas")}
          >
            Histórico de retiradas
          </button>
        </div>

        <div style={styles.list}>
          {listaExibida.length === 0 && (
            <div style={styles.empty}>
              <div style={styles.emptyIcon}>
                📭
              </div>

              <h3 style={styles.emptyTitle}>
                Nenhuma encomenda encontrada
              </h3>

              <p style={styles.emptyText}>
                Os registros desta etapa aparecerão aqui.
              </p>
            </div>
          )}

          {listaExibida.map((item) => (
            <div
              key={item.id}
              style={styles.package}
            >
              <div style={styles.packageTop}>
                <div>
                  <span
                    style={{
                      ...styles.status,
                      ...(item.status === "pendente"
                        ? styles.statusPending
                        : styles.statusSuccess)
                    }}
                  >
                    {item.status === "pendente"
                      ? "Pendente"
                      : "Retirada"}
                  </span>

                  <h3 style={styles.packageTitle}>
                    📦 {item.tipo}
                  </h3>
                </div>

                <div style={styles.codeBox}>
                  {item.codigo}
                </div>
              </div>

              <p style={styles.description}>
                {item.descricao}
              </p>

              <div style={styles.infoGrid}>
                <div style={styles.infoItem}>
                  <span style={styles.infoLabel}>
                    Transportadora
                  </span>

                  <strong>
                    {item.transportadora || "Não informada"}
                  </strong>
                </div>

                <div style={styles.infoItem}>
                  <span style={styles.infoLabel}>
                    Rastreio
                  </span>

                  <strong>
                    {obterCodigoRastreio(item) || "Não informado"}
                  </strong>
                </div>

                <div style={styles.infoItem}>
                  <span style={styles.infoLabel}>
                    Recebida em
                  </span>

                  <strong>
                    {item.data}
                  </strong>
                </div>

                <div style={styles.infoItem}>
                  <span style={styles.infoLabel}>
                    Porteiro
                  </span>

                  <strong>
                    {item.porteiroRecebimento || "Não informado"}
                  </strong>
                </div>
              </div>

              {item.status === "pendente" && (
                <div style={styles.withdrawBox}>
                  <span style={styles.withdrawLabel}>Dar baixa:</span>
                  <button type="button" style={styles.success} onClick={() => setBaixa({ id: item.id, method: "QR" })}>
                    📷 QR Code
                  </button>
                  <button type="button" style={styles.success} onClick={() => setBaixa({ id: item.id, method: "CODE" })}>
                    🔢 Código
                  </button>
                  <button type="button" style={styles.withdrawManual} onClick={() => setBaixa({ id: item.id, method: "MANUAL" })}>
                    📝 Sem código
                  </button>
                </div>
              )}

              {item.status === "retirada" && (
                <div style={styles.retirada}>
                  ✅ Retirada por{" "}
                  <strong>
                    {item.retiradoPor || "Não informado"}
                  </strong>{" "}
                  em{" "}
                  <strong>
                    {item.retiradaEm}
                  </strong>
                </div>
              )}

              <div style={styles.actions}>
                <button
                  style={styles.delete}
                  onClick={() => excluirEncomenda(item.id)}
                >
                  Excluir registro
                </button>
              </div>
            </div>
          ))}
        </div>

        <button
          style={styles.close}
          onClick={onClose}
        >
          Fechar painel
        </button>
      </div>
    </div>
  );
}

const styles = {
  overlay: {
    minWidth: 0,
    position: "fixed",
    top: 0,
    left: 0,
    width: "100%",
    height: "100%",
    background: "rgba(15,23,42,0.62)",
    backdropFilter: "blur(8px)",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 999,
    padding: "20px",
    boxSizing: "border-box"
  },

  modal: {
    minWidth: 0,
    background: "#f8fafc",
    width: "920px",
    borderRadius: "32px",
    padding: "26px",
    maxHeight: "90vh",
    overflowY: "auto",
    boxShadow: "0 30px 80px rgba(0,0,0,0.28)",
    border: "1px solid rgba(255,255,255,0.45)"
  },

  hero: {
    background: "linear-gradient(135deg,var(--ic-primary-deepest),var(--ic-primary-dark),var(--ic-primary))",
    borderRadius: "28px",
    padding: "28px",
    color: "white",
    display: "flex",
    justifyContent: "space-between",
    gap: "24px",
    marginBottom: "22px"
  },

  heroBadge: {
    background: "rgba(255,255,255,0.14)",
    padding: "9px 13px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "800",
    display: "inline-block",
    marginBottom: "14px"
  },

  title: {
    margin: 0,
    fontSize: "31px",
    letterSpacing: "-0.4px"
  },

  subtitle: {
    margin: "8px 0 16px",
    color: "rgba(255,255,255,0.75)",
    lineHeight: "1.5",
    width: "100%",
    maxWidth: "540px"
  },

  ownerBox: {
    background: "rgba(255,255,255,0.11)",
    border: "1px solid rgba(255,255,255,0.14)",
    borderRadius: "18px",
    padding: "13px",
    display: "flex",
    alignItems: "center",
    gap: "11px",
    maxWidth: "360px"
  },

  ownerIcon: {
    width: "42px",
    height: "42px",
    borderRadius: "15px",
    background: "rgba(255,255,255,0.14)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center"
  },

  ownerLabel: {
    margin: 0,
    color: "rgba(255,255,255,0.68)",
    fontSize: "12px"
  },

  ownerName: {
    display: "block",
    marginTop: "3px",
    color: "white",
    fontSize: "14px"
  },

  heroStats: {
    display: "flex",
    flexDirection: "column",
    gap: "12px",
    minWidth: "170px"
  },

  statBoxLight: {
    background: "rgba(255,255,255,0.16)",
    border: "1px solid rgba(255,255,255,0.16)",
    borderRadius: "20px",
    padding: "16px",
    textAlign: "center"
  },

  statBoxGlass: {
    background: "rgba(255,255,255,0.10)",
    border: "1px solid rgba(255,255,255,0.12)",
    borderRadius: "20px",
    padding: "16px",
    textAlign: "center"
  },

  statLabelLight: {
    margin: 0,
    color: "rgba(255,255,255,0.70)",
    fontSize: "12px"
  },

  statNumberLight: {
    margin: "6px 0 0",
    color: "white",
    fontSize: "30px"
  },

  formCard: {
    background: "white",
    borderRadius: "26px",
    padding: "24px",
    marginBottom: "20px",
    boxShadow: "0 12px 35px rgba(15,23,42,0.08)",
    border: "1px solid #eef2f7"
  },

  sectionHeader: {
    display: "flex",
    justifyContent: "space-between",
    gap: "15px",
    marginBottom: "18px"
  },

  sectionTitle: {
    margin: 0,
    color: "var(--ic-primary-deep)",
    fontSize: "22px"
  },

  sectionSubtitle: {
    margin: "6px 0 0",
    color: "#6b7280",
    fontSize: "14px"
  },

  sectionBadge: {
    background: "var(--ic-primary-soft)",
    color: "var(--ic-primary-dark)",
    padding: "9px 12px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "800",
    height: "fit-content"
  },

  formGrid: {
    minWidth: 0,
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "14px"
  },

  input: {
    width: "100%",
    padding: "14px 15px",
    borderRadius: "15px",
    border: "1px solid #d1d5db",
    fontSize: "14px",
    outline: "none",
    boxSizing: "border-box",
    marginBottom: "14px",
    background: "#f9fafb"
  },

  textarea: {
    width: "100%",
    minHeight: "95px",
    padding: "14px 15px",
    borderRadius: "15px",
    border: "1px solid #d1d5db",
    fontSize: "14px",
    outline: "none",
    boxSizing: "border-box",
    marginBottom: "14px",
    background: "#f9fafb",
    resize: "vertical",
    fontFamily: "Arial"
  },

  primary: {
    width: "100%",
    background: "linear-gradient(135deg,var(--ic-primary-dark),var(--ic-primary))",
    color: "white",
    border: "none",
    padding: "15px",
    borderRadius: "16px",
    cursor: "pointer",
    fontWeight: "800",
    fontSize: "15px",
    boxShadow: "0 12px 25px rgba(22,163,74,0.20)"
  },

  tabs: {
    minWidth: 0,
    display: "flex",
    gap: "8px",
    background: "#e5e7eb",
    padding: "7px",
    borderRadius: "18px",
    marginBottom: "20px"
  },

  tab: {
    flex: 1,
    border: "none",
    background: "transparent",
    padding: "13px",
    borderRadius: "14px",
    cursor: "pointer",
    fontWeight: "800",
    color: "#6b7280"
  },

  tabActive: {
    background: "white",
    color: "var(--ic-primary-deep)",
    boxShadow: "0 8px 20px rgba(15,23,42,0.08)"
  },

  list: {
    minWidth: 0,
    display: "flex",
    flexDirection: "column",
    gap: "16px"
  },

  empty: {
    background: "white",
    borderRadius: "24px",
    padding: "42px",
    textAlign: "center",
    color: "#6b7280",
    border: "1px dashed #d1d5db"
  },

  emptyIcon: {
    fontSize: "42px",
    marginBottom: "10px"
  },

  emptyTitle: {
    margin: 0,
    color: "#111827"
  },

  emptyText: {
    margin: "8px 0 0",
    color: "#6b7280"
  },

  package: {
    background: "white",
    borderRadius: "24px",
    padding: "22px",
    boxShadow: "0 12px 35px rgba(15,23,42,0.07)",
    border: "1px solid #eef2f7"
  },

  packageTop: {
    display: "flex",
    justifyContent: "space-between",
    gap: "18px",
    marginBottom: "14px"
  },

  packageTitle: {
    margin: "9px 0 0",
    color: "#111827",
    fontSize: "21px"
  },

  codeBox: {
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    padding: "10px 13px",
    borderRadius: "14px",
    color: "#374151",
    fontWeight: "800",
    height: "fit-content"
  },

  status: {
    padding: "7px 11px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "800"
  },

  statusPending: {
    background: "#fef3c7",
    color: "#92400e"
  },

  statusSuccess: {
    background: "#dcfce7",
    color: "#166534"
  },

  description: {
    color: "#374151",
    lineHeight: "1.6",
    margin: "0 0 16px"
  },

  infoGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))",
    gap: "12px",
    marginBottom: "16px"
  },

  infoItem: {
    background: "#f9fafb",
    border: "1px solid #eef2f7",
    borderRadius: "16px",
    padding: "13px"
  },

  infoLabel: {
    display: "block",
    color: "#6b7280",
    fontSize: "12px",
    marginBottom: "5px"
  },

  withdrawBox: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "10px",
    background: "#f9fafb",
    border: "1px solid #eef2f7",
    borderRadius: "18px",
    padding: "14px",
    marginTop: "12px"
  },

  withdrawLabel: {
    fontWeight: 800,
    color: "var(--ic-primary-deep)",
    fontSize: "13px",
    marginRight: "4px"
  },

  withdrawManual: {
    border: "1px dashed var(--ic-primary)",
    background: "#fff",
    color: "var(--ic-primary-dark)",
    padding: "12px 16px",
    borderRadius: "14px",
    cursor: "pointer",
    fontWeight: "800"
  },

  withdrawInput: {
    padding: "13px 14px",
    borderRadius: "14px",
    border: "1px solid #d1d5db",
    outline: "none",
    background: "white"
  },

  success: {
    background: "linear-gradient(135deg,var(--ic-primary-dark),var(--ic-primary))",
    color: "white",
    border: "none",
    padding: "13px 16px",
    borderRadius: "14px",
    cursor: "pointer",
    fontWeight: "800"
  },

  retirada: {
    marginTop: "14px",
    background: "var(--ic-primary-soft-3)",
    border: "1px solid var(--ic-primary-border-soft)",
    color: "var(--ic-primary-dark)",
    padding: "14px",
    borderRadius: "16px",
    fontSize: "14px"
  },

  actions: {
    display: "flex",
    justifyContent: "flex-end",
    marginTop: "14px"
  },

  delete: {
    background: "#fee2e2",
    color: "#dc2626",
    border: "none",
    padding: "11px 14px",
    borderRadius: "14px",
    cursor: "pointer",
    fontWeight: "800"
  },

  close: {
    width: "100%",
    marginTop: "22px",
    padding: "15px",
    background: "#111827",
    color: "white",
    border: "none",
    borderRadius: "16px",
    cursor: "pointer",
    fontWeight: "800",
    fontSize: "15px"
  }
};

export default PackageModal;