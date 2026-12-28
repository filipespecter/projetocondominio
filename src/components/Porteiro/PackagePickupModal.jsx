import {
  useEffect,
  useMemo,
  useState,
} from "react";

import packageApi from "../../Services/packageApi.js";
import { confirmDialog, notify } from "../GlobalDialogs.jsx";
import QrCameraScanner from "./QrCameraScanner.jsx";
import { imageFileToDataUrl } from "../../utils/imageCompression.js";

function PackagePickupModal({
  method,
  expectedPackageId,
  pendingPackages = [],
  onClose,
  onCompleted,
}) {
  const manual = method === "MANUAL";
  const [manualReason, setManualReason] = useState("");
  const [manualPackageId, setManualPackageId] = useState(expectedPackageId ?? "");
  const [manualSearch, setManualSearch] = useState("");
  const [credential, setCredential] =
    useState("");
  const [validated, setValidated] =
    useState(null);
  const [loading, setLoading] =
    useState(false);
  const [deliveryProofImageDataUrl, setDeliveryProofImageDataUrl] = useState(null);
  const [pickupNote, setPickupNote] = useState("");
  const [deliveryProofName, setDeliveryProofName] = useState("");

  // Quem retira: id de um morador do apartamento ou "OTHER" (21/12/2026: qualquer
  // morador ou quem tiver o código pode retirar; não existe mais "só o principal").
  const [quemRetira, setQuemRetira] =
    useState("");

  const [thirdParty, setThirdParty] =
    useState({
      name: "",
      document: "",
      block: "",
      apartment: "",
    });

  const moradoresDaUnidade =
    useMemo(
      () => validated?.residents ?? [],
      [validated]
    );

  // Um só morador na unidade: já vem escolhido (o porteiro pode trocar).
  useEffect(() => {
    if (moradoresDaUnidade.length === 1 && !quemRetira) setQuemRetira(moradoresDaUnidade[0].id);
    if (validated && moradoresDaUnidade.length === 0 && !quemRetira) setQuemRetira("OTHER");
  }, [moradoresDaUnidade, validated, quemRetira]);

  const packageRecord =
    validated?.package ??
    null;

  async function carregarManual(id) {
    if (!id) return;
    try {
      setLoading(true);
      const data = await packageApi.manualPickupInfo(id);
      setValidated(data);
      setQuemRetira("");
    } catch (error) {
      notify(error?.message ?? "Não foi possível abrir esta encomenda.", "error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (manual && expectedPackageId) carregarManual(expectedPackageId);
  }, [manual, expectedPackageId]);

  async function validateValue(value) {
    const normalized =
      method === "CODE"
        ? String(value ?? "")
            .replace(/\D/g, "")
        : String(value ?? "").trim();

    if (!normalized) {
      notify(
        method === "CODE"
          ? "Informe o código do cliente."
          : "Leia o QR Code do morador.", "error");
      return;
    }

    if (
      method === "CODE" &&
      normalized.length !== 6
    ) {
      notify(
        "O código do cliente deve possuir 6 dígitos.", "error");
      return;
    }

    try {
      setLoading(true);

      const data =
        await packageApi
          .validatePickup(
            method,
            normalized
          );

      if (expectedPackageId && data.package?.id !== expectedPackageId) {
        notify("A credencial não pertence à encomenda selecionada.", "error");
        return;
      }
      setCredential(normalized);
      setValidated(data);
      setQuemRetira("");
    } catch (error) {
      notify(
        error?.message ??
        "QR/código inválido ou já utilizado.", "error");
    } finally {
      setLoading(false);
    }
  }

  async function handleProofFile(file) {
    if (!file) { setDeliveryProofImageDataUrl(null); setDeliveryProofName(""); return; }
    try {
      const dataUrl = await imageFileToDataUrl(file, { maxWidth: 1280, quality: 0.7 });
      setDeliveryProofImageDataUrl(dataUrl);
      setDeliveryProofName(file.name);
    } catch (error) {
      notify(error?.message ?? "Não foi possível preparar a foto.", "error");
    }
  }

  async function confirm() {
    if (!packageRecord?.id) {
      return;
    }

    if (manual && manualReason.trim().length < 5) {
      notify("Descreva o motivo da retirada sem código (mínimo de 5 caracteres).", "error");
      return;
    }
    const payload = {
      method,
      value: credential,
      pickupResidentId: null,
      withdrawnBy: null,
      withdrawnDocument: null,
      withdrawnResidentBlock: null,
      withdrawnResidentApartment: null,
      deliveryProofImageDataUrl,
    };

    if (!quemRetira) {
      notify("Escolha quem está retirando a encomenda.", "error");
      return;
    }

    if (quemRetira !== "OTHER") {
      payload.pickupResidentId = quemRetira;
    } else {
      const nome = thirdParty.name.trim().replace(/\s+/g, " ");
      const documento = thirdParty.document.replace(/[^0-9A-Za-z]/g, "");
      if (nome.split(" ").filter((parte) => parte.length >= 2).length < 2) {
        notify("Informe o nome e o sobrenome de quem está retirando.", "error");
        return;
      }
      if (manual && !documento) {
        notify("Sem código, informe o documento de quem está retirando.", "error");
        return;
      }
      if (documento && documento.length < 5) {
        notify("Informe um documento válido (CPF, RG ou outro com pelo menos 5 dígitos).", "error");
        return;
      }
      payload.withdrawnBy = nome;
      payload.withdrawnDocument = thirdParty.document.trim() || null;
      payload.withdrawnResidentBlock = thirdParty.block.trim() || null;
      payload.withdrawnResidentApartment = thirdParty.apartment.trim() || null;
    }

    if (pickupNote.trim()) payload.pickupNote = pickupNote.trim();
    if (manual) {
      const quem = quemRetira === "OTHER"
        ? thirdParty.name.trim()
        : moradoresDaUnidade.find((r) => r.id === quemRetira)?.name ?? "morador";
      const ok = await confirmDialog(
        `Confirmar a retirada SEM CÓDIGO da encomenda do apartamento ${apartmentLabel}?\n\nRetirado por: ${quem}\nMotivo: ${manualReason.trim()}\n\nA baixa fica registrada no histórico da portaria e no relatório do síndico.`,
        { title: "Retirada sem código", confirmText: "Sim, dar baixa", cancelText: "Cancelar" }
      );
      if (!ok) return;
    }
    try {
      setLoading(true);
      const updated = manual
        ? await packageApi.confirmManualPickup(packageRecord.id, {
            pickupResidentId: payload.pickupResidentId,
            withdrawnBy: payload.withdrawnBy,
            withdrawnDocument: payload.withdrawnDocument,
            withdrawnResidentBlock: payload.withdrawnResidentBlock,
            withdrawnResidentApartment: payload.withdrawnResidentApartment,
            deliveryProofImageDataUrl: payload.deliveryProofImageDataUrl,
            reason: [manualReason.trim(), pickupNote.trim()].filter(Boolean).join(" — ").slice(0, 400),
          })
        : await packageApi.confirmPickup(packageRecord.id, payload);

      notify(
        `Retirada confirmada${
          updated?.withdrawnBy
            ? ` por ${updated.withdrawnBy}`
            : ""
        }. Os moradores da unidade recebem o aviso de retirada por WhatsApp/e-mail.`, "success");

      await onCompleted?.(
        updated
      );

      onClose?.();
    } catch (error) {
      notify(
        error?.message ??
        "Não foi possível confirmar a retirada.", "error");
    } finally {
      setLoading(false);
    }
  }

  const apartmentLabel =
    packageRecord
      ? `${packageRecord.apartment?.block ?? ""} - ${packageRecord.apartment?.number ?? ""}`
      : "";

  return (
    <div className="ic-modal-overlay" style={styles.overlay}>
      <div style={styles.modal}>
        <div style={styles.header}>
          <div>
            <span style={styles.badge}>
{method === "QR"
                ? "📷 QR Code"
                : manual
                  ? "📝 Sem código"
                  : "🔢 Código do cliente"}
            </span>

            <h2 style={styles.title}>
              Dar baixa na encomenda
            </h2>

            <p style={styles.subtitle}>
{manual
                ? "Escolha a encomenda, informe quem está retirando e o motivo. A baixa só acontece depois da confirmação."
                : "A validação identifica a encomenda. A baixa só acontece depois da confirmação final."}
            </p>
          </div>

          <button
            type="button"
            style={styles.close}
            onClick={onClose}
          >
            ×
          </button>
        </div>

        {!validated && (
          <>
{manual ? (
              <div style={styles.codePanel}>
                <label style={styles.label}>Encomenda aguardando retirada</label>
                <input
                  placeholder="Buscar por apartamento, descrição ou rastreio"
                  value={manualSearch}
                  onChange={(e) => setManualSearch(e.target.value)}
                  style={styles.input}
                />
                <select
                  aria-label="Encomenda aguardando retirada"
                  value={manualPackageId}
                  onChange={(e) => setManualPackageId(e.target.value)}
                  style={{ ...styles.input, height: "auto" }}
                  size={Math.min(6, Math.max(2, pendingPackages.length))}
                >
                  {pendingPackages
                    .filter((p) => {
                      const termo = manualSearch.trim().toLowerCase();
                      if (!termo) return true;
                      return [p.unidade, p.apartamento, p.descricao, p.tipo, p.codigoRastreio, p.morador].some((v) => String(v ?? "").toLowerCase().includes(termo));
                    })
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {`${p.unidade || `Apto ${p.apartamento || "-"}`} · ${p.descricao || p.tipo || "Encomenda"}${p.codigoRastreio ? ` · ${p.codigoRastreio}` : ""}`}
                      </option>
                    ))}
                </select>
                {!pendingPackages.length && (
                  <div style={styles.warning}>Nenhuma encomenda aguardando retirada.</div>
                )}
                <button
                  type="button"
                  disabled={loading || !manualPackageId}
                  style={styles.primary}
                  onClick={() => carregarManual(manualPackageId)}
                >
                  {loading ? "Abrindo..." : "Continuar"}
                </button>
              </div>
            ) : method === "QR" ? (
              <QrCameraScanner
                active
                onDetected={
                  validateValue
                }
              />
            ) : (
              <div style={styles.codePanel}>
                <label style={styles.label}>
                  Código do cliente
                </label>

                <input
                  autoFocus
                  inputMode="numeric"
                  maxLength="6"
                  placeholder="000000"
                  value={credential}
                  onChange={(event) =>
                    setCredential(
                      event.target.value
                        .replace(
                          /\D/g,
                          ""
                        )
                        .slice(0, 6)
                    )
                  }
                  style={styles.input}
                />

                <button
                  type="button"
                  disabled={loading}
                  style={styles.primary}
                  onClick={() =>
                    validateValue(
                      credential
                    )
                  }
                >
                  {loading
                    ? "Validando..."
                    : "Validar código"}
                </button>
              </div>
            )}
          </>
        )}

        {validated && (
          <div style={styles.confirmArea}>
            <div style={styles.packageCard}>
              <span style={styles.valid}>
                {manual ? "📦 Aguardando retirada" : "✅ Credencial válida"}
              </span>

              <h3 style={styles.packageTitle}>
                {packageRecord?.type ??
                  "Encomenda"}
              </h3>

              <div style={styles.infoGrid}>
                <span>
                  🏢 Unidade:{" "}
                  <strong>
                    {apartmentLabel ||
                      "-"}
                  </strong>
                </span>

                <span>
                  🚚 Transportadora:{" "}
                  <strong>
                    {packageRecord?.carrier ||
                      "Não informada"}
                  </strong>
                </span>

                <span>
                  🔖 Rastreio:{" "}
                  <strong>
                    {packageRecord?.trackingCode ||
                      "Não informado"}
                  </strong>
                </span>

                <span>
                  🕒 Recebida:{" "}
                  <strong>
                    {packageRecord?.receivedAt
                      ? new Date(
                          packageRecord.receivedAt
                        ).toLocaleString(
                          "pt-BR"
                        )
                      : "-"}
                  </strong>
                </span>
              </div>
            </div>

            <div style={styles.question}>
              <label style={styles.label} htmlFor="ic-quem-retira">
                Quem está retirando?
              </label>

              <select
                id="ic-quem-retira"
                value={quemRetira}
                onChange={(event) => setQuemRetira(event.target.value)}
                style={styles.input}
              >
                <option value="">Selecione</option>
                {moradoresDaUnidade.map((resident) => (
                  <option key={resident.id} value={resident.id}>
                    {resident.name}
                    {resident.document ? ` • ${resident.document}` : ""}
                  </option>
                ))}
                <option value="OTHER">Outra pessoa (não cadastrada)</option>
              </select>

              <small style={styles.hint}>
                {manual
                  ? "Sem código: informe quem está retirando e o motivo. Os moradores da unidade são avisados da baixa."
                  : "Quem apresentou o QR ou o código pode retirar: qualquer morador da unidade ou outra pessoa."}
              </small>
            </div>

            {quemRetira === "OTHER" && (
              <div style={styles.thirdPartyGrid}>
                <input
                  aria-label="Nome de quem está retirando"
                  placeholder="Nome e sobrenome *"
                  value={thirdParty.name}
                  onChange={(event) => setThirdParty({ ...thirdParty, name: event.target.value })}
                  style={styles.input}
                />
                <input
                  aria-label="Documento de quem está retirando"
                  placeholder={manual ? "Documento (CPF/RG) *" : "Documento (opcional)"}
                  value={thirdParty.document}
                  onChange={(event) => setThirdParty({ ...thirdParty, document: event.target.value })}
                  style={styles.input}
                />
                <input
                  aria-label="Bloco onde reside (opcional)"
                  placeholder="Bloco onde reside (opcional)"
                  value={thirdParty.block}
                  onChange={(event) => setThirdParty({ ...thirdParty, block: event.target.value })}
                  style={styles.input}
                />
                <input
                  aria-label="Apartamento onde reside (opcional)"
                  placeholder="Apartamento onde reside (opcional)"
                  value={thirdParty.apartment}
                  onChange={(event) => setThirdParty({ ...thirdParty, apartment: event.target.value })}
                  style={styles.input}
                />
              </div>
            )}

{manual && (
              <label style={{display: "grid", gap: 6, marginTop: 12, fontWeight: 800, color: "var(--ic-primary-deep)"}}>
                Motivo da retirada sem código *
                <textarea
                  style={{...styles.input, boxSizing: "border-box", width: "100%"}}
                  rows={2}
                  maxLength={300}
                  placeholder="Ex.: morador sem celular no momento; código não chegou"
                  value={manualReason}
                  disabled={loading}
                  onChange={(e) => setManualReason(e.target.value)}
                />
              </label>
            )}
            <label style={{display: "grid", gap: 6, marginTop: 12}}>
              Observação da retirada (opcional)
              <textarea style={{...styles.input, boxSizing: "border-box", width: "100%"}} rows={3} maxLength={400} value={pickupNote} disabled={loading} onChange={e => setPickupNote(e.target.value)} />
            </label>
            <div style={styles.footer}>
              <button
                type="button"
                style={styles.secondary}
onClick={() => {
                  if (manual && expectedPackageId) {
                    onClose?.();
                    return;
                  }
                  setValidated(null);
                  setCredential("");
                }}
              >
                Voltar
              </button>

              <div style={styles.proofBox}>
              <div>
                <strong>📷 Comprovante de entrega (opcional)</strong>
                <p style={styles.proofText}>Anexe uma foto do pacote ou comprovante. A imagem é compactada antes do envio.</p>
              </div>
              <label style={styles.fileLabel}>
                {deliveryProofName ? "✓ Foto pronta" : "Selecionar foto"}
                <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" style={{display:"none"}} onChange={(e)=>handleProofFile(e.target.files?.[0])} />
              </label>
            </div>

            <button
                type="button"
                disabled={loading}
                style={styles.primary}
                onClick={confirm}
              >
{loading
                  ? "Confirmando..."
                  : manual
                    ? "Confirmar retirada sem código"
                    : "Confirmar retirada"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const styles = {
  overlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(17,24,39,0.62)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "20px",
    zIndex: 9999,
  },

  modal: {
    width: "min(720px,100%)",
    maxHeight: "94vh",
    overflowY: "auto",
    background:
      "linear-gradient(180deg,#ffffff,#fbfaff)",
    border: "1px solid var(--ic-primary-border-soft)",
    borderRadius: "30px",
    padding: "26px",
    boxShadow:
      "0 30px 90px rgb(var(--ic-primary-deepest-rgb) / 0.32)",
    fontFamily: "Arial",
  },

  header: {
    display: "flex",
    justifyContent: "space-between",
    gap: "18px",
    alignItems: "flex-start",
    marginBottom: "20px",
  },

  badge: {
    display: "inline-block",
    background: "var(--ic-primary-soft)",
    color: "var(--ic-primary)",
    border: "1px solid var(--ic-primary-border-soft)",
    padding: "7px 11px",
    borderRadius: "999px",
    fontSize: "11px",
    fontWeight: "900",
  },

  title: {
    margin: "12px 0 0",
    color: "var(--ic-primary-deep)",
    fontSize: "27px",
  },

  subtitle: {
    color: "#6b7280",
    lineHeight: 1.5,
    marginBottom: 0,
  },

  close: {
    border: "none",
    background: "var(--ic-primary-soft)",
    color: "var(--ic-primary-strong)",
    width: "40px",
    height: "40px",
    borderRadius: "14px",
    cursor: "pointer",
    fontSize: "24px",
  },

  codePanel: {
    background: "var(--ic-primary-soft-3)",
    border: "1px solid var(--ic-primary-border-soft)",
    borderRadius: "22px",
    padding: "20px",
  },

  label: {
    display: "block",
    color: "var(--ic-primary-deep)",
    fontWeight: "900",
    fontSize: "13px",
    margin: "0 0 8px",
  },

  input: {
    width: "100%",
    boxSizing: "border-box",
    padding: "14px",
    borderRadius: "15px",
    border: "1px solid var(--ic-primary-border)",
    outline: "none",
    background: "white",
    color: "#111827",
    marginBottom: "12px",
  },

  primary: {
    border: "none",
    borderRadius: "15px",
    padding: "14px 18px",
    background:
      "linear-gradient(135deg,var(--ic-primary-strong),var(--ic-primary-light))",
    color: "white",
    fontWeight: "900",
    cursor: "pointer",
  },

  secondary: {
    border: "1px solid var(--ic-primary-border-soft)",
    borderRadius: "15px",
    padding: "14px 18px",
    background: "white",
    color: "var(--ic-primary-strong)",
    fontWeight: "900",
    cursor: "pointer",
  },

  confirmArea: {
    display: "grid",
    gap: "16px",
  },

  packageCard: {
    background:
      "linear-gradient(135deg,var(--ic-primary-deep),var(--ic-primary))",
    color: "white",
    borderRadius: "22px",
    padding: "20px",
  },

  valid: {
    background: "rgba(255,255,255,0.15)",
    padding: "7px 10px",
    borderRadius: "999px",
    fontSize: "11px",
    fontWeight: "900",
  },

  packageTitle: {
    margin: "14px 0",
    fontSize: "24px",
  },

  infoGrid: {
    display: "grid",
    gap: "8px",
    fontSize: "13px",
    color: "var(--ic-primary-soft-4)",
  },

  question: {
    background: "var(--ic-primary-soft-3)",
    border: "1px solid var(--ic-primary-soft-2)",
    borderRadius: "18px",
    padding: "16px",
  },

  choiceRow: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "10px",
  },

  choice: {
    padding: "13px",
    borderRadius: "14px",
    border: "1px solid var(--ic-primary-border)",
    background: "white",
    color: "var(--ic-primary-strong)",
    fontWeight: "900",
    cursor: "pointer",
  },

  choiceActive: {
    background:
      "linear-gradient(135deg,var(--ic-primary-strong),var(--ic-primary-light))",
    color: "white",
  },

  personCard: {
    background: "var(--ic-primary-soft-3)",
    border: "1px solid var(--ic-primary-border-soft)",
    borderRadius: "18px",
    padding: "16px",
  },

  personType: {
    display: "block",
    color: "var(--ic-primary-dark)",
    fontSize: "11px",
    fontWeight: "900",
    marginBottom: "7px",
  },

  personName: {
    color: "var(--ic-primary-deep)",
    fontSize: "18px",
  },

  warning: {
    background: "#fff7ed",
    color: "#9a3412",
    border: "1px solid #fed7aa",
    borderRadius: "14px",
    padding: "12px",
    fontSize: "12px",
  },

  hint: { display: "block", marginTop: "6px", color: "var(--ic-text-muted, #64748b)", fontSize: "12px", lineHeight: 1.4 },

  thirdPartyGrid: {
    marginTop: "10px",
    display: "grid",
    gridTemplateColumns:
      "repeat(auto-fit,minmax(220px,1fr))",
    gap: "10px",
  },

  footer: {
    display: "flex",
    justifyContent: "flex-end",
    gap: "10px",
    flexWrap: "wrap",
  },
  proofBox: { marginTop: "18px", padding: "16px", borderRadius: "16px", border: "1px solid var(--ic-primary-border-soft)", background: "linear-gradient(135deg,var(--ic-primary-soft-3),#ffffff)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "14px", flexWrap: "wrap" },
  proofText: { margin: "5px 0 0", color: "#6b7280", fontSize: "12px", lineHeight: 1.45 },
  fileLabel: { cursor: "pointer", background: "var(--ic-primary-strong)", color: "white", padding: "10px 13px", borderRadius: "11px", fontSize: "12px", fontWeight: "800", whiteSpace: "nowrap" },
};

export default PackagePickupModal;
