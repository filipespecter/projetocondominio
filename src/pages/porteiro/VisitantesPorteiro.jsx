import VisitaSemCodigoModal from "../../components/Porteiro/VisitaSemCodigoModal.jsx";
import { useEffect, useState } from "react";
import { notify } from "../../components/GlobalDialogs.jsx";
import authApi from "../../Services/authApi.js";
import { mascaraDocumentoDigitando, finalizarDocumento, mascaraTelefone } from "../../utils/mascaras.js";
import { rotuloUnidade } from "../../utils/unidade.js";
import { dataHora } from "../../utils/porteiro.js";
import visitorApi from "../../Services/visitorApi.js";
import QrCameraScanner from "../../components/Porteiro/QrCameraScanner.jsx";

function VisitantesPorteiro() {
  const estadoInicial = {
    nome: "",
    apartamento: "",
    observacao: "",
    tipoVisitante: "Pessoa comum",
    documento: "",
    telefone: ""
  };

  const [visitantes, setVisitantes] = useState([]);
  const [apartamentos, setApartamentos] = useState([]);
  const [moradores, setMoradores] = useState([]);
  const [form, setForm] = useState(estadoInicial);
  const [porteiro, setPorteiro] = useState(null);
  const [busca, setBusca] = useState("");
  const [filtroStatus, setFiltroStatus] = useState("Todos");
  const [qrToken, setQrToken] = useState("");
  const [qrCameraAtiva, setQrCameraAtiva] = useState(false);
  const [qrValidando, setQrValidando] = useState(false);
  const [qrMensagem, setQrMensagem] = useState(null);
  const [qrResultado, setQrResultado] = useState(null);

  const statusFront = {
    WAITING: "Aguardando",
    AUTHORIZED: "Autorizado",
    INSIDE: "Em Visita",
    EXITED: "Saiu",
    DENIED: "Recusado",
    CANCELED: "Cancelado",
  };

  function mapResident(r) {
    return {
      ...r,
      nome: r.user?.name ?? r.name ?? "",
      apartamento:
        r.apartment?.number ?? "",
      apartamentoId:
        r.apartmentId ??
        r.apartment?.id ??
        null,
      moradorPrincipal:
        Boolean(r.isPrimary),
    };
  }

  function mapVisitor(v, residentList = moradores) {
    const resident =
      residentList.find(
        (r) =>
          String(r.apartamentoId) ===
            String(v.apartmentId) &&
          r.moradorPrincipal
      ) ??
      residentList.find(
        (r) =>
          String(r.apartamentoId) ===
          String(v.apartmentId)
      );

    return {
      ...v,
      nome: v.name ?? "",
      documento: v.document ?? "",
      apartamento:
        v.apartment?.number ??
        resident?.apartamento ??
        "",
      unidade:
        rotuloUnidade(v.apartment) ||
        (v.apartment?.number ? `Apto ${v.apartment.number}` : "-"),
      entrada:
        v.enteredAt ? dataHora(v.enteredAt) : "",
      saida:
        v.exitedAt ? dataHora(v.exitedAt) : "",
      convidadoPor:
        v.invitedBy?.user?.name ??
        v.invitedBy?.name ??
        "",
      autorizadoPor:
        v.authorizedBy?.name ??
        v.authorizedBy?.user?.name ??
        "",
      statusBackend:
        v.status,
      apartamentoId:
        v.apartmentId ??
        v.apartment?.id ??
        null,
      morador:
        resident?.nome ?? "",
      tipoVisitante:
        v.visitType ??
        "Pessoa comum",
      observacao:
        v.notes ?? "",
      status:
        statusFront[v.status] ??
        v.status ??
        "Aguardando",
      data:
        v.createdAt
          ? dataHora(v.createdAt)
          : "",
    };
  }

  const [semCodigoAberto, setSemCodigoAberto] = useState(false);

  async function carregarDados() {
    try {
      const [
        user,
        visitorData,
        apartmentData,
        residentData,
      ] = await Promise.all([
        authApi.me(),
        visitorApi.list(),
        visitorApi.apartmentsDirectory(),
        visitorApi.residentsDirectory(),
      ]);

      const mappedResidents =
        (residentData ?? []).map(mapResident);

      setPorteiro({
        ...user,
        nome:
          user?.name ??
          "Porteiro",
      });

      setMoradores(
        mappedResidents
      );

      setApartamentos(
        (apartmentData ?? []).map(
          (ap) => ({
            id: ap.id,
            numero: ap.number ?? "",
            bloco: ap.block ?? "",
          })
        )
      );

      setVisitantes(
        (visitorData ?? []).map((v) =>
          mapVisitor(
            v,
            mappedResidents
          )
        )
      );
    } catch (error) {
      notify(
        error?.message ??
        "Não foi possível carregar a portaria.", "error");
    }
  }

  useEffect(() => {
    carregarDados();
  }, []);

  async function validarConviteQr(tokenRecebido = qrToken) {
    const token = String(tokenRecebido ?? "").trim();

    if (!token) {
      setQrMensagem({
        tipo: "erro",
        texto: "Leia o QR pela câmera ou informe a credencial do convite.",
      });
      return;
    }

    setQrValidando(true);
    setQrMensagem(null);
    setQrResultado(null);

    try {
      const result = await visitorApi.validateInvitation(token);
      setQrResultado(result);
      setQrMensagem({
        tipo: "sucesso",
        texto: "QR válido. A entrada do visitante foi registrada e o convite não poderá ser reutilizado.",
      });
      setQrToken("");
      setQrCameraAtiva(false);
      await carregarDados();
    } catch (error) {
      setQrMensagem({
        tipo: "erro",
        texto:
          error?.details?.[0]?.message ??
          error?.message ??
          "Não foi possível validar o QR do visitante.",
      });
    } finally {
      setQrValidando(false);
    }
  }

  function limparFormulario() {
    setForm(estadoInicial);
  }

  // 28/12/2026: reaproveitar o cadastro de quem já visitou (ex.: obra/reforma toda semana).
  // Os dados vêm das visitas já registradas; o porteiro só confere o apartamento e registra.
  function usarDadosDoVisitante(v, rolar = false) {
    setForm({
      ...estadoInicial,
      nome: v.nome ?? "",
      documento: v.documento ?? "",
      telefone: v.phone ?? "",
      tipoVisitante: v.tipoVisitante || "Pessoa comum",
      apartamento: v.apartamentoId ? String(v.apartamentoId) : "",
    });
    notify(`Dados de ${v.nome} preenchidos. Confira o apartamento e toque em Cadastrar visitante.`, "info");
    if (rolar) document.getElementById("ic-novo-visitante")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function buscarApartamento(apartamento) {
    return (
      apartamentos.find(
        (ap) =>
          String(ap.id) ===
          String(apartamento)
      ) ?? {}
    );
  }

  async function cadastrarVisitante() {
    if (
      form.nome.trim().length < 2 ||
      !form.apartamento
    ) {
      notify(
        "Informe nome e apartamento.", "error");
      return;
    }

    if (
      form.tipoVisitante === "Prestador de serviço" &&
      !form.documento?.trim()
    ) {
      notify("Informe o documento do prestador de serviço.", "error");
      return;
    }

    const apartment =
      buscarApartamento(
        form.apartamento
      );

    if (!apartment?.id) {
      notify(
        "Apartamento não encontrado.", "error");
      return;
    }

    try {
      await visitorApi.create({
        apartmentId:
          apartment.id,
        name:
          form.nome.trim(),
        document:
          form.documento?.trim() ||
          null,
        phone:
          form.telefone?.trim() ||
          null,
        visitType:
          form.tipoVisitante?.trim() ||
          null,
        vehicle: null,
        plate: null,
        notes:
          form.observacao?.trim() ||
          null,
        expectedAt: null,
      });

      limparFormulario();
      await carregarDados();
    } catch (error) {
      notify(
        error?.message ??
        "Não foi possível cadastrar o visitante.", "error");
    }
  }

  async function alterarStatus(
    id,
    novoStatus
  ) {
    try {
      if (
        novoStatus === "Autorizado"
      ) {
        await visitorApi.authorize(id);
      } else if (
        novoStatus === "Em Visita"
      ) {
        await visitorApi.registerEntry(id);
      } else if (
        novoStatus === "Saiu"
      ) {
        await visitorApi.registerExit(id);
      } else if (
        novoStatus === "Bloqueado"
      ) {
        await visitorApi.deny(id);
      }

      await carregarDados();
    } catch (error) {
      notify(
        error?.message ??
        "Não foi possível alterar a situação.", "error");
    }
  }


  function obterStatus(status) {
    if (status === "Aguardando") {
      return {
        texto: "Aguardando",
        fundo: "#fef3c7",
        cor: "#92400e"
      };
    }

    if (status === "Autorizado") {
      return {
        texto: "Autorizado",
        fundo: "#dcfce7",
        cor: "#166534"
      };
    }

    if (status === "Em Visita") {
      return {
        texto: "Em Visita",
        fundo: "#dbeafe",
        cor: "#1d4ed8"
      };
    }

    if (status === "Saiu") {
      return {
        texto: "Saiu",
        fundo: "#f3f4f6",
        cor: "#4b5563"
      };
    }

    if (status === "Cancelado") {
      return {
        texto: "Cancelado",
        fundo: "#f3f4f6",
        cor: "#4b5563"
      };
    }

    if (status === "Recusado" || status === "Bloqueado") {
      return {
        texto: "Recusado",
        fundo: "#fee2e2",
        cor: "#b91c1c"
      };
    }

    return {
      texto: status,
      fundo: "var(--ic-primary-soft-4)",
      cor: "#111827"
    };
  }

  const termoReuso = form.nome.trim().toLowerCase();
  const docReuso = String(form.documento ?? "").replace(/\D/g, "");
  const sugestoesVisitante = (termoReuso.length >= 2 || docReuso.length >= 4)
    ? Object.values(visitantes.reduce((acc, v) => {
        const nomeOk = termoReuso.length >= 2 && v.nome?.toLowerCase().includes(termoReuso);
        const docOk = docReuso.length >= 4 && String(v.documento ?? "").replace(/\D/g, "").includes(docReuso);
        if (!nomeOk && !docOk) return acc;
        const chave = `${v.nome?.trim().toLowerCase()}|${String(v.documento ?? "").replace(/\D/g, "")}`;
        if (!acc[chave] || new Date(v.createdAt) > new Date(acc[chave].createdAt)) acc[chave] = v;
        return acc;
      }, {})).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 5)
        .filter((v) => !(v.nome === form.nome && (v.documento ?? "") === (form.documento ?? "")))
    : [];

  const visitantesFiltrados =
    visitantes.filter((item) => {
      const texto =
        busca.toLowerCase();

      const correspondeBusca =
        item.nome?.toLowerCase().includes(texto) ||
        item.apartamento?.toLowerCase().includes(texto) ||
        item.tipoVisitante?.toLowerCase().includes(texto) ||
        item.documento?.toLowerCase().includes(texto);

      return (
        correspondeBusca &&
        (
          filtroStatus === "Todos" ||
          item.status === filtroStatus
        )
      );
    });

  const aguardando =
    visitantes.filter(
      (v) => v.status === "Aguardando"
    ).length;

  const liberados =
    visitantes.filter(
      (v) => v.status === "Autorizado"
    ).length;

  const dentro =
    visitantes.filter(
      (v) => v.status === "Em Visita"
    ).length;

  const saiu =
    visitantes.filter(
      (v) => v.status === "Saiu"
    ).length;

    return (
    <div style={styles.container}>
      <div style={styles.hero}>
        <div>
          <span style={styles.heroBadge}>
            🚶 Controle de acesso
          </span>

          <h1 style={styles.title}>
            Visitantes da Portaria
          </h1>

          <p style={styles.subtitle}>
            Registre visitantes, libere entradas, acompanhe saídas
            e mantenha o plantão organizado em tempo real.
          </p>

          {porteiro && (
            <div style={styles.userLine}>
              <span style={styles.statusDot}></span>

              <span>
                Porteiro responsável:{" "}
                <strong>
                  {porteiro.nome}
                </strong>
              </span>
            </div>
          )}
        </div>

        <div style={styles.heroPanel}>
          <p style={styles.heroLabel}>
            Dentro agora
          </p>

          <h3 style={styles.heroNumber}>
            {dentro}
          </h3>

          <span style={styles.heroStatus}>
            Visitantes ativos
          </span>
        </div>
      </div>

      <div className="ic-por-stats" style={styles.cards}>
        <div style={styles.cardPrimary}>
          <div>
            <p style={styles.cardLabelLight}>
              Aguardando
            </p>

            <h2 style={styles.cardNumberLight}>
              {aguardando}
            </h2>

            <span style={styles.cardHintLight}>
              aguardando autorização
            </span>
          </div>

          <div style={styles.cardIconLight}>
            ⏳
          </div>
        </div>

        <div style={styles.card}>
          <div style={styles.cardIconBlue}>
            🔓
          </div>

          <div>
            <p style={styles.cardLabel}>
              Autorizados
            </p>

            <h2 style={styles.cardNumberBlue}>
              {liberados}
            </h2>
          </div>
        </div>

        <div style={styles.card}>
          <div style={styles.cardIconGreen}>
            🚶
          </div>

          <div>
            <p style={styles.cardLabel}>
              Dentro
            </p>

            <h2 style={styles.cardNumberGreen}>
              {dentro}
            </h2>
          </div>
        </div>

        <div style={styles.card}>
          <div style={styles.cardIconDark}>
            ✅
          </div>

          <div>
            <p style={styles.cardLabel}>
              Saíram
            </p>

            <h2 style={styles.cardNumberDark}>
              {saiu}
            </h2>
          </div>
        </div>
      </div>

      <div style={styles.formCard}>
        <div style={styles.sectionHeader}>
          <div>
            <h2 style={styles.sectionTitle}>
              Validar convite por QR
            </h2>

            <p style={styles.sectionSubtitle}>
              Leia o QR enviado pelo morador. A validação ocorre no backend e o convite é consumido uma única vez.
            </p>
          </div>

          <span style={styles.sectionBadge}>
            Acesso antecipado
          </span>
        </div>

        <div style={styles.formGrid}>
          <input
            placeholder="Cole ou digite a credencial do QR"
            aria-label="Credencial do QR"
            value={qrToken}
            onChange={(e) => setQrToken(e.target.value)}
            style={styles.input}
            autoComplete="off"
          />

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: "10px", alignItems: "stretch" }}>
            <button
              type="button"
              style={{ ...styles.button, marginTop: 0 }}
              disabled={qrValidando}
              onClick={() => validarConviteQr()}
            >
              {qrValidando ? "Validando..." : "Validar QR"}
            </button>

            <button
              type="button"
style={{ ...styles.gray, background: "var(--ic-primary-soft)", color: "var(--ic-primary-dark)", border: "1px solid var(--ic-primary-border-soft)", padding: "15px", borderRadius: "16px", fontWeight: "800" }}
              onClick={() => {
                setQrMensagem(null);
                setQrCameraAtiva((value) => !value);
              }}
            >
{qrCameraAtiva ? "Fechar câmera" : "Ler pela câmera"}
            </button>

            <button
              type="button"
              style={{ ...styles.gray, background: "#fff", color: "var(--ic-primary-dark)", border: "1px dashed var(--ic-primary)", padding: "15px", borderRadius: "16px", fontWeight: "800" }}
              onClick={() => setSemCodigoAberto(true)}
            >
              📝 Entrada sem código
            </button>
          </div>
        </div>

        {semCodigoAberto && (
          <VisitaSemCodigoModal onClose={() => setSemCodigoAberto(false)} onCompleted={carregarDados} />
        )}

        {qrCameraAtiva && (
          <div style={{ marginTop: "16px" }}>
            <QrCameraScanner
              active={qrCameraAtiva}
              onDetected={(value) => {
                setQrToken(value);
                validarConviteQr(value);
              }}
            />
          </div>
        )}

        {qrMensagem && (
          <div
            style={{
              marginTop: "14px",
              padding: "12px 14px",
              borderRadius: "12px",
              background: qrMensagem.tipo === "sucesso" ? "#dcfce7" : "#fee2e2",
              color: qrMensagem.tipo === "sucesso" ? "#166534" : "#991b1b",
              fontWeight: 700,
              fontSize: "13px",
            }}
          >
            {qrMensagem.texto}
          </div>
        )}

        {qrResultado && (
          <div style={{ ...styles.infoGrid, marginTop: "14px" }}>
            <div style={styles.infoItem}>
              <span style={styles.infoLabel}>Visitante</span>
              <strong>{qrResultado.name}</strong>
            </div>
            <div style={styles.infoItem}>
              <span style={styles.infoLabel}>Apartamento</span>
              <strong>{qrResultado.apartment?.number ?? "-"}</strong>
            </div>
            <div style={styles.infoItem}>
              <span style={styles.infoLabel}>Morador responsável</span>
              <strong>{qrResultado.responsibleResident?.name ?? "-"}</strong>
            </div>
            <div style={styles.infoItem}>
              <span style={styles.infoLabel}>Situação</span>
              <strong>Entrada registrada</strong>
            </div>
          </div>
        )}
      </div>

      <div style={styles.formCard} id="ic-novo-visitante">
        <div style={styles.sectionHeader}>
          <div>
            <h2 style={styles.sectionTitle}>
              Novo visitante
            </h2>

            <p style={styles.sectionSubtitle}>
              Preencha os dados para registrar uma nova entrada.
            </p>
          </div>

          <span style={styles.sectionBadge}>
            Registro rápido
          </span>
        </div>

        <div style={styles.formGrid}>
          <label style={styles.field}>
            <span style={styles.fieldLabel}>Nome do visitante *</span>
            <input
              required
              minLength={2}
              placeholder="Ex.: Maria Souza"
              value={form.nome}
              onChange={(e) => setForm({ ...form, nome: e.target.value })}
              style={styles.input}
            />
          </label>

          {sugestoesVisitante.length > 0 && (
            <div style={styles.reusoBox} role="group" aria-label="Visitantes já cadastrados">
              <span style={styles.reusoTitulo}>Já visitou o condomínio — usar os dados:</span>
              {sugestoesVisitante.map((v) => (
                <button key={v.id} type="button" style={styles.reusoItem} onClick={() => usarDadosDoVisitante(v)}>
                  <strong>{v.nome}</strong>
                  <span>{[v.documento && `Doc. ${v.documento}`, v.unidade !== "-" && `última visita: ${v.unidade}`, v.data].filter(Boolean).join(" · ")}</span>
                </button>
              ))}
            </div>
          )}

          <label style={styles.field}>
            <span style={styles.fieldLabel}>Apartamento *</span>
            <select
              required
              value={form.apartamento}
              onChange={(e) => setForm({ ...form, apartamento: e.target.value })}
              style={styles.input}
            >
              <option value="">Selecione o apartamento</option>
              {apartamentos.map((ap) => (
                <option key={ap.id} value={ap.id}>
                  {rotuloUnidade({ block: ap.bloco, number: ap.numero })}
                </option>
              ))}
            </select>
          </label>

          <label style={styles.field}>
            <span style={styles.fieldLabel}>Tipo de visita</span>
            <select
              value={form.tipoVisitante}
              onChange={(e) => setForm({ ...form, tipoVisitante: e.target.value })}
              style={styles.input}
            >
              <option>Pessoa comum</option>
              <option>Prestador de serviço</option>
            </select>
          </label>

          <label style={styles.field}>
            <span style={styles.fieldLabel}>
              Documento{form.tipoVisitante === "Prestador de serviço" ? " *" : " (opcional)"}
            </span>
            <input
              maxLength={20}
              placeholder="CPF ou RG"
              value={form.documento}
              onChange={(e) => setForm({ ...form, documento: mascaraDocumentoDigitando(e.target.value) })}
              onBlur={(e) => setForm((atual) => ({ ...atual, documento: finalizarDocumento(e.target.value) }))}
              style={styles.input}
            />
          </label>

          <label style={styles.field}>
            <span style={styles.fieldLabel}>Telefone (opcional)</span>
            <input
              inputMode="tel"
              maxLength={20}
              placeholder="(85) 99999-9999"
              value={form.telefone}
              onChange={(e) => setForm({ ...form, telefone: mascaraTelefone(e.target.value) })}
              style={styles.input}
            />
          </label>
        </div>

        <label style={{ ...styles.field, marginTop: "14px" }}>
          <span style={styles.fieldLabel}>Observação</span>
          <textarea
            placeholder="Ex.: Entrega de documentos, aguardar na recepção"
            value={form.observacao}
            onChange={(e) => setForm({ ...form, observacao: e.target.value })}
            style={{ ...styles.textarea, marginTop: 0 }}
          />
        </label>

        <button
          style={styles.button}
          onClick={cadastrarVisitante}
        >
          Cadastrar visitante
        </button>
      </div>

      <div style={styles.listCard}>
        <div style={styles.listHeader}>
          <div>
            <h2 style={styles.sectionTitle}>
              Registros de visitantes
            </h2>

            <p style={styles.sectionSubtitle}>
              Controle operacional de entradas e saídas.
            </p>
          </div>

          <div style={styles.filters}>
            <input
              placeholder="Buscar visitante..."
              value={busca}
              onChange={(e) =>
                setBusca(e.target.value)
              }
              style={styles.search}
            />

            <select
              value={filtroStatus}
              onChange={(e) =>
                setFiltroStatus(e.target.value)
              }
              style={styles.filter}
            >
              <option>Todos</option>
              <option value="Aguardando">Aguardando</option>
              <option value="Autorizado">Autorizado</option>
              <option value="Em Visita">Em Visita</option>
              <option value="Saiu">Saiu</option>
              <option value="Recusado">Recusado</option>
              <option value="Cancelado">Cancelado</option>
            </select>
          </div>
        </div>

        {visitantesFiltrados.length === 0 ? (
          <div style={styles.empty}>
            <div style={styles.emptyIcon}>
              📭
            </div>

            <h3 style={styles.emptyTitle}>
              Nenhum visitante encontrado
            </h3>

            <p style={styles.emptyText}>
              Os registros aparecerão aqui conforme forem cadastrados.
            </p>
          </div>
        ) : (
          <div style={styles.grid}>
            {visitantesFiltrados.map((item) => {
              const status = obterStatus(item.status);

              return (
                <div
                  key={item.id}
                  style={styles.visitorCard}
                >
                  <div style={styles.cardTop}>
                    <div>
                      <span
                        style={{
                          ...styles.statusBadge,
                          background: status.fundo,
                          color: status.cor
                        }}
                      >
                        {status.texto}
                      </span>

                      <h3 style={styles.nome}>
                        {item.nome}
                      </h3>
                    </div>

                    <div style={styles.visitorIcon}>
                      🚶
                    </div>
                  </div>

                  <div style={styles.infoGrid}>
                    <div style={styles.infoItem}>
                      <span style={styles.infoLabel}>Unidade</span>
                      <strong>{item.unidade}</strong>
                    </div>

                    <div style={styles.infoItem}>
                      <span style={styles.infoLabel}>Morador</span>
                      <strong>{item.morador || "-"}</strong>
                    </div>

                    <div style={styles.infoItem}>
                      <span style={styles.infoLabel}>Tipo</span>
                      <strong>{item.tipoVisitante}</strong>
                    </div>

                    {item.entrada && (
                      <div style={styles.infoItem}>
                        <span style={styles.infoLabel}>Entrada</span>
                        <strong>{item.entrada}</strong>
                      </div>
                    )}

                    {item.saida && (
                      <div style={styles.infoItem}>
                        <span style={styles.infoLabel}>Saída</span>
                        <strong>{item.saida}</strong>
                      </div>
                    )}
                  </div>

                  {item.documento && (
                    <p style={styles.documento}>
                      Documento: {item.documento}
                    </p>
                  )}

                  {item.observacao && (
                    <p style={styles.obs}>
                      {item.observacao}
                    </p>
                  )}

                  <p style={styles.porteiroInfo}>
                    {item.convidadoPor
                      ? <>Convite de <strong>{item.convidadoPor}</strong></>
                      : <>Registrado na portaria</>}
                    {" • "}{item.data || "-"}
                    {item.autorizadoPor && <> • Autorizado por <strong>{item.autorizadoPor}</strong></>}
                  </p>

                  {["EXITED", "CANCELED"].includes(item.statusBackend) && (
                    <div style={styles.actions}>
                      <button style={{ ...styles.blue, gridColumn: "1 / -1" }} onClick={() => usarDadosDoVisitante(item, true)}>
                        Nova visita com estes dados
                      </button>
                    </div>
                  )}

                  {/* Ações conforme a situação do visitante */}
                  {["WAITING", "AUTHORIZED", "INSIDE"].includes(item.statusBackend) && (
                    <div style={styles.actions}>
                      {item.statusBackend === "WAITING" && (
                        <>
                          <button style={styles.blue} onClick={() => alterarStatus(item.id, "Autorizado")}>
                            Autorizar
                          </button>
                          <button style={styles.red} onClick={() => alterarStatus(item.id, "Bloqueado")}>
                            Recusar
                          </button>
                        </>
                      )}

                      {item.statusBackend === "AUTHORIZED" && (
                        <button style={{ ...styles.green, gridColumn: "1 / -1" }} onClick={() => alterarStatus(item.id, "Em Visita")}>
                          Registrar entrada
                        </button>
                      )}

                      {item.statusBackend === "INSIDE" && (
                        <button style={{ ...styles.gray, gridColumn: "1 / -1" }} onClick={() => alterarStatus(item.id, "Saiu")}>
                          Registrar saída
                        </button>
                      )}
                    </div>
                  )}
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
  reusoBox: { gridColumn: "1 / -1", display: "grid", gap: "6px", padding: "10px", borderRadius: "12px", background: "#f5f0ff", border: "1px solid #e2d4f7" },
  reusoTitulo: { fontSize: "0.82rem", fontWeight: 700, color: "#4c1d95" },
  reusoItem: { display: "grid", gap: "2px", textAlign: "left", padding: "9px 12px", borderRadius: "10px", border: "1px solid #ddd0f3", background: "#fff", cursor: "pointer", fontSize: "0.86rem", color: "#1f2937", minHeight: "44px", overflowWrap: "anywhere" },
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
    boxShadow:
      "0 0 0 5px rgb(var(--ic-primary-bright-rgb) / 0.18)"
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

  cardIconGreen: {
    width: "54px",
    height: "54px",
    borderRadius: "18px",
    background: "var(--ic-primary-soft)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "27px"
  },

  cardIconDark: {
    width: "54px",
    height: "54px",
    borderRadius: "18px",
    background: "var(--ic-primary-soft-4)",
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

  cardNumberGreen: {
    margin: "8px 0 0",
    color: "var(--ic-primary)",
    fontSize: "34px"
  },

  cardNumberDark: {
    margin: "8px 0 0",
    color: "#374151",
    fontSize: "34px"
  },

  formCard: {
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.08),transparent 34%), white",
    borderRadius: "28px",
    padding: "26px",
    marginBottom: "26px",
    boxShadow:
      "0 18px 45px rgba(88,28,135,0.09)",
    border: "1px solid var(--ic-primary-soft-2)"
  },

  sectionHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "18px",
    marginBottom: "20px"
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

  sectionBadge: {
    background: "var(--ic-primary-soft-3)",
    color: "var(--ic-primary)",
    padding: "9px 13px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "800",
    whiteSpace: "nowrap"
  },

  field: {
    display: "flex",
    flexDirection: "column",
    gap: "6px",
    minWidth: 0
  },

  fieldLabel: {
    fontSize: "12px",
    fontWeight: "800",
    color: "#4b5563"
  },

  formGrid: {
    display: "grid",
    gridTemplateColumns:
      "repeat(auto-fit,minmax(220px,1fr))",
    gap: "14px"
  },

  input: {
    width: "100%",
    padding: "14px 15px",
    borderRadius: "15px",
    border: "1px solid var(--ic-primary-border)",
    outline: "none",
    fontSize: "14px",
    background: "#fbfaff",
    boxSizing: "border-box"
  },

  textarea: {
    width: "100%",
    minHeight: "95px",
    padding: "14px 15px",
    borderRadius: "15px",
    border: "1px solid var(--ic-primary-border)",
    outline: "none",
    fontSize: "14px",
    background: "#fbfaff",
    boxSizing: "border-box",
    marginTop: "14px",
    resize: "vertical",
    fontFamily: "Arial"
  },

  button: {
    marginTop: "14px",
    width: "100%",
    background:
      "linear-gradient(135deg,var(--ic-primary-strong),var(--ic-primary-light))",
    color: "white",
    border: "none",
    padding: "15px",
    borderRadius: "16px",
    cursor: "pointer",
    fontWeight: "800",
    boxShadow:
      "0 12px 25px rgb(var(--ic-primary-rgb) / 0.18)"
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
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "18px",
    marginBottom: "22px"
  },

  filters: {
    display: "flex",
    gap: "10px"
  },

  search: {
    padding: "13px 14px",
    borderRadius: "15px",
    border: "1px solid var(--ic-primary-border)",
    outline: "none",
    background: "#fbfaff",
    minWidth: "230px"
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

  visitorCard: {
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
    gap: "14px",
    alignItems: "flex-start",
    marginBottom: "16px"
  },

  statusBadge: {
    display: "inline-block",
    padding: "7px 11px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "800",
    marginBottom: "10px"
  },

  nome: {
    margin: 0,
    color: "#111827",
    fontSize: "21px"
  },

  visitorIcon: {
    width: "48px",
    height: "48px",
    borderRadius: "17px",
    background: "var(--ic-primary-soft)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "24px"
  },

  infoGrid: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "10px",
    marginBottom: "14px"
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

  documento: {
    background: "var(--ic-primary-soft-3)",
    border: "1px solid var(--ic-primary-border-soft)",
    color: "var(--ic-primary-strong)",
    padding: "12px",
    borderRadius: "14px",
    fontSize: "13px",
    fontWeight: "700"
  },

  obs: {
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.08),transparent 34%), white",
    border: "1px solid var(--ic-primary-soft-2)",
    borderRadius: "14px",
    padding: "12px",
    color: "#374151",
    fontStyle: "italic",
    lineHeight: "1.5"
  },

  porteiroInfo: {
    color: "#6b7280",
    fontSize: "13px",
    marginTop: "14px"
  },

  actions: {
    display: "grid",
    gridTemplateColumns: "repeat(2,1fr)",
    gap: "10px",
    marginTop: "16px"
  },

  blue: {
    background: "var(--ic-primary)",
    color: "white",
    border: "none",
    padding: "11px",
    borderRadius: "13px",
    cursor: "pointer",
    fontWeight: "800"
  },

  green: {
    background: "var(--ic-primary-light)",
    color: "white",
    border: "none",
    padding: "11px",
    borderRadius: "13px",
    cursor: "pointer",
    fontWeight: "800"
  },

  gray: {
    background: "#6b7280",
    color: "white",
    border: "none",
    padding: "11px",
    borderRadius: "13px",
    cursor: "pointer",
    fontWeight: "800"
  },

  red: {
    background: "#fee2e2",
    color: "#dc2626",
    border: "none",
    padding: "11px",
    borderRadius: "13px",
    cursor: "pointer",
    fontWeight: "800"
  }
};

export default VisitantesPorteiro;