import { confirmDialog, notify } from "../../components/GlobalDialogs.jsx";
import { useEffect, useState } from "react";
import occurrenceApi from "../../Services/occurrenceApi.js";
import packageApi from "../../Services/packageApi.js";
import authApi from "../../Services/authApi.js";
import portariaApi from "../../Services/portariaApi.js";
import { useSearchParams } from "react-router-dom";
import { rotuloUnidade } from "../../utils/unidade.js";
import { rotuloTurno } from "../../utils/porteiro.js";
import { IconeCalendario } from "../../components/IconeCalendario.jsx";

function OcorrenciasPorteiro() {
  const estadoInicial={tipo:"Ocorrência",categoria:"",prioridade:"Média",titulo:"",descricao:"",apartamento:"",apartamentoId:"",turno:"",dataPlantao:""};
  const ORIGENS={RESIDENT:"Morador",DOORMAN:"Portaria",MANAGER:"Síndico",SYSTEM:"Sistema"};
  const [apartamentos,setApartamentos]=useState([]);
  const [meuId,setMeuId]=useState(null);
  const [ocorrencias,setOcorrencias]=useState([]);
  const [novaOcorrencia,setNovaOcorrencia]=useState(estadoInicial);
  const [busca,setBusca]=useState("");
  const [abaAtiva,setAbaAtiva]=useState("encaminhadas");
  // 23/12/2026: plantão de 12h. Registros feitos no plantão aberto podem ser editados.
  const [plantao,setPlantao]=useState(null);
  const [editandoId,setEditandoId]=useState(null);
  const [salvo,setSalvo]=useState(true);
  const [params,setParams]=useSearchParams();
  const PASSAGEM="Passagem de plantão";
  const typeBack={"Ocorrência":"OCCURRENCE","Reclamação":"COMPLAINT","Sugestão":"SUGGESTION","Solicitação":"REQUEST"};
  const priorityBack={"Baixa":"LOW","Média":"MEDIUM","Alta":"HIGH","Urgente":"URGENT"};
  const statusFront={NEW:"Novo",FORWARDED:"Encaminhada",IN_REVIEW:"Em Tratamento",IN_PROGRESS:"Em Tratamento",RESOLVED:"Resolvido",CLOSED:"Fechado",CANCELED:"Cancelado"};
  function mapItem(i){return {...i,tipo:i.type==="COMPLAINT"?"Reclamação":i.type==="SUGGESTION"?"Sugestão":i.type==="REQUEST"?"Solicitação":"Ocorrência",tipoRegistro:i.type,categoria:i.category??"",prioridade:i.priority==="LOW"?"Baixa":i.priority==="HIGH"?"Alta":i.priority==="URGENT"?"Urgente":"Média",titulo:i.title??"",descricao:i.description??"",status:statusFront[i.status]??i.status,apartamento:rotuloUnidade(i.apartment)||(i.apartment?.number?`Apto ${i.apartment.number}`:""),origem:ORIGENS[i.origin]??"Registro",data:i.createdAt?new Date(i.createdAt).toLocaleDateString("pt-BR"):"",hora:i.createdAt?new Date(i.createdAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"}):"",porteiroNome:i.createdBy?.name??"",turno:rotuloTurno(i.shift),plantao:i.dutyDate?new Date(String(i.dutyDate).slice(0,10)+"T12:00:00").toLocaleDateString("pt-BR"):"",resolucao:i.resolution??"",cienteEm:i.readByManagerAt?new Date(i.readByManagerAt).toLocaleString("pt-BR"):"",respostasSindico:(i.replies??[]).filter(r=>!r.internal).map(r=>({id:r.id,texto:r.message,autor:r.author?.name??"Síndico",data:r.createdAt?new Date(r.createdAt).toLocaleString("pt-BR"):""}))};}
  async function carregar(){try{const data=await occurrenceApi.list();setOcorrencias((data??[]).map(mapItem));}catch(e){notify(e?.message??"Não foi possível carregar ocorrências.","error");}}
  useEffect(()=>{packageApi.apartmentsDirectory().then(a=>setApartamentos((a??[]).map(ap=>({id:ap.id,rotulo:rotuloUnidade(ap)||`Apto ${ap.number}`,bloco:String(ap.block??""),numero:String(ap.number??"")})).sort((x,y)=>x.bloco.localeCompare(y.bloco,"pt-BR",{numeric:true})||x.numero.localeCompare(y.numero,"pt-BR",{numeric:true})))).catch(()=>{});authApi.me().then(u=>setMeuId(u?.id??null)).catch(()=>{});},[]);
  useEffect(()=>{carregar();portariaApi.plantao().then(setPlantao).catch(()=>setPlantao(null));},[]);
  // Veio do "Encerrar plantão": já abre o formulário da passagem de plantão.
  useEffect(()=>{if(params.get("passagem")!=="1")return;const d=new Date();setNovaOcorrencia(o=>({...o,categoria:PASSAGEM,prioridade:"Média",titulo:`Passagem de plantão ${String(d.getDate()).padStart(2,"0")}/${String(d.getMonth()+1).padStart(2,"0")} - ${turnoAtual()}`}));const p=new URLSearchParams(params);p.delete("passagem");setParams(p,{replace:true});setTimeout(()=>document.getElementById("ic-livro-descricao")?.focus(),300);},[params]);
  // Texto digitado e não salvo: avisa antes de fechar/atualizar a página.
  useEffect(()=>{if(salvo)return undefined;const f=e=>{e.preventDefault();e.returnValue="";};window.addEventListener("beforeunload",f);return ()=>window.removeEventListener("beforeunload",f);},[salvo]);
  const inicioPlantao=plantao?.startedAt?new Date(plantao.startedAt):null;
  function editavel(item){return Boolean(plantao?.open&&inicioPlantao&&meuId&&item.createdByUserId===meuId&&["Novo","Encaminhada"].includes(item.status)&&new Date(item.createdAt)>=inicioPlantao);}
  const hora=d=>d?new Date(d).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"}):"";
  function editar(item){setEditandoId(item.id);setNovaOcorrencia({tipo:item.tipo,categoria:item.categoria,prioridade:item.prioridade,titulo:item.titulo,descricao:item.descricao,apartamento:"",apartamentoId:item.apartmentId??"",turno:"",dataPlantao:item.dutyDate?String(item.dutyDate).slice(0,10):"",shiftOriginal:item.shift});setSalvo(true);window.scrollTo({top:0,behavior:"smooth"});}
  function cancelarEdicao(){setEditandoId(null);setNovaOcorrencia(estadoInicial);setSalvo(true);}
  const alterar=campos=>{setNovaOcorrencia(o=>({...o,...campos}));setSalvo(false);};
  function turnoAtual(){const h=new Date().getHours();return h<12?"Manhã":h<18?"Tarde":"Noite";}
  function validarOcorrencia(){if(!novaOcorrencia.categoria||String(novaOcorrencia.titulo).trim().length<3||String(novaOcorrencia.descricao).trim().length<5){notify("Preencha categoria, título e descrição.","error");return false;}return true;}
  function limparFormulario(){setNovaOcorrencia(estadoInicial);}
  // Data de hoje no horário local (toISOString usaria UTC e viraria o dia após 21h).
  function hojeLocal(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;}
  async function salvarEdicao(){if(!validarOcorrencia())return;try{await occurrenceApi.update(editandoId,{apartmentId:novaOcorrencia.apartamentoId||null,category:novaOcorrencia.categoria,priority:priorityBack[novaOcorrencia.prioridade]??"MEDIUM",title:novaOcorrencia.titulo.trim(),description:novaOcorrencia.descricao.trim()});setEditandoId(null);limparFormulario();setSalvo(true);notify("Registro atualizado.","success");await carregar();}catch(e){notify(e?.details?.[0]?.message??e?.message??"Não foi possível salvar as alterações.","error");}}
  async function registrarOcorrencia(){if(!validarOcorrencia())return;try{await occurrenceApi.create({apartmentId:novaOcorrencia.apartamentoId||null,type:typeBack[novaOcorrencia.tipo]??"OCCURRENCE",category:novaOcorrencia.categoria,priority:priorityBack[novaOcorrencia.prioridade]??"MEDIUM",title:novaOcorrencia.titulo.trim(),description:novaOcorrencia.descricao.trim(),shift:novaOcorrencia.turno||turnoAtual(),dutyDate:novaOcorrencia.dataPlantao||hojeLocal()});limparFormulario();setSalvo(true);notify(novaOcorrencia.categoria===PASSAGEM?"Passagem de plantão registrada. Agora você já pode encerrar o plantão.":"Ocorrência registrada e encaminhada ao síndico. Você pode editar durante o plantão.","success");await carregar();portariaApi.plantao().then(setPlantao).catch(()=>{});}catch(e){notify(e?.details?.[0]?.message??e?.message??"Não foi possível registrar a ocorrência.","error");}}
  async function excluirRegistro(id){if(!await confirmDialog("Deseja cancelar este registro? Ele sai da lista de encaminhadas ao síndico.",{title:"Cancelar registro",danger:true,confirmText:"Cancelar registro",cancelText:"Voltar"}))return;try{await occurrenceApi.cancel(id);notify("Registro cancelado.","success");await carregar();}catch(e){notify(e?.message??"Não foi possível cancelar a ocorrência.","error");}}
  function correspondeBusca(item){const t=busca.toLowerCase();return item.titulo?.toLowerCase().includes(t)||item.descricao?.toLowerCase().includes(t)||item.categoria?.toLowerCase().includes(t)||item.apartamento?.toLowerCase().includes(t)||item.origem?.toLowerCase().includes(t)||item.status?.toLowerCase().includes(t);}
  const encaminhadas=ocorrencias.filter(i=>i.status!=="Resolvido"&&i.status!=="Fechado"&&i.status!=="Cancelado"&&correspondeBusca(i));
  const historico=ocorrencias.filter(i=>(i.status==="Resolvido"||i.status==="Fechado"||i.status==="Cancelado")&&correspondeBusca(i));
  const listaExibida=abaAtiva==="encaminhadas"?encaminhadas:historico;
  const resolvidas=ocorrencias.filter(i=>i.status==="Resolvido"||i.status==="Fechado").length;

  // Indicadores derivados exclusivamente dos registros reais retornados pela API.
  const totalEncaminhadas = ocorrencias.filter(
    (i) =>
      i.status !== "Resolvido" &&
      i.status !== "Fechado" &&
      i.status !== "Cancelado"
  ).length;

  const totalResolvidas = resolvidas;

  const totalPorteiros = ocorrencias.filter(
    (i) => Boolean(i.porteiroNome)
  ).length;

  const totalUrgentes = ocorrencias.filter(
    (i) =>
      i.prioridade === "Urgente" &&
      i.status !== "Cancelado"
  ).length;

  return (
    <div style={styles.container}>
      <div style={styles.hero}>
        <div>
          <span style={styles.heroBadge}>
            📘 Livro digital da portaria
          </span>

          <h1 style={styles.title}>
            Livro de Ocorrências
          </h1>

          <p style={styles.subtitle}>
            Registre situações do plantão e acompanhe o
            encaminhamento ao síndico.
          </p>
        </div>

        <div style={styles.heroPanel}>
          <p style={styles.heroLabel}>
            Fluxo atual
          </p>

          <h3 style={styles.heroText}>
            Porteiro registra → Síndico resolve
          </h3>

          <span style={styles.heroStatus}>
            Encaminhamento automático
          </span>
        </div>
      </div>

      <div className="ic-por-stats" style={styles.cards}>
        <div style={styles.cardPrimary}>
          <div>
            <p style={styles.cardLabelLight}>
              Encaminhadas
            </p>

            <h2 style={styles.cardNumberLight}>
              {totalEncaminhadas}
            </h2>
          </div>

          <div style={styles.cardIconLight}>
            📤
          </div>
        </div>

        <div style={styles.card}>
          <p style={styles.cardLabel}>
            Resolvidas pelo síndico
          </p>

          <h2 style={styles.cardNumberGreen}>
            {totalResolvidas}
          </h2>
        </div>

        <div style={styles.card}>
          <p style={styles.cardLabel}>
            Registros da portaria
          </p>

          <h2 style={styles.cardNumber}>
            {totalPorteiros}
          </h2>
        </div>

        <div style={styles.card}>
          <p style={styles.cardLabel}>
            Prioridade urgente
          </p>

          <h2 style={styles.cardNumberBlue}>
            {totalUrgentes}
          </h2>
        </div>
      </div>

      {plantao && (
        <div className={`ic-livro-plantao ${plantao.open ? "aberto" : "fechado"}`} role="status">
          {plantao.open
            ? <>Plantão iniciado às <strong>{hora(plantao.startedAt)}</strong>. Você pode editar os registros deste plantão até encerrar o plantão (previsto: <strong>{hora(plantao.endsAt)}</strong>).{plantao.hasHandover ? " Passagem de plantão registrada." : " Antes de encerrar o plantão, registre a passagem de plantão."}{plantao.overtime ? <><br /><strong>O plantão passou de 12 horas.</strong> Registre a passagem e encerre o plantão; o síndico recebe um aviso com a hora de entrada e de saída.</> : null}</>
            : <>Plantão encerrado{plantao.endedAt ? ` às ${hora(plantao.endedAt)}` : ""}. Os registros dele não podem mais ser editados.</>}
        </div>
      )}

      <div className="ic-por-oco-grid" style={styles.mainGrid}>
        <div style={styles.formCard}>
          <div style={styles.sectionTop}>
            <div>
              <h2 style={styles.sectionTitle}>
                {editandoId ? "Editar registro do plantão" : "Registrar ocorrência"}
              </h2>

              <p style={styles.sectionSubtitle}>
                O registro será enviado automaticamente ao síndico.
              </p>
            </div>

            <div style={styles.lockBadge}>
              🔒 Registro
            </div>
          </div>

          <label style={styles.label}>
            Categoria
          </label>

          <select
            style={styles.input}
            value={novaOcorrencia.categoria}
            onChange={(e) =>
              alterar({categoria: e.target.value})
            }
          >
            <option value="">
              Selecione uma categoria
            </option>
            <option>Segurança</option>
            <option>Visitante</option>
            <option>Encomenda</option>
            <option>Barulho</option>
            <option>Manutenção</option>
            <option>Convivência</option>
            <option>Outros</option>
            <option>{PASSAGEM}</option>
          </select>

          <label style={styles.label}>
            Prioridade
          </label>

          <select
            style={styles.input}
            value={novaOcorrencia.prioridade}
            onChange={(e) =>
              alterar({prioridade: e.target.value})
            }
          >
            <option>Baixa</option>
            <option>Média</option>
            <option>Alta</option>
            <option>Urgente</option>
          </select>

          <label style={styles.label}>
            Turno do plantão
          </label>

          <select
            style={styles.input}
            value={novaOcorrencia.turno}
            onChange={(e) =>
              alterar({turno: e.target.value})
            }
          >
            <option value="">
              Automático
            </option>
            <option>Manhã</option>
            <option>Tarde</option>
            <option>Noite</option>
          </select>

          <label style={styles.label}>
            Data do plantão
          </label>

          <input
            type="date"
            style={styles.input}
            value={novaOcorrencia.dataPlantao}
            onChange={(e) =>
              alterar({dataPlantao: e.target.value})
            }
          />

          <label style={styles.label}>
            Título
          </label>

          <input
            style={styles.input}
            minLength="4"
            placeholder="Ex: Barulho no bloco A"
            value={novaOcorrencia.titulo}
            onChange={(e) =>
              alterar({titulo: e.target.value})
            }
          />

          <label style={styles.label}>
            Apartamento relacionado
          </label>

          <select
            style={styles.input}
            value={novaOcorrencia.apartamentoId}
            onChange={(e) =>
              alterar({apartamentoId: e.target.value})
            }
          >
            <option value="">Nenhum (área comum / geral)</option>
            {apartamentos.map((ap) => (
              <option key={ap.id} value={ap.id}>{ap.rotulo}</option>
            ))}
          </select>

          <label style={styles.label}>
            Descrição detalhada
          </label>

          <textarea
            id="ic-livro-descricao"
            style={styles.textarea}
            minLength="10"
            placeholder="Descreva o que aconteceu no plantão..."
            value={novaOcorrencia.descricao}
            onChange={(e) =>
              alterar({descricao: e.target.value})
            }
          />

          <button
            style={styles.submitButton}
            onClick={editandoId ? salvarEdicao : registrarOcorrencia}
          >
            {editandoId ? "Salvar alterações" : "Registrar e encaminhar ao síndico"}
          </button>
          {editandoId && (
            <button type="button" className="ic-livro-cancelar" onClick={cancelarEdicao}>
              Cancelar edição
            </button>
          )}
          {!salvo && (
            <p className="ic-livro-nao-salvo" role="status">
              ⚠ Texto ainda não salvo. Clique em “{editandoId ? "Salvar alterações" : "Registrar"}” para não perder.
            </p>
          )}

          <p style={styles.formHint}>
            O porteiro não precisa resolver ou fechar a ocorrência.
            A resolução será feita depois pelo síndico. Depois de registrar, você pode
            editar o texto (por exemplo, para ir completando o livro) até o fim do plantão.
          </p>
        </div>

        <div style={styles.listCard}>
          <div style={styles.listHeader}>
            <div>
              <h2 style={styles.sectionTitle}>
                Acompanhamento
              </h2>

              <p style={styles.sectionSubtitle}>
                Registros encaminhados e histórico resolvido.
              </p>
            </div>

            <input
              style={styles.search}
              placeholder="Buscar ocorrência..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </div>

          <div style={styles.tabs}>
            <button
              style={{
                ...styles.tab,
                ...(abaAtiva === "encaminhadas"
                  ? styles.tabActive
                  : {})
              }}
              onClick={() => setAbaAtiva("encaminhadas")}
            >
              Encaminhadas ao síndico
            </button>

            <button
              style={{
                ...styles.tab,
                ...(abaAtiva === "historico"
                  ? styles.tabActive
                  : {})
              }}
              onClick={() => setAbaAtiva("historico")}
            >
              Histórico resolvido
            </button>
          </div>

          {listaExibida.length === 0 ? (
            <div style={styles.empty}>
              <div style={styles.emptyIcon}>
                📭
              </div>

              <h3 style={styles.emptyTitle}>
                Nenhum registro encontrado
              </h3>

              <p style={styles.emptyText}>
                Quando houver ocorrências nesta etapa,
                elas aparecerão aqui.
              </p>
            </div>
          ) : (
            <div style={styles.timeline}>
              {listaExibida.map((item) => (
                <div
                  key={item.id}
                  style={styles.timelineItem}
                >
                  <div style={styles.timelineDot}></div>

                  <div style={styles.occurrenceCard}>
                    <div style={styles.occurrenceTop}>
                      <div>
                        <div style={styles.badges}>
                          <span style={styles.originBadge}>
                            {item.origem}
                          </span>

                          <span style={styles.categoryBadge}>
                            {item.categoria}
                          </span>

                          <span
                            style={{
                              ...styles.priorityBadge,
                              ...(item.prioridade === "Urgente"
                                ? styles.priorityUrgent
                                : item.prioridade === "Alta"
                                ? styles.priorityHigh
                                : item.prioridade === "Média"
                                ? styles.priorityMedium
                                : styles.priorityLow)
                            }}
                          >
                            {item.prioridade}
                          </span>
                        </div>

                        <h3 style={styles.occurrenceTitle}>
                          {item.titulo}
                        </h3>
                      </div>

                      <span
                        style={{
                          ...styles.statusBadge,
                          ...(item.status === "Resolvido" ||
                          item.status === "Resolvida"
                            ? styles.statusResolved
                            : styles.statusForwarded)
                        }}
                      >
                        {item.status}
                      </span>
                    </div>

                    <p style={styles.description}>
                      {item.descricao}
                    </p>

                    <div style={styles.metaGrid}>
                      <span>
                        <IconeCalendario /> {item.data} às {item.hora}
                      </span>

                      <span>
                        👤 {item.porteiroNome || item.origem}
                      </span>

                      {(item.turno || item.plantao) && (
                        <span>
                          🕒 Plantão {[item.turno, item.plantao].filter(Boolean).join(" · ")}
                        </span>
                      )}

                      {item.apartamento && (
                        <span>
                          🏠 {item.apartamento}
                        </span>
                      )}
                    </div>

                    {item.status !== "Resolvido" &&
                      item.status !== "Resolvida" && (
                        <div style={styles.forwardBox}>
                          <strong>
                            Situação atual:
                          </strong>{" "}
                          {item.status === "Em Tratamento"
                            ? "o síndico está tratando esta ocorrência."
                            : item.cienteEm
                              ? `o síndico está ciente (desde ${item.cienteEm}) e ainda vai resolver.`
                              : "encaminhada ao síndico e aguardando resolução."}
                        </div>
                      )}

                    {item.respostasSindico?.length > 0 && (
                      <div style={styles.resolvedBox}>
                        <strong>Respostas do síndico</strong>
                        {item.respostasSindico.map((r) => (
                          <p key={r.id} style={styles.responseText}>
                            <small>{r.autor} · {r.data}</small><br />{r.texto}
                          </p>
                        ))}
                      </div>
                    )}

                    {(item.status === "Resolvido" ||
                      item.status === "Resolvida") && (
                      <div style={styles.resolvedBox}>
                        <strong>
                          Resolvida pelo síndico.
                        </strong>

                        {item.resolucao && (
                          <p style={styles.responseText}>
                            {item.resolucao}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Só quem registrou pode cancelar pela portaria */}
                    {meuId &&
                      item.createdByUserId === meuId &&
                      !["Resolvido", "Fechado", "Cancelado"].includes(item.status) && (
                      <div style={styles.actions}>
                        {editavel(item) && (
                          <button type="button" className="ic-livro-editar" onClick={() => editar(item)}>
                            Editar (até {hora(plantao?.endsAt)})
                          </button>
                        )}
                        <button
                          style={styles.deleteButton}
                          onClick={() =>
                            excluirRegistro(item.id)
                          }
                        >
                          Cancelar registro
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const styles = {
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
    gap: "30px",
    marginBottom: "26px",
    boxShadow: "0 22px 55px rgb(var(--ic-primary-rgb) / 0.24), 0 0 38px rgb(var(--ic-primary-bright-rgb) / 0.12)",
    border: "1px solid rgba(255,255,255,0.18)",
    position: "relative",
    overflow: "hidden"
  },

  heroBadge: {
    background: "rgba(255,255,255,0.14)",
    padding: "10px 14px",
    borderRadius: "999px",
    fontSize: "13px",
    fontWeight: "700",
    display: "inline-block",
    marginBottom: "16px",
    backdropFilter: "blur(10px)"
  },

  title: {
    margin: 0,
    fontSize: "36px",
    letterSpacing: "-0.5px"
  },

  subtitle: {
    margin: "10px 0 0",
    color: "rgba(255,255,255,0.78)",
    maxWidth: "620px",
    lineHeight: "1.5"
  },

  heroPanel: {
    background: "rgba(255,255,255,0.12)",
    border: "1px solid rgba(255,255,255,0.14)",
    borderRadius: "24px",
    padding: "22px",
    minWidth: "280px",
    backdropFilter: "blur(12px)"
  },

  heroLabel: {
    margin: 0,
    color: "rgba(255,255,255,0.7)",
    fontSize: "13px"
  },

  heroText: {
    margin: "8px 0 14px",
    fontSize: "20px"
  },

  heroStatus: {
    display: "inline-block",
    marginTop: "6px",
    background: "var(--ic-primary-soft)",
    color: "var(--ic-primary)",
    padding: "8px 12px",
    borderRadius: "999px",
    fontWeight: "700",
    fontSize: "12px"
  },

  cards: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))",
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
    boxShadow: "0 14px 35px rgb(var(--ic-primary-rgb) / 0.18)"
  },

  card: {
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.08),transparent 34%), white",
    borderRadius: "24px",
    padding: "24px",
    boxShadow: "0 16px 40px rgba(88,28,135,0.08)",
    border: "1px solid var(--ic-primary-soft-2)"
  },

  cardLabelLight: {
    margin: 0,
    color: "rgba(255,255,255,0.75)",
    fontSize: "14px"
  },

  cardNumberLight: {
    margin: "10px 0 0",
    color: "white",
    fontSize: "36px"
  },

  cardIconLight: {
    width: "56px",
    height: "56px",
    borderRadius: "18px",
    background: "rgba(255,255,255,0.16)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "28px"
  },

  cardLabel: {
    margin: 0,
    color: "#6b7280",
    fontSize: "14px"
  },

  cardNumber: {
    margin: "10px 0 0",
    color: "#111827",
    fontSize: "34px"
  },

  cardNumberGreen: {
    margin: "10px 0 0",
    color: "var(--ic-primary)",
    fontSize: "34px"
  },

  cardNumberBlue: {
    margin: "10px 0 0",
    color: "var(--ic-primary)",
    fontSize: "34px"
  },

  mainGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,380px),1fr))",
    gap: "24px",
    alignItems: "flex-start"
  },

  formCard: {
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.08),transparent 34%), white",
    borderRadius: "28px",
    padding: "26px",
    boxShadow: "0 18px 45px rgba(88,28,135,0.09)",
    border: "1px solid var(--ic-primary-soft-2)"
  },

  listCard: {
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.08),transparent 34%), white",
    borderRadius: "28px",
    padding: "26px",
    boxShadow: "0 18px 45px rgba(88,28,135,0.09)",
    border: "1px solid var(--ic-primary-soft-2)"
  },

  sectionTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "12px",
    marginBottom: "20px"
  },

  sectionTitle: {
    margin: 0,
    color: "var(--ic-primary-strong)",
    fontSize: "23px"
  },

  sectionSubtitle: {
    margin: "6px 0 0",
    color: "#6b7280",
    fontSize: "14px",
    lineHeight: "1.4"
  },

  lockBadge: {
    background: "var(--ic-primary-soft-3)",
    color: "var(--ic-primary)",
    padding: "9px 12px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "700",
    whiteSpace: "nowrap"
  },

  label: {
    display: "block",
    marginBottom: "8px",
    color: "#374151",
    fontSize: "13px",
    fontWeight: "700"
  },

  input: {
    width: "100%",
    padding: "14px 15px",
    borderRadius: "15px",
    border: "1px solid var(--ic-primary-border)",
    outline: "none",
    fontSize: "14px",
    marginBottom: "15px",
    boxSizing: "border-box",
    background: "#fbfaff"
  },

  textarea: {
    width: "100%",
    minHeight: "140px",
    padding: "14px 15px",
    borderRadius: "15px",
    border: "1px solid var(--ic-primary-border)",
    outline: "none",
    fontSize: "14px",
    marginBottom: "16px",
    boxSizing: "border-box",
    background: "#fbfaff",
    resize: "vertical",
    fontFamily: "Arial",
    lineHeight: "1.5"
  },

  submitButton: {
    width: "100%",
    background:
      "linear-gradient(135deg,var(--ic-primary-strong),var(--ic-primary-light))",
    color: "white",
    border: "none",
    padding: "15px",
    borderRadius: "16px",
    cursor: "pointer",
    fontWeight: "800",
    boxShadow: "0 12px 25px rgb(var(--ic-primary-rgb) / 0.20)"
  },

  formHint: {
    margin: "14px 0 0",
    color: "#6b7280",
    fontSize: "13px",
    lineHeight: "1.5",
    textAlign: "center"
  },

  listHeader: {
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "18px",
    marginBottom: "18px"
  },

  search: {
    padding: "13px 15px",
    borderRadius: "15px",
    border: "1px solid var(--ic-primary-border)",
    outline: "none",
    minWidth: 0,
    flex: "1 1 220px",
    maxWidth: "100%",
    background: "#fbfaff"
  },

  tabs: {
    display: "flex",
    background: "var(--ic-primary-soft-4)",
    padding: "6px",
    borderRadius: "18px",
    marginBottom: "22px",
    gap: "6px"
  },

  tab: {
    flex: 1,
    border: "none",
    background: "transparent",
    padding: "12px",
    borderRadius: "14px",
    cursor: "pointer",
    fontWeight: "800",
    color: "#6b7280"
  },

  tabActive: {
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.08),transparent 34%), white",
    color: "var(--ic-primary-strong)",
    boxShadow: "0 6px 18px rgba(15,23,42,0.08)"
  },

  empty: {
    background: "#fbfaff",
    borderRadius: "22px",
    padding: "45px",
    textAlign: "center",
    border: "1px dashed var(--ic-primary-border)"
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
    color: "#6b7280",
    margin: "8px 0 0"
  },

  timeline: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    gap: "18px"
  },

  timelineItem: {
    display: "grid",
    gridTemplateColumns: "18px 1fr",
    gap: "14px"
  },

  timelineDot: {
    width: "14px",
    height: "14px",
    borderRadius: "50%",
    background: "var(--ic-primary-light)",
    marginTop: "26px",
    boxShadow: "0 0 0 6px var(--ic-primary-soft)"
  },

  occurrenceCard: {
    background: "#fbfaff",
    border: "1px solid var(--ic-primary-border-soft)",
    borderRadius: "24px",
    padding: "22px"
  },

  occurrenceTop: {
    display: "flex",
    justifyContent: "space-between",
    gap: "18px",
    alignItems: "flex-start"
  },

  badges: {
    display: "flex",
    flexWrap: "wrap",
    gap: "8px",
    marginBottom: "10px"
  },

  originBadge: {
    background: "var(--ic-primary-soft)",
    color: "var(--ic-primary)",
    padding: "7px 11px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "800"
  },

  categoryBadge: {
    background: "#e0f2fe",
    color: "#0369a1",
    padding: "7px 11px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "800"
  },

  priorityBadge: {
    padding: "7px 11px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "800"
  },

  priorityLow: {
    background: "var(--ic-primary-soft)",
    color: "var(--ic-primary)"
  },

  priorityMedium: {
    background: "#fef3c7",
    color: "#92400e"
  },

  priorityHigh: {
    background: "#ffedd5",
    color: "#c2410c"
  },

  priorityUrgent: {
    background: "#fee2e2",
    color: "#dc2626"
  },

  occurrenceTitle: {
    margin: 0,
    color: "#111827",
    fontSize: "20px"
  },

  statusBadge: {
    padding: "9px 13px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "800",
    whiteSpace: "nowrap"
  },

  statusForwarded: {
    background: "#fef3c7",
    color: "#92400e"
  },

  statusResolved: {
    background: "var(--ic-primary-soft)",
    color: "var(--ic-primary)"
  },

  description: {
    color: "#374151",
    lineHeight: "1.6",
    margin: "15px 0"
  },

  metaGrid: {
    display: "flex",
    flexWrap: "wrap",
    gap: "10px",
    color: "#6b7280",
    fontSize: "13px",
    marginBottom: "14px"
  },

  forwardBox: {
    background: "#fffbeb",
    border: "1px solid #fde68a",
    color: "#92400e",
    padding: "14px",
    borderRadius: "16px",
    fontSize: "14px"
  },

  resolvedBox: {
    background: "var(--ic-primary-soft-3)",
    border: "1px solid var(--ic-primary-border-soft)",
    color: "var(--ic-primary)",
    padding: "14px",
    borderRadius: "16px",
    fontSize: "14px"
  },

  responseText: {
    margin: "8px 0 0",
    color: "#374151",
    lineHeight: "1.5"
  },

  actions: {
    display: "flex",
    justifyContent: "flex-end",
    marginTop: "14px"
  },

  deleteButton: {
    background: "#fee2e2",
    color: "#dc2626",
    border: "none",
    padding: "11px 14px",
    borderRadius: "13px",
    cursor: "pointer",
    fontWeight: "800"
  }
};

export default OcorrenciasPorteiro;