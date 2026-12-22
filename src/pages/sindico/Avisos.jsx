import {FiBell,FiPlus,FiCalendar,FiSearch,FiMoreHorizontal} from "react-icons/fi";
import residentApi from "../../Services/residentApi.js";
import "./GestaoVisual.css";
import { confirmDialog, promptDialog, notify } from "../../components/GlobalDialogs.jsx";
import {
  useEffect,
  useState,
} from "react";

import noticeApi from "../../Services/noticeApi.js";
import occurrenceApi from "../../Services/occurrenceApi.js";
import apartmentApi from "../../Services/apartmentApi.js";
import { rotulo } from "../../utils/rotulosPtBr.js";

function Avisos() {
  const estadoInicialAviso = {
    titulo: "",
    descricao: "",
    prioridade: "Média",
    publico: "Todo o condomínio",
    apartamentoId: "",
    statusPublicacao: "Publicado",
    data:
      new Date()
        .toLocaleDateString(
          "pt-BR"
        ),
  };

  const [received,setReceived]=useState(false);
  const [avisos, setAvisos] =
    useState([]);

  const [apartamentos, setApartamentos] =
    useState([]);

  const [mostrarModal, setMostrarModal] =
    useState(false);

  const [busca, setBusca] =
    useState("");

  const [
    filtroPrioridade,
    setFiltroPrioridade,
  ] = useState("Todas");

  const [
    filtroCategoria,
    setFiltroCategoria,
  ] = useState("Todas");

  const [novoAviso, setNovoAviso] =
    useState(
      estadoInicialAviso
    );

  const [editId, setEditId] =
    useState(null);

  // Texto de resposta separado por comunicação (chave = id do item).
  const [
    respostas,
    setRespostas,
  ] = useState({});

  const textoResposta = (id) =>
    respostas[id] ?? "";

  const definirResposta = (id, texto) =>
    setRespostas((atual) => ({
      ...atual,
      [id]: texto,
    }));

  const limparResposta = (id) =>
    setRespostas((atual) => {
      const copia = { ...atual };
      delete copia[id];
      return copia;
    });

  const priorityFront = {
    URGENT: "Urgente",
    HIGH: "Alta",
    NORMAL: "Média",
    LOW: "Baixa",
  };

  const priorityBack = {
    Urgente: "URGENT",
    Alta: "HIGH",
    Média: "NORMAL",
    Baixa: "LOW",
  };

  const [destinatarios,setDestinatarios]=useState([]);
  const audienceFront = {
    INDIVIDUAL:"Um morador",
    ALL: "Todos",
    RESIDENTS: "Moradores",
    DOORMEN: "Porteiros",
    MANAGERS: "Gestão",
    APARTMENT: "Apartamento",
  };

  const audienceBack = {
    "Um morador":"INDIVIDUAL",
    "Todo o condomínio":"RESIDENTS",
    Todos: "ALL",
    Moradores: "RESIDENTS",
    Porteiros: "DOORMEN",
    Gestão: "MANAGERS",
    Apartamento: "APARTMENT",
  };

  const occurrenceTypeFront = {
    COMPLAINT: "Reclamação",
    SUGGESTION: "Sugestão",
    REQUEST: "Solicitação",
    SECURITY: "Ocorrência",
    MAINTENANCE: "Ocorrência",
    NOISE: "Ocorrência",
    OTHER: "Ocorrência",
  };

  const occurrenceStatusFront = {
    NEW: "Novo",
    IN_REVIEW: "Em Tratamento",
    IN_PROGRESS: "Em Tratamento",
    RESOLVED: "Resolvido",
    CLOSED: "Resolvido",
    CANCELED: "Cancelado",
  };

  function mapNotice(item) {
    return {
      ...item,
      categoria: "Aviso",
      origem: "Síndico",
      titulo:
        item.title ?? "",
      descricao:
        item.message ?? "",
      prioridade:
        priorityFront[
          item.priority
        ] ??
        "Média",
      status:
        item.status ===
          "DRAFT"
          ? "Rascunho"
          : item.status ===
              "ARCHIVED"
            ? "Arquivado"
            : "Publicado",
      publico:
        audienceFront[
          item.audience
        ] ??
        "Todos",
      recipientUserId:item.recipientUserId??"",
      apartamentoId:
        item.apartmentId ??
        "",
      data:
        item.publishedAt ||
        item.createdAt
          ? new Date(
              item.publishedAt ??
              item.createdAt
            ).toLocaleString(
              "pt-BR"
            )
          : "",
    };
  }

  function mapOccurrence(item) {
    return {
      ...item,
      categoria:
        occurrenceTypeFront[
          item.type
        ] ??
        "Ocorrência",
      origem:
        item.createdBy?.role ===
          "RESIDENT"
          ? "Morador"
          : item.createdBy?.role ===
              "DOORMAN"
            ? "Porteiro"
            : "Sistema",
      titulo:
        item.title ??
        "Ocorrência",
      descricao:
        item.description ??
        "",
      prioridade:
        priorityFront[
          item.priority
        ] ??
        "Média",
      status:
        occurrenceStatusFront[
          item.status
        ] ??
        rotulo(item.status),
      data:
        item.createdAt
          ? new Date(
              item.createdAt
            ).toLocaleString(
              "pt-BR"
            )
          : "",
      respostaSindico:
        item.resolution ??
        "",
      // 22/12/2026: código da situação para decidir quais ações aparecem,
      // "ciente" (lida pelo síndico) e as respostas já enviadas.
      statusCodigo: item.status,
      cienteEm: item.readByManagerAt
        ? new Date(item.readByManagerAt).toLocaleString("pt-BR")
        : "",
      respostas: (item.replies ?? []).map((r) => ({
        id: r.id,
        texto: r.message,
        autor: r.author?.name ?? "Síndico",
        data: r.createdAt ? new Date(r.createdAt).toLocaleString("pt-BR") : "",
      })),
      resolvidoEm: item.resolvedAt
        ? new Date(item.resolvedAt).toLocaleString("pt-BR")
        : "",
    };
  }

  async function carregarCentral() {
    try {
      const [
        noticeData,
        occurrenceData,
        apartmentData,
        residents,
      ] = await Promise.all([
        noticeApi.list(),
        occurrenceApi.list(),
        apartmentApi.list(),
        residentApi.directory(),
      ]);

      setDestinatarios(residents??[]);
      setApartamentos(
        apartmentData ?? []
      );

      setAvisos(
        [
          ...(noticeData ?? [])
            .map(mapNotice),
          ...(occurrenceData ?? [])
            .map(
              mapOccurrence
            ),
        ].sort(
          (a, b) =>
            new Date(
              b.createdAt ??
              b.publishedAt ??
              0
            ) -
            new Date(
              a.createdAt ??
              a.publishedAt ??
              0
            )
        )
      );
    } catch (error) {
      notify(
        error?.message ??
        "Não foi possível carregar a central de avisos.", "error"
      );
    }
  }

  useEffect(() => {
    carregarCentral();
  }, []);

  const avisosFiltrados =
    avisos.filter(
      (a) => {
        const texto =
          busca
            .trim()
            .toLowerCase();

        const correspondeBusca =
          !texto ||
          a.titulo
            ?.toLowerCase()
            .includes(texto) ||
          a.descricao
            ?.toLowerCase()
            .includes(texto) ||
          a.prioridade
            ?.toLowerCase()
            .includes(texto) ||
          a.status
            ?.toLowerCase()
            .includes(texto) ||
          a.categoria
            ?.toLowerCase()
            .includes(texto) ||
          a.origem
            ?.toLowerCase()
            .includes(texto) ||
          a.data
            ?.toLowerCase()
            .includes(texto);

        const correspondePrioridade =
          filtroPrioridade ===
            "Todas" ||
          a.prioridade ===
            filtroPrioridade;

        const correspondeCategoria =
          filtroCategoria ===
            "Todas" ||
          a.categoria ===
            filtroCategoria;

        return (
          correspondeBusca &&
          correspondePrioridade &&
          correspondeCategoria
        );
      }
    );

  async function salvarAviso() {
    if (
      !novoAviso.titulo.trim() ||
      !novoAviso.descricao.trim()
    ) {
      notify(
        "Preencha título e descrição.", "error"
      );
      return;
    }

    const audience =
      audienceBack[
        novoAviso.publico
      ] ??
      "ALL";

    if (
      ["APARTMENT","INDIVIDUAL"].includes(audience) &&
      !novoAviso.apartamentoId
    ) {
      notify(
        "Selecione o apartamento destinatário.", "error"
      );
      return;
    }

    const person=destinatarios.find(r=>r.user?.id===novoAviso.recipientUserId&&r.apartmentId===novoAviso.apartamentoId);
    if(audience==="INDIVIDUAL"&&!person)return notify("Selecione o morador destinatário.", "error");
    const apt=apartamentos.find(a=>a.id===novoAviso.apartamentoId);
    if(novoAviso.statusPublicacao!=="Rascunho"&&!await confirmDialog(`Publicar para ${person?.user?.name??(apt?`Bloco ${apt.block??""}, apartamento ${apt.number}`:novoAviso.publico)}?`))return;
    const payload = {
      recipientUserId:audience==="INDIVIDUAL"?novoAviso.recipientUserId:null,
      title:
        novoAviso.titulo.trim(),
      message:
        novoAviso.descricao.trim(),
      category:
        "Aviso",
      priority:
        priorityBack[
          novoAviso.prioridade
        ] ??
        "NORMAL",
      audience,
      apartmentId:
        ["APARTMENT","INDIVIDUAL"].includes(audience)
          ? novoAviso.apartamentoId
          : null,
      status:
        novoAviso
          .statusPublicacao ===
          "Rascunho"
          ? "DRAFT"
          : "PUBLISHED",
      expiresAt: null,
    };

    try {
      if (editId) {
        await noticeApi.update(
          editId,
          payload
        );
      } else {
        await noticeApi.create(
          payload
        );
      }

      fecharModal();
      await carregarCentral();
    } catch (error) {
      notify(
        error?.message ??
        "Não foi possível salvar o aviso.", "error"
      );
    }
  }

  function editarAviso(aviso) {
    if (
      aviso.categoria !==
      "Aviso"
    ) {
      return;
    }

    setEditId(
      aviso.id
    );

    setNovoAviso({
      ...estadoInicialAviso,
      titulo:
        aviso.titulo,
      descricao:
        aviso.descricao,
      prioridade:
        aviso.prioridade,
      publico:
        aviso.publico ??
        "Todos",
      apartamentoId:
        aviso.apartamentoId ??
        "",
      statusPublicacao:
        aviso.status ===
          "Rascunho"
          ? "Rascunho"
          : "Publicado",
    });

    setMostrarModal(
      true
    );
  }

  async function excluirAviso(id) {
    if (
      !await confirmDialog(
        "Deseja excluir este aviso?"
      )
    ) {
      return;
    }

    try {
      await noticeApi.remove(id);
      await carregarCentral();
    } catch (error) {
      notify(
        error?.message ??
        "Não foi possível excluir o aviso.", "error"
      );
    }
  }

  async function atualizarStatus(
    item,
    novoStatus
  ) {
    if (
      item.categoria ===
      "Aviso"
    ) {
      return;
    }

    try {
      if (
        novoStatus ===
        "Ciente"
      ) {
        await occurrenceApi
          .markReadManager(
            item.id
          );
        notify("Marcado como ciente.", "success");
      } else if (
        novoStatus ===
        "Em Tratamento"
      ) {
        await occurrenceApi
          .markInReview(
            item.id
          );
      } else if (
        novoStatus ===
        "Resolvido"
      ) {
        const resolution =
          textoResposta(item.id).trim() ||
          await promptDialog(
            "Informe a resolução:"
          );

        if (
          !resolution ||
          resolution.trim().length <
            2
        ) {
          return;
        }

        await occurrenceApi
          .resolve(
            item.id,
            resolution.trim()
          );

        limparResposta(item.id);
      }

      await carregarCentral();
    } catch (error) {
      notify(
        error?.message ??
        "Não foi possível atualizar a ocorrência.", "error"
      );
    }
  }

  async function responderItem(
    item
  ) {
    const texto =
      textoResposta(item.id).trim();

    if (!texto) {
      notify(
        "Digite a resposta ou resolução.", "error"
      );
      return;
    }

    try {
      // Responder não resolve: a ocorrência continua aberta até o síndico clicar em "Resolver".
      await occurrenceApi.reply(item.id, texto);

      limparResposta(item.id);
      notify("Resposta enviada. Quem registrou a ocorrência foi avisado.", "success");
      await carregarCentral();
    } catch (error) {
      notify(
        error?.message ??
        "Não foi possível responder a solicitação.", "error"
      );
    }
  }

  function fecharModal() {
    setMostrarModal(false);
    setEditId(null);
    setNovoAviso(
      estadoInicialAviso
    );
  }

  function corPrioridade(prioridade) {
    switch (prioridade) {
      case "Urgente":
        return {
          label: "Urgente",
          background: "#fee2e2",
          color: "#991b1b",
          border: "#ef4444"
        };

      case "Alta":
        return {
          label: "Alta",
          background: "#ffedd5",
          color: "#9a3412",
          border: "#fb923c"
        };

      case "Baixa":
        return {
          label: "Baixa",
          background: "#dcfce7",
          color: "#166534",
          border: "#86efac"
        };

      default:
        return {
          label: "Média",
          background: "#fef3c7",
          color: "#92400e",
          border: "#fde68a"
        };
    }
  }

  const rows=avisosFiltrados.filter(a=>received?a.categoria!=="Aviso":a.categoria==="Aviso");
  return (<div className="ic-pkg-reference ic-gestao-visual">
    <header className="ic-pkg-hero"><div className="ic-pkg-heading"><span className="ic-pkg-icon"><FiBell/></span><div><h1>Avisos</h1><p>Publique comunicados e acompanhe as mensagens do condomínio.</p></div></div><div className="ic-pkg-actions"><button type="button" onClick={()=>{setEditId(null);setNovoAviso(estadoInicialAviso);setMostrarModal(true);}}><FiPlus/> Novo aviso</button></div></header>
    <div className={mostrarModal?"ic-nov-notice-layout":"ic-nov-notice-layout closed"}>
    <section className="ic-nov-card">
      <div className="ic-pkg-tabs">{[[false,"Avisos publicados"],[true,"Comunicações recebidas"]].map(([value,label])=><button key={label} type="button" aria-pressed={received===value} onClick={()=>{setReceived(value);setFiltroCategoria("Todas");}}>{label} ({avisos.filter(a=>value?a.categoria!=="Aviso":a.categoria==="Aviso"&&a.status!=="Rascunho").length})</button>)}</div>
      <div className="ic-pkg-filters"><label className="ic-pkg-search"><FiSearch/><input aria-label="Buscar avisos" placeholder="Buscar por título ou mensagem..." value={busca} onChange={e=>setBusca(e.target.value)}/></label><select aria-label="Categoria" value={filtroCategoria} onChange={e=>setFiltroCategoria(e.target.value)}><option value="Todas">Todas as categorias</option>{[...new Set(avisos.filter(a=>received?a.categoria!=="Aviso":a.categoria==="Aviso").map(a=>a.categoria))].map(v=><option key={v}>{v}</option>)}</select><select aria-label="Prioridade" value={filtroPrioridade} onChange={e=>setFiltroPrioridade(e.target.value)}><option value="Todas">Todas as prioridades</option>{["Alta","Média","Baixa","Urgente"].map(v=><option key={v}>{v}</option>)}</select></div>
      <div className="ic-pkg-table-wrap"><table className="ic-pkg-table ic-avisos-table"><thead><tr><th>Título</th><th>{received?"Origem":"Destinatário"}</th><th>Prioridade</th><th>Data</th><th>Ações</th></tr></thead><tbody>{rows.map(aviso=>{
        const priority=corPrioridade(aviso.prioridade),apt=apartamentos.find(a=>a.id===aviso.apartamentoId);
        const target=aviso.publico==="Um morador"?destinatarios.find(r=>r.user?.id===aviso.recipientUserId)?.user?.name||"Um morador":aviso.publico==="Apartamento"&&apt?`Bloco ${apt.block??"—"} · Apartamento ${apt.number}`:aviso.publico;
        return <tr key={aviso.id}><td data-label="Título"><span className="ic-pkg-description"><FiCalendar/><strong>{aviso.titulo}</strong></span><small>{aviso.descricao}</small>{received&&<HistoricoOcorrencia aviso={aviso}/>}</td><td data-label="Destinatário / origem" className="ic-occ-nowrap">{received?aviso.origem:target}</td><td data-label="Prioridade" className="ic-occ-nowrap"><span className="ic-pkg-tag" style={{background:priority.background,color:priority.color}}>{priority.label}</span></td><td data-label="Data">{aviso.data}<small>{aviso.status}</small>{received&&aviso.cienteEm&&!["RESOLVED","CLOSED","CANCELED"].includes(aviso.statusCodigo)&&<small className="ic-occ-ciente">✓ Ciente</small>}</td><td data-label="Ações"><details className="ic-pkg-action-menu"><summary aria-label="Mais ações"><FiMoreHorizontal/></summary>{received?<AcoesOcorrencia aviso={aviso} texto={textoResposta(aviso.id)} onTexto={v=>definirResposta(aviso.id,v)} onResponder={()=>responderItem(aviso)} onStatus={st=>atualizarStatus(aviso,st)}/>:<div><button onClick={()=>editarAviso(aviso)}>Editar</button><button onClick={()=>excluirAviso(aviso.id)}>Excluir</button></div>}</details></td></tr>;
      })}</tbody></table>{!rows.length&&<p className="ic-pkg-empty">Nenhum registro encontrado.</p>}</div>
    </section>
      {mostrarModal && (
        <div className="ic-nov-card ic-nov-notice-editor">
          <div>
            <div style={styles.modalTop}>
              <div>
                <span style={styles.modalBadge}>
                  {editId !== null ? "Editar comunicado" : "Novo comunicado"}
                </span>

                <h2 style={styles.modalTitle}>
                  {editId !== null ? "Editar aviso" : "Publicar aviso"}
                </h2>
              </div>

              <button style={styles.closeButton} onClick={fecharModal}>
                ✕
              </button>
            </div>

            <div style={styles.modalSection}>
              <h3 style={styles.modalSectionTitle}>Conteúdo do aviso</h3>

              <div style={styles.formGrid}>
                <div style={styles.groupFull}>
                  <label style={styles.label}>Título</label>

                  <input
                    placeholder="Ex: Manutenção no elevador"
                    value={novoAviso.titulo}
                    onChange={(e) =>
                      setNovoAviso({
                        ...novoAviso,
                        titulo: e.target.value
                      })
                    }
                    style={styles.input}
                  />
                </div>

                <div style={styles.groupFull}>
                  <label style={styles.label}>Descrição</label>

                  <textarea
                    placeholder="Digite a mensagem do comunicado..."
                    value={novoAviso.descricao}
                    onChange={(e) =>
                      setNovoAviso({
                        ...novoAviso,
                        descricao: e.target.value
                      })
                    }
                    style={styles.textarea}
                  />
                </div>

                <div style={styles.groupFull}>
                  <label style={styles.label}>Prioridade</label>

                  <select
                    value={novoAviso.prioridade}
                    onChange={(e) =>
                      setNovoAviso({
                        ...novoAviso,
                        prioridade: e.target.value
                      })
                    }
                    style={styles.input}
                  >
                    <option>Urgente</option>
                    <option>Alta</option>
                    <option>Média</option>
                    <option>Baixa</option>
                  </select>
                </div>

                <div style={styles.groupFull}>
                  <label style={styles.label}>Público</label>

                  <div className="ic-nov-targets">{[["Todo o condomínio","Todo o condomínio"],["Apartamento","Um apartamento"],["Um morador","Um morador"]].map(([id,label])=><button key={id} type="button" className={novoAviso.publico===id?"ic-pkg-primary":"ic-pkg-outline"} aria-pressed={novoAviso.publico===id} onClick={()=>setNovoAviso({...novoAviso,publico:id,apartamentoId:"",recipientUserId:""})}>{label}</button>)}</div>
                  {["Todos","Moradores","Porteiros","Gestão"].includes(novoAviso.publico)&&<small>Público original: {novoAviso.publico}</small>}
                </div>

                {["Apartamento","Um morador"].includes(novoAviso.publico) && (
                  <div style={styles.groupFull}>
                    <label style={styles.label}>Apartamento</label>

                    <select
                      value={novoAviso.apartamentoId}
                      onChange={(e) =>
                        setNovoAviso({
                          ...novoAviso,
                          apartamentoId: e.target.value,recipientUserId:""
                        })
                      }
                      style={styles.input}
                    >
                      <option value="">
                        Selecione
                      </option>

                      {apartamentos.map((ap) => (
                        <option
                          key={ap.id}
                          value={ap.id}
                        >
                          {ap.block
                            ? `${ap.block} - `
                            : ""}
                          {ap.number}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {novoAviso.publico==="Um morador"&&<label style={styles.groupFull}>Morador
                 <select style={styles.input} value={novoAviso.recipientUserId??""} onChange={e=>setNovoAviso({...novoAviso,recipientUserId:e.target.value})}>
                  <option value="">Selecione</option>{destinatarios.filter(r=>r.apartmentId===novoAviso.apartamentoId&&r.user?.id).map(r=><option key={r.id} value={r.user.id}>{r.user.name}</option>)}
                 </select></label>}
                <div style={styles.groupFull}>
                  <label style={styles.label}>Publicação</label>

                  <select
                    value={novoAviso.statusPublicacao}
                    onChange={(e) =>
                      setNovoAviso({
                        ...novoAviso,
                        statusPublicacao: e.target.value
                      })
                    }
                    style={styles.input}
                  >
                    <option>Publicado</option>
                    <option>Rascunho</option>
                  </select>
                </div>
              </div>
            </div>

            <div style={styles.modalButtons}>
              <button style={styles.saveButton} onClick={salvarAviso}>
                Publicar aviso
              </button>

              <button style={styles.cancelButton} onClick={fecharModal}>
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    </div>
  );
}

const styles = {
  container: {
    width: "100%",
    minWidth: 0,
    fontFamily: "Arial",
    color: "#111827",
    position: "relative",
    boxSizing: "border-box"
  },

  hero: {
    minWidth: 0,
    flexWrap: "wrap",
    background:
      "radial-gradient(circle at top right,rgba(255,255,255,0.18),transparent 28%), radial-gradient(circle at bottom left,rgb(var(--ic-primary-bright-rgb) / 0.26),transparent 34%), linear-gradient(135deg,var(--ic-primary-deepest),var(--ic-primary-deep),var(--ic-primary))",
    borderRadius: "42px",
    padding: "40px",
    color: "white",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "34px",
    marginBottom: "26px",
    boxShadow:
      "0 30px 80px rgba(88,28,135,0.26), 0 0 46px rgb(var(--ic-primary-bright-rgb) / 0.16)",
    border: "1px solid rgba(255,255,255,0.18)",
    overflow: "hidden",
    position: "relative"
  },

  heroLeft: {
    flex: 1,
    position: "relative",
    zIndex: 2
  },

  heroBadge: {
    background: "rgba(255,255,255,0.14)",
    border: "1px solid rgba(255,255,255,0.18)",
    padding: "10px 15px",
    borderRadius: "999px",
    fontSize: "13px",
    fontWeight: "900",
    display: "inline-block",
    marginBottom: "16px",
    boxShadow: "0 10px 28px rgba(0,0,0,0.10)"
  },

  title: {
    margin: 0,
    fontSize: "46px",
    letterSpacing: "-1px",
    fontWeight: "900"
  },

  subtitle: {
    margin: "13px 0 0",
    color: "rgba(255,255,255,0.80)",
    maxWidth: "780px",
    lineHeight: "1.6",
    fontSize: "15px"
  },

  heroRight: {
    minWidth: "330px",
    display: "flex",
    flexDirection: "column",
    gap: "16px",
    position: "relative",
    zIndex: 2
  },

  noticeBoard: {
    background:
      "linear-gradient(145deg,rgba(255,255,255,0.16),rgba(255,255,255,0.08))",
    border: "1px solid rgba(255,255,255,0.18)",
    borderRadius: "30px",
    padding: "18px",
    display: "grid",
    gridTemplateColumns: "repeat(3,1fr)",
    gap: "12px",
    backdropFilter: "blur(16px)",
    boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.06)"
  },

  noticeItem: {
    background: "rgba(255,255,255,0.12)",
    border: "1px solid rgba(255,255,255,0.12)",
    borderRadius: "22px",
    padding: "14px",
    textAlign: "center",
    display: "flex",
    flexDirection: "column",
    gap: "6px"
  },

  heroButton: {
    background: "linear-gradient(135deg,var(--ic-primary-strong),var(--ic-primary-light),var(--ic-primary-bright))",
    color: "white",
    border: "1px solid rgba(255,255,255,0.22)",
    padding: "16px 22px",
    borderRadius: "18px",
    cursor: "pointer",
    fontWeight: "900",
    boxShadow:
      "0 18px 34px rgb(var(--ic-primary-rgb) / 0.28), 0 0 28px rgb(var(--ic-primary-bright-rgb) / 0.18)"
  },

  controlStrip: {
    minWidth: 0,
    flexWrap: "wrap",
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.10),transparent 34%), white",
    border: "1px solid var(--ic-primary-border-soft)",
    borderRadius: "30px",
    padding: "20px",
    display: "flex",
    alignItems: "center",
    gap: "14px",
    marginBottom: "26px",
    boxShadow: "0 16px 40px rgba(88,28,135,0.08)"
  },

  searchWrap: {
    flex: "1 1 320px",
    minWidth: "220px",
    position: "relative"
  },

  searchIcon: {
    position: "absolute",
    left: "16px",
    top: "50%",
    transform: "translateY(-50%)",
    color: "var(--ic-primary)",
    fontWeight: "900"
  },

  search: {
    width: "100%",
    padding: "15px 16px 15px 44px",
    borderRadius: "17px",
    border: "1px solid var(--ic-primary-border)",
    outline: "none",
    background: "#fbfaff",
    color: "#111827",
    fontSize: "14px",
    boxSizing: "border-box"
  },

  filter: {
    width: "170px",
    padding: "15px 16px",
    borderRadius: "17px",
    border: "1px solid var(--ic-primary-border)",
    outline: "none",
    background: "#fbfaff",
    color: "#111827",
    fontSize: "14px"
  },

  compactStats: {
    background: "var(--ic-primary-soft)",
    border: "1px solid var(--ic-primary-border-soft)",
    color: "var(--ic-primary-strong)",
    padding: "12px 14px",
    borderRadius: "18px",
    display: "flex",
    gap: "14px",
    fontSize: "13px",
    fontWeight: "800",
    whiteSpace: "nowrap"
  },

  communicationPanel: {
    minWidth: 0,
    overflow: "hidden",
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.10),transparent 34%), linear-gradient(180deg,#ffffff,#fbfaff)",
    border: "1px solid var(--ic-primary-soft-2)",
    borderRadius: "36px",
    padding: "28px",
    boxShadow: "0 20px 60px rgba(88,28,135,0.10)"
  },

  panelHeader: {
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "18px",
    marginBottom: "24px"
  },

  panelLabel: {
    display: "inline-block",
    background: "var(--ic-primary-soft)",
    color: "var(--ic-primary-strong)",
    border: "1px solid var(--ic-primary-border-soft)",
    padding: "7px 11px",
    borderRadius: "999px",
    fontSize: "11px",
    fontWeight: "900",
    marginBottom: "10px"
  },

  panelTitle: {
    margin: 0,
    color: "var(--ic-primary-deepest)",
    fontSize: "27px",
    letterSpacing: "-0.4px"
  },

  resultBadge: {
    background: "var(--ic-primary-soft)",
    color: "var(--ic-primary-strong)",
    border: "1px solid var(--ic-primary-border-soft)",
    padding: "9px 13px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "900",
    whiteSpace: "nowrap"
  },

  empty: {
    background: "#fbfaff",
    border: "1px dashed var(--ic-primary-border)",
    borderRadius: "28px",
    padding: "46px",
    textAlign: "center"
  },

  emptyIcon: {
    fontSize: "44px",
    marginBottom: "12px"
  },

  emptyTitle: {
    margin: 0,
    color: "#111827"
  },

  emptyText: {
    margin: "8px 0 18px",
    color: "#6b7280"
  },

  emptyButton: {
    background: "linear-gradient(135deg,var(--ic-primary-strong),var(--ic-primary-bright))",
    color: "white",
    border: "none",
    padding: "13px 18px",
    borderRadius: "15px",
    cursor: "pointer",
    fontWeight: "900",
    boxShadow: "0 16px 32px rgb(var(--ic-primary-rgb) / 0.22)"
  },

  noticeGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(330px,1fr))",
    gap: "18px"
  },

  avisosGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(330px,1fr))",
    gap: "18px"
  },

  list: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(330px,1fr))",
    gap: "18px"
  },

  timeline: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(330px,1fr))",
    gap: "18px"
  },

  noticeCard: {
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.11),transparent 34%), linear-gradient(180deg,#ffffff,#fbfaff)",
    border: "1px solid var(--ic-primary-soft-2)",
    borderRadius: "30px",
    padding: "22px",
    boxShadow: "0 18px 42px rgba(88,28,135,0.10)",
    position: "relative",
    overflow: "hidden"
  },

  card: {
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.11),transparent 34%), linear-gradient(180deg,#ffffff,#fbfaff)",
    border: "1px solid var(--ic-primary-soft-2)",
    borderRadius: "30px",
    padding: "22px",
    boxShadow: "0 18px 42px rgba(88,28,135,0.10)",
    position: "relative",
    overflow: "hidden"
  },

  cardTop: {
    display: "flex",
    justifyContent: "space-between",
    gap: "14px",
    alignItems: "flex-start",
    marginBottom: "14px"
  },

  noticeIcon: {
    width: "58px",
    height: "58px",
    borderRadius: "20px",
    background: "linear-gradient(135deg,var(--ic-primary-soft),var(--ic-primary-soft-3))",
    border: "1px solid var(--ic-primary-border-soft)",
    color: "var(--ic-primary-strong)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "28px",
    flexShrink: 0
  },

  categoryIcon: {
    width: "58px",
    height: "58px",
    borderRadius: "20px",
    background: "linear-gradient(135deg,var(--ic-primary-soft),var(--ic-primary-soft-3))",
    border: "1px solid var(--ic-primary-border-soft)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "28px",
    flexShrink: 0
  },

  badges: {
    display: "flex",
    flexWrap: "wrap",
    gap: "8px",
    marginBottom: "12px"
  },

  priorityBadge: {
    padding: "8px 11px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "900",
    border: "1px solid transparent"
  },

  categoryBadge: {
    background: "var(--ic-primary-soft)",
    color: "var(--ic-primary-strong)",
    border: "1px solid var(--ic-primary-border-soft)",
    padding: "8px 11px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "900"
  },

  originBadge: {
    background: "var(--ic-primary-soft-2)",
    color: "var(--ic-primary-deep)",
    border: "1px solid var(--ic-primary-border-soft)",
    padding: "8px 11px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "900"
  },

  statusBadge: {
    background: "var(--ic-primary-soft-4)",
    color: "var(--ic-primary-strong)",
    border: "1px solid var(--ic-primary-border-soft)",
    padding: "8px 11px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "900"
  },

  dateBadge: {
    background: "#fbfaff",
    color: "#6b7280",
    border: "1px solid var(--ic-primary-soft-2)",
    padding: "8px 11px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "800"
  },

  cardTitle: {
    margin: "8px 0",
    color: "#111827",
    fontSize: "21px",
    lineHeight: "1.25"
  },

  noticeTitle: {
    margin: "8px 0",
    color: "#111827",
    fontSize: "21px",
    lineHeight: "1.25"
  },

  description: {
    color: "#6b7280",
    lineHeight: "1.6",
    margin: "0 0 14px",
    fontSize: "14px"
  },

  meta: {
    display: "flex",
    flexWrap: "wrap",
    gap: "10px",
    color: "#6b7280",
    fontSize: "13px",
    marginTop: "12px"
  },

  responseArea: {
    display: "flex",
    flexDirection: "column",
    gap: "10px",
    marginTop: "14px",
    minWidth: 0
  },

  responseBox: {
    background: "var(--ic-primary-soft)",
    border: "1px solid var(--ic-primary-border-soft)",
    color: "var(--ic-primary-deep)",
    borderRadius: "18px",
    padding: "14px",
    marginTop: "14px",
    fontSize: "14px"
  },

  responseInput: {
    width: "100%",
    minHeight: "90px",
    padding: "14px",
    borderRadius: "16px",
    border: "1px solid var(--ic-primary-border)",
    outline: "none",
    background: "#fbfaff",
    resize: "vertical",
    boxSizing: "border-box",
    marginTop: "12px",
    fontFamily: "Arial"
  },

  actions: {
    display: "flex",
    flexWrap: "wrap",
    gap: "10px",
    marginTop: "16px"
  },

  buttonSmall: {
    background: "var(--ic-primary-soft)",
    color: "var(--ic-primary-strong)",
    border: "1px solid var(--ic-primary-border-soft)",
    padding: "10px 12px",
    borderRadius: "14px",
    cursor: "pointer",
    fontWeight: "900"
  },

  editButton: {
    background: "var(--ic-primary-soft-2)",
    color: "var(--ic-primary-strong)",
    border: "none",
    padding: "11px 13px",
    borderRadius: "14px",
    cursor: "pointer",
    fontWeight: "900"
  },

  deleteButton: {
    background: "#fee2e2",
    color: "#dc2626",
    border: "none",
    padding: "11px 13px",
    borderRadius: "14px",
    cursor: "pointer",
    fontWeight: "900"
  },

  saveResponseButton: {
    background: "linear-gradient(135deg,var(--ic-primary-strong),var(--ic-primary-bright))",
    color: "white",
    border: "none",
    padding: "11px 13px",
    borderRadius: "14px",
    cursor: "pointer",
    fontWeight: "900",
    boxShadow: "0 14px 28px rgb(var(--ic-primary-rgb) / 0.22)"
  },

  modalBackground: {
    position: "fixed",
    inset: 0,
    background: "rgba(15,23,42,0.62)",
    backdropFilter: "blur(10px)",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 999,
    padding: "20px",
    boxSizing: "border-box"
  },

  modal: {
    width: "620px",
    maxWidth: "100%",
    maxHeight: "calc(100vh - 40px)",
    overflowY: "auto",
    boxSizing: "border-box",
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.10),transparent 34%), #fbfaff",
    padding: "26px",
    borderRadius: "36px",
    boxShadow: "0 34px 90px rgba(88,28,135,0.30)",
    border: "1px solid rgba(255,255,255,0.55)"
  },

  modalTop: {
    minWidth: 0,
    flexWrap: "wrap",
    background:
      "radial-gradient(circle at top right,rgba(255,255,255,0.16),transparent 34%), linear-gradient(135deg,var(--ic-primary-deep),var(--ic-primary))",
    color: "white",
    borderRadius: "28px",
    padding: "26px",
    display: "flex",
    justifyContent: "space-between",
    gap: "20px",
    marginBottom: "20px"
  },

  modalBadge: {
    background: "rgba(255,255,255,0.14)",
    padding: "8px 12px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "900"
  },

  modalTitle: {
    margin: "14px 0 6px",
    fontSize: "28px"
  },

  closeButton: {
    width: "42px",
    height: "42px",
    borderRadius: "15px",
    border: "none",
    background: "rgba(255,255,255,0.14)",
    color: "white",
    cursor: "pointer",
    fontWeight: "900"
  },

  modalSectionTitle: {
    margin: "0 0 16px",
    color: "var(--ic-primary-deep)",
    fontSize: "18px",
    fontWeight: "900"
  },

  modalSection: {
    background: "white",
    border: "1px solid var(--ic-primary-soft-2)",
    borderRadius: "26px",
    padding: "20px"
  },

  formGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))",
    gap: "15px"
  },

  formRow: {
    display: "flex",
    flexDirection: "column",
    gap: "7px"
  },

  groupFull: {
    gridColumn: "1 / -1",
    display: "flex",
    flexDirection: "column",
    gap: "7px"
  },

  label: {
    color: "#374151",
    fontSize: "13px",
    fontWeight: "900"
  },

  input: {
    width: "100%",
    minWidth: 0,
    padding: "15px",
    borderRadius: "16px",
    border: "1px solid var(--ic-primary-border)",
    outline: "none",
    fontSize: "14px",
    background: "#fbfaff",
    color: "#111827",
    boxSizing: "border-box"
  },

  textarea: {
    width: "100%",
    minWidth: 0,
    maxWidth: "100%",
    minHeight: "120px",
    padding: "15px",
    borderRadius: "16px",
    border: "1px solid var(--ic-primary-border)",
    outline: "none",
    fontSize: "14px",
    background: "#fbfaff",
    color: "#111827",
    resize: "vertical",
    fontFamily: "Arial",
    boxSizing: "border-box"
  },

  modalButtons: {
    display: "flex",
    flexWrap: "wrap",
    gap: "12px",
    marginTop: "18px"
  },

  saveButton: {
    flex: 1,
    background: "linear-gradient(135deg,var(--ic-primary-strong),var(--ic-primary-light),var(--ic-primary-bright))",
    color: "white",
    border: "none",
    padding: "14px",
    borderRadius: "17px",
    cursor: "pointer",
    fontWeight: "900",
    boxShadow:
      "0 18px 34px rgb(var(--ic-primary-rgb) / 0.28), 0 0 28px rgb(var(--ic-primary-bright-rgb) / 0.18)"
  },

  cancelButton: {
    flex: 1,
    background: "var(--ic-primary-soft-4)",
    color: "var(--ic-primary-deep)",
    border: "1px solid var(--ic-primary-border-soft)",
    padding: "14px",
    borderRadius: "17px",
    cursor: "pointer",
    fontWeight: "900"
  }
};

export default Avisos;

// Ações da ocorrência conforme a situação (22/12/2026): só aparece o que pode ser feito.
// Aberta: Responder, Ciente (se ainda não marcou), Em tratamento (se ainda é nova) e Resolver.
// Resolvida/encerrada: sem botões, só o resumo.
const ABERTAS = ["NEW", "FORWARDED", "IN_REVIEW", "IN_PROGRESS"];
export function acoesPermitidas(aviso) {
  const aberta = ABERTAS.includes(aviso.statusCodigo);
  return {
    aberta,
    responder: aberta,
    ciente: aberta && !aviso.cienteEm,
    emTratamento: ["NEW", "FORWARDED"].includes(aviso.statusCodigo),
    resolver: aberta,
  };
}

function AcoesOcorrencia({ aviso, texto, onTexto, onResponder, onStatus }) {
  const a = acoesPermitidas(aviso);
  if (!a.aberta) {
    return <div className="ic-occ-fechada"><strong>{aviso.status}</strong>{aviso.resolvidoEm && <small>em {aviso.resolvidoEm}</small>}{aviso.respostaSindico && <small>Resolução: {aviso.respostaSindico}</small>}</div>;
  }
  return <div className="ic-occ-acoes">
    <textarea aria-label="Resposta ou resolução" placeholder="Escreva a resposta ou a resolução…" value={texto} onChange={e => onTexto(e.target.value)} />
    <div className="ic-occ-botoes">
      <button type="button" className="primario" onClick={onResponder}>Responder</button>
      {a.ciente ? <button type="button" onClick={() => onStatus("Ciente")}>Ciente</button> : <span className="ic-occ-ok">✓ Ciente</span>}
      {a.emTratamento && <button type="button" onClick={() => onStatus("Em Tratamento")}>Em tratamento</button>}
      <button type="button" onClick={() => onStatus("Resolvido")}>Resolver</button>
    </div>
    <small>“Responder” envia a mensagem e mantém a ocorrência aberta. “Resolver” encerra com o texto acima como resolução.</small>
  </div>;
}

function HistoricoOcorrencia({ aviso }) {
  if (!aviso.respostas?.length && !aviso.cienteEm) return null;
  return <div className="ic-occ-historico">
    {aviso.cienteEm && <small>✓ Ciente em {aviso.cienteEm}</small>}
    {aviso.respostas?.map(r => <p key={r.id}><strong>{r.autor}</strong> <span>{r.data}</span><br />{r.texto}</p>)}
  </div>;
}
