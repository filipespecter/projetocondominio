import {FiSettings,FiCreditCard,FiAlertTriangle} from "react-icons/fi";
import CondominiumRequests from "../../components/CondominiumRequests.jsx";
import ApagarDadosCondominio from "../../components/ApagarDadosCondominio.jsx";
import ExportacaoDados from "../../components/ExportacaoDados.jsx";
import PreferenciasReservasAlertas from "../../components/PreferenciasReservasAlertas.jsx";
import "../../styles/preferenciasAlertas.css";
import "./GestaoVisual.css";
import WhatsAppConnection from "../../components/WhatsAppConnection.jsx";
import { confirmDialog, notify } from "../../components/GlobalDialogs.jsx";
import { useEffect, useState } from "react";
import configurationApi from "../../Services/configurationApi.js";
import { applyCondominiumTheme } from "../../utils/condominiumTheme.js";
import { mascaraCNPJ, mascaraTelefone } from "../../utils/mascaras.js";
import { rotulo } from "../../utils/rotulosPtBr.js";
import { erroSenha } from "../../utils/senhaPolicy.js";
import SenhaInput from "../../components/SenhaInput.jsx";
import UsuarioPadrao from "../../components/UsuarioPadrao.jsx";

function Configuracoes() {
  const [abaAtiva, setAbaAtiva] = useState("dados");
  const [salvo, setSalvo] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const [, setCarregando] = useState(true);
  const [currentUser, setCurrentUser] = useState(null);

  const [config, setConfig] = useState({
    nomeCondominio: "", cnpj: "", endereco: "", telefone: "", sindico: "", email: "",
    corTema: "#8b5cf6", tema: { corPrincipal: "#8b5cf6", corSecundaria: "#5b21b6", aplicarTemaPersonalizado: false, logoUrl: "", atualizadoEm: "" },
    logoUrl: "", plano: "Carregando…", statusComercial: "Carregando…", quantidadeUnidades: "", responsavelTecnico: "", observacoesComerciais: ""
  });

  const [preferencias, setPreferencias] = useState({
    nomeSistema: "InfinityCondo", assinaturaRelatorios: "Síndico / Administração", formatoData: "pt-BR",
    notificacoes: true, confirmacaoExclusao: true, backupAutomatico: true,
    notificarReserva: true, notificarEncomenda: true, notificarOcorrencia: true, notificarVisitante: true, notificarSugestao: true, notificarReclamacao: true,
    antecedenciaReservaHoras: 0, emailsAlerta: [], alertasEmail: {}
  });

  const [whatsappConfig, setWhatsappConfig] = useState({ ativo: false, channel: "EMAIL", provider: "Meta Cloud API", token: "", appSecret: "", verifyToken: "", phoneNumberId: "", templateName: "", languageCode: "pt_BR", apiVersion: "v23.0", numeroEmpresa: "", webhook: "" });
  const [biConfig, setBiConfig] = useState({ periodoPadrao: "30dias", exportacaoAutomatica: false, retencaoHistorico: "12 meses", dashboardExecutivo: true });
  const [segurancaConfig, setSegurancaConfig] = useState({ jwtAtivo: true, tempoSessao: 60, refreshToken: true, loginPorPerfil: true });

  const usuarioInicial = { nome: "", usuario: "", senha: "", perfil: "sub", status: "Ativo" };
  const [usuariosSindico, setUsuariosSindico] = useState([]);
  const [novoUsuario, setNovoUsuario] = useState(usuarioInicial);
  const [editId, setEditId] = useState(null);
  const [credenciaisMestre, setCredenciaisMestre] = useState({ usuario: "", senha: "", confirmarSenha: "" });
  const [ultimoBackup, setUltimoBackup] = useState("Backup operacional gerenciado pelo servidor");

  const isMestre = currentUser?.role === "CONDOMINIUM_ADMIN" || currentUser?.perfil === "mestre";

  useEffect(() => { carregarTudo(); }, []);

  function feedback(texto) {
    setMensagem(texto); setSalvo(true);
    setTimeout(() => { setSalvo(false); setMensagem(""); }, 3000);
  }

  async function executar(acao, sucesso) {
    try { await acao(); if (sucesso) feedback(sucesso); }
    catch (error) { console.error(error); notify(error?.message || "Não foi possível concluir a operação.", "error"); }
  }

  async function carregarTudo() {
    setCarregando(true);
    try {
      const data = await configurationApi.getAll();
      if (data?.condominium) setConfig((prev) => ({ ...prev, ...data.condominium, corTema: data.condominium.tema?.corPrincipal || data.condominium.corTema || prev.corTema, tema: { ...prev.tema, ...(data.condominium.tema || {}) } }));
      if (data?.preferences) setPreferencias((prev) => ({ ...prev, ...data.preferences }));
      if (data?.whatsapp) setWhatsappConfig((prev) => ({ ...prev, ...data.whatsapp }));
      if (data?.bi) setBiConfig((prev) => ({ ...prev, ...data.bi }));
      if (data?.security) setSegurancaConfig((prev) => ({ ...prev, ...data.security, jwtAtivo: true, refreshToken: true, loginPorPerfil: true }));
      setUsuariosSindico(Array.isArray(data?.users) ? data.users : []);
      setCurrentUser(data?.currentUser || null);
      const master = (data?.users || []).find((u) => u.perfil === "mestre");
      setCredenciaisMestre({ usuario: master?.usuario || data?.currentUser?.usuario || "", senha: "", confirmarSenha: "" });
    } catch (error) {
      console.error(error); notify(error?.message || "Não foi possível carregar as configurações.", "error");
    } finally { setCarregando(false); }
  }

  async function salvarDadosCondominio(mode) {
    if(!isMestre)return;
    await executar(async () => {
      const aplicarTemaPersonalizado = Boolean(config.tema?.aplicarTemaPersonalizado);

      await configurationApi.updateCondominium({
        ...(mode==="dados"?Object.fromEntries(["nomeCondominio","sindico","email","telefone","endereco"].map(k=>[k,config[k]])):{logoUrl:config.logoUrl}),
        tema: {
          ...(config.tema || {}),
          corPrincipal: config.corTema,
          aplicarTemaPersonalizado,
          atualizadoEm: new Date().toISOString(),
        },
      });

      const temaSalvo = {
        corPrincipal: config.corTema,
        aplicarTemaPersonalizado,
      };
      applyCondominiumTheme(temaSalvo);
      window.dispatchEvent(new CustomEvent("infinitycondo:theme-updated", {
        detail: { theme: temaSalvo },
      }));

      await carregarTudo();
    }, "Dados do condomínio salvos com sucesso.");
  }

  async function salvarPreferencias() {
    await executar(async () => { await configurationApi.updateSettings("preferences", preferencias); }, "Preferências salvas com sucesso.");
  }

  const [messagingHistory,setMessagingHistory]=useState([]);
  async function carregarHistorico() { await executar(async()=>setMessagingHistory(await configurationApi.messagingHistory()), "Histórico atualizado."); }
  async function conferirEntrega(id) { await executar(async()=>{const result=await configurationApi.checkMessageDelivery(id);notify(result.message, "info");setMessagingHistory(await configurationApi.messagingHistory());}, "Consulta de entrega concluída."); }
  async function reenviarAviso(id) {if(!await confirmDialog("Você conferiu os dados? Deseja confirmar uma nova tentativa de envio?"))return;await executar(async()=>{await configurationApi.retryMessage(id, true); setMessagingHistory(await configurationApi.messagingHistory());}, "Nova tentativa registrada.");}






  async function salvarUsuarioAdministrativo() {
    if (!isMestre) return notify("Apenas o Síndico Mestre pode gerenciar usuários.", "error");
    if (!novoUsuario.nome || !novoUsuario.usuario || (!editId && !novoUsuario.senha)) return notify("Preencha nome, usuário e senha.", "error");
    if (novoUsuario.senha && erroSenha(novoUsuario.senha)) return notify(erroSenha(novoUsuario.senha), "error");

    await executar(async () => {
      if (editId) await configurationApi.updateUser(editId, novoUsuario);
      else await configurationApi.createUser(novoUsuario);
      setNovoUsuario(usuarioInicial); setEditId(null); await carregarTudo();
    }, "Usuário salvo com sucesso.");
  }

  function editarUsuario(usuario) {
    if (usuario.perfil === "mestre") { setAbaAtiva("seguranca"); return; }
    setNovoUsuario({ nome: usuario.nome || "", usuario: usuario.usuario || "", senha: "", perfil: "sub", status: usuario.status || "Ativo" });
    setEditId(usuario.id);
  }

  async function excluirUsuario(id) {
    if (!isMestre) return notify("Apenas o Síndico Mestre pode excluir usuários.", "error");
    const usuario = usuariosSindico.find((u) => u.id === id);
    if (usuario?.perfil === "mestre") return notify("O usuário mestre não pode ser excluído.", "error");
    if (!await confirmDialog("Deseja excluir este usuário administrativo?")) return;
    await executar(async () => { await configurationApi.removeUser(id); await carregarTudo(); }, "Usuário excluído com sucesso.");
  }

  async function alterarStatusUsuario(id) {
    if (!isMestre) return notify("Apenas o Síndico Mestre pode alterar a situação.", "error");
    await executar(async () => { await configurationApi.toggleUser(id); await carregarTudo(); }, "Situação atualizada com sucesso.");
  }

  async function alterarCredenciaisMestre() {
    if (!isMestre) return notify("Apenas o Síndico Mestre pode alterar estas credenciais.", "error");
    if (!credenciaisMestre.usuario) return notify("Informe o novo usuário.", "error");
    if (credenciaisMestre.senha && erroSenha(credenciaisMestre.senha)) return notify(erroSenha(credenciaisMestre.senha), "error");
    if (credenciaisMestre.senha && credenciaisMestre.senha !== credenciaisMestre.confirmarSenha) return notify("As senhas não conferem.", "error");

    await executar(async () => {
      await configurationApi.updateMasterCredentials({ usuario: credenciaisMestre.usuario, senha: credenciaisMestre.senha || undefined });
      setCredenciaisMestre((prev) => ({ ...prev, senha: "", confirmarSenha: "" }));
      await carregarTudo();
    }, "Credenciais atualizadas com sucesso. No próximo login use o novo usuário.");
  }

  function gerarBackup() {
    if (!isMestre) return notify("Apenas o Síndico Mestre pode exportar configurações.", "error");
    const exportacao = { sistema: "InfinityCondo", tipo: "exportacao-configuracoes", geradoEm: new Date().toISOString(), config, preferencias, whatsappConfig: { ...whatsappConfig, token: whatsappConfig.token ? "[PROTEGIDO]" : "" }, biConfig, segurancaConfig: { tempoSessao: segurancaConfig.tempoSessao } };
    const blob = new Blob([JSON.stringify(exportacao, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = `infinitycondo-config-${Date.now()}.json`; link.click(); URL.revokeObjectURL(url);
    const agora = new Date().toLocaleString("pt-BR"); setUltimoBackup(agora); feedback("Exportação das configurações gerada. O backup real do PostgreSQL é feito no servidor.");
  }

  const temaPersonalizadoAtivo = Boolean(config.tema?.aplicarTemaPersonalizado);
  const corPadraoInfinityCondo = "#7c3aed";
  const corPreview = temaPersonalizadoAtivo ? config.corTema : corPadraoInfinityCondo;

  return (
    <div className="ic-pkg-reference ic-nov-settings">
      <header className="ic-pkg-hero"><div className="ic-pkg-heading"><span className="ic-pkg-icon"><FiSettings/></span><div><h1>Configurações</h1><p>Gerencie os dados e as preferências do condomínio.</p></div></div></header>
      {salvo&&<div role="status" style={styles.success}>{mensagem}</div>}
      <div className="ic-nov-layout">
      <nav className="ic-nov-nav" aria-label="Configurações">{[["dados","Dados cadastrais"],["aparencia","Aparência"],["plano","Plano e acesso"],["usuarios","Usuários"],["seguranca","Segurança"],["backup","Backup"],["whatsapp","WhatsApp"],["preferencias","Preferências"],...(isMestre?[["risco","Área de risco"]]:[])].map(([id,label])=><button type="button" key={id} className={abaAtiva===id?"ic-pkg-primary":"ic-pkg-outline"} aria-pressed={abaAtiva===id} onClick={()=>setAbaAtiva(id)}>{label}</button>)}</nav>
      <div className="ic-nov-content">
      {abaAtiva==="dados"&&<div className="ic-nov-overview"><section className="ic-nov-card"><h2>Dados cadastrais</h2><p>Informações principais do condomínio.</p><form className="ic-nov-fields" onSubmit={e=>{e.preventDefault();void salvarDadosCondominio("dados");}}>
      {[["nomeCondominio","Nome do condomínio"],["cnpj","CNPJ"],["sindico","Nome do síndico"],["telefone","Telefone"],["email","E-mail"],["endereco","Endereço"]].map(([id,label])=><div key={id} className={["email","endereco"].includes(id)?"ic-nov-full":undefined}><label>{label}<input value={id==="cnpj"?mascaraCNPJ(config[id]??""):id==="telefone"?mascaraTelefone(config[id]??""):config[id]??""} readOnly={!isMestre||id==="cnpj"} required={id==="nomeCondominio"} type={id==="email"?"email":"text"} inputMode={id==="telefone"?"tel":undefined} maxLength={id==="telefone"?20:undefined} placeholder={id==="telefone"?"(85) 3333-4444":undefined} onChange={e=>setConfig({...config,[id]:id==="telefone"?mascaraTelefone(e.target.value):e.target.value})}/></label>{isMestre&&id==="cnpj"&&<button type="button" className="ic-pkg-outline" style={{marginTop:8}} onClick={()=>setAbaAtiva("cnpj")}>Solicitar alteração</button>}</div>)}
      {isMestre&&<div className="ic-nov-full"><button className="ic-pkg-primary">Salvar alterações</button> <small>A Central será avisada quando os dados forem atualizados.</small></div>}</form></section>
      <aside className="ic-nov-aside"><section className="ic-nov-card"><h2>Plano e acesso</h2><strong>{config.plano}</strong>{isMestre&&<p><a className="ic-pkg-primary" href="/dashboard/financeiro#assinatura"><FiCreditCard/> Pagar assinatura</a></p>}</section>{isMestre&&<section className="ic-nov-card"><h2><FiAlertTriangle/> Área de risco</h2><button type="button" className="ic-pkg-outline" onClick={()=>setAbaAtiva("risco")}>Reiniciar cadastros</button></section>}</aside></div>}
      {abaAtiva==="plano"&&<section className="ic-nov-card"><h2>Plano e acesso</h2><p>{config.plano}</p>{isMestre&&<a className="ic-pkg-primary" href="/dashboard/financeiro#assinatura">Ver assinatura e pagamento</a>}</section>}
      {abaAtiva==="risco"&&isMestre&&<ApagarDadosCondominio/>}
      {abaAtiva==="cnpj"&&isMestre&&<CondominiumRequests mode="CNPJ"/>}
      {abaAtiva==="aparencia"&&<section className="ic-nov-card"><h2>Aparência</h2><div className="ic-nov-fields">
            <Campo label="Personalização visual">
              <ToggleCard
                title="Personalizar cores do condomínio"
                description="Ative somente se quiser substituir o roxo padrão do InfinityCondo pela identidade visual deste condomínio."
                checked={temaPersonalizadoAtivo}
                onChange={(checked) =>
                  setConfig((prev) => ({
                    ...prev,
                    tema: {
                      ...(prev.tema || {}),
                      aplicarTemaPersonalizado: checked,
                    },
                  }))
                }
              />

              <div style={{ ...styles.colorSelectorBox, opacity: temaPersonalizadoAtivo ? 1 : 0.55 }}>
                <div style={styles.colorSelectorHeader}>
                  <div>
                    <strong>Cor principal do condomínio</strong>
                    <p style={styles.colorHelp}>
                      {temaPersonalizadoAtivo
                        ? "Escolha a cor e salve os dados do condomínio para aplicá-la aos portais do síndico, porteiro e morador."
                        : "A personalização está desativada. O sistema continuará usando o roxo padrão do InfinityCondo."}
                    </p>
                  </div>

                  <div style={styles.colorRow}>
                    <input
                      type="color"
                      value={config.corTema}
                      disabled={!temaPersonalizadoAtivo}
                      onChange={(e) => {
                        const cor = e.target.value;
                        setConfig((prev) => ({
                          ...prev,
                          corTema: cor,
                          tema: {
                            ...(prev.tema || {}),
                            corPrincipal: cor,
                          },
                        }));
                      }}
                      style={{
                        ...styles.colorInput,
                        cursor: temaPersonalizadoAtivo ? "pointer" : "not-allowed",
                      }}
                    />

                    <strong>{temaPersonalizadoAtivo ? config.corTema : corPadraoInfinityCondo}</strong>
                  </div>
                </div>

                <div
                  style={{
                    ...styles.colorPreview,
                    borderColor: corPreview
                  }}
                >
                  <div
                    style={{
                      ...styles.colorPreviewHeader,
                      background: corPreview
                    }}
                  >
                    Preview do condomínio
                  </div>

                  <div style={styles.colorPreviewBody}>
                    <strong>{config.nomeCondominio || "Nome do condomínio"}</strong>
                    <span>
                      {temaPersonalizadoAtivo
                        ? "Esta cor será aplicada após salvar."
                        : "Usando a identidade roxa padrão do InfinityCondo."}
                    </span>
                  </div>
                </div>
              </div>
            </Campo>

            <Campo label="Logo do condomínio URL">
              <input
                value={config.logoUrl}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    logoUrl: e.target.value,
                    tema: {
                      ...(config.tema || {}),
                      logoUrl: e.target.value,
                      atualizadoEm: new Date().toISOString()
                    }
                  })
                }
                style={styles.input}
                placeholder="https://..."
              />
            </Campo>

</div>{isMestre&&<button type="button" className="ic-pkg-primary" style={{marginTop:18}} onClick={()=>salvarDadosCondominio("aparencia")}>Salvar aparência</button>}</section>}
      {abaAtiva === "usuarios" && (
        <section style={styles.panel}>
          <div style={styles.panelHeader}>
            <div>
              <span style={styles.panelBadge}>Usuários administrativos</span>
              <h2 style={styles.panelTitle}>Síndico Mestre e Subsíndico</h2>
            </div>
          </div>

          {!isMestre && (
            <div style={styles.warningBox}>
              Apenas o Síndico Mestre pode criar, editar ou excluir usuários.
            </div>
          )}

          <div style={styles.userGrid}>
            {usuariosSindico.map((u) => (
              <div key={u.id} style={styles.userCard}>
                <div style={styles.userTop}>
                  <div style={styles.userAvatar}>
                    {u.perfil === "mestre" ? "👑" : "🛡️"}
                  </div>

                  <span
                    style={{
                      ...styles.statusBadge,
                      background: u.status === "Ativo" ? "var(--ic-primary-soft)" : "#fee2e2",
                      color: u.status === "Ativo" ? "var(--ic-primary)" : "#dc2626"
                    }}
                  >
                    {rotulo(u.status)}
                  </span>
                </div>

                <h3 style={styles.userName}>{u.nome}</h3>

                <p style={styles.userText}>
                  Usuário: <strong>{u.usuario}</strong>
                </p>

                <p style={styles.userText}>
                  Perfil:{" "}
                  <strong>
                    {u.perfil === "mestre" ? "Síndico Mestre" : "Subsíndico"}
                  </strong>
                </p>

                <div style={styles.userActions}>
                  <button style={styles.editButton} onClick={() => editarUsuario(u)}>
                    Editar
                  </button>

                  {u.perfil !== "mestre" && (
                    <>
                      <button
                        style={styles.neutralButton}
                        onClick={() => alterarStatusUsuario(u.id)}
                      >
                        Alterar situação
                      </button>

                      <button
                        style={styles.deleteButton}
                        onClick={() => excluirUsuario(u.id)}
                      >
                        Excluir
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div style={styles.subPanel}>
            <h3 style={styles.subTitle}>
              {editId ? "Editar Subsíndico" : "Criar Subsíndico"}
            </h3>

            <div style={styles.formGrid}>
              <Campo label="Nome">
                <input
                  value={novoUsuario.nome}
                  onChange={(e) =>
                    setNovoUsuario({ ...novoUsuario, nome: e.target.value })
                  }
                  style={styles.input}
                  disabled={!isMestre}
                />
              </Campo>

              <Campo label="Usuário">
                <UsuarioPadrao
                  key={editId ?? "novo"}
                  nome={novoUsuario.nome}
                  value={novoUsuario.usuario}
                  novo={!editId}
                  ignorarUserId={editId}
                  onChange={(usuario) => setNovoUsuario((atual) => ({ ...atual, usuario }))}
                  inputStyle={styles.input}
                  disabled={!isMestre}
                />
              </Campo>

              <Campo label="Senha">
                <SenhaInput
                  autoComplete="new-password"
                  value={novoUsuario.senha}
                  onChange={(e) =>
                    setNovoUsuario({ ...novoUsuario, senha: e.target.value })
                  }
                  style={styles.input}
                  disabled={!isMestre}
                />
              </Campo>

              <Campo label="Situação">
                <select
                  value={novoUsuario.status}
                  onChange={(e) =>
                    setNovoUsuario({ ...novoUsuario, status: e.target.value })
                  }
                  style={styles.input}
                  disabled={!isMestre}
                >
                  <option value={config.statusComercial}>{rotulo(config.statusComercial)}</option>
                  <option>Inativo</option>
                </select>
              </Campo>
            </div>

            <button
              style={{...styles.primaryButton, marginTop: 20}}
              onClick={salvarUsuarioAdministrativo}
              disabled={!isMestre}
            >
              Salvar Subsíndico
            </button>
          </div>
        </section>
      )}

      {abaAtiva === "seguranca" && (
        <section style={styles.panel}>
          <div style={styles.panelHeader}>
            <div>
              <span style={styles.panelBadgeGold}>Segurança e senhas</span>
              <h2 style={styles.panelTitle}>Suas credenciais de acesso</h2>
            </div>


          </div>

          <div style={styles.formGrid}>
            <Campo label="Seu usuário de acesso">
              <UsuarioPadrao
                key={currentUser?.id ?? "mestre"}
                value={credenciaisMestre.usuario}
                novo={false}
                ignorarUserId={currentUser?.id ?? null}
                onChange={(usuario) => setCredenciaisMestre((atual) => ({ ...atual, usuario }))}
                inputStyle={styles.input}
                disabled={!isMestre}
              />
            </Campo>

            <Campo label="Nova senha">
              <SenhaInput
                value={credenciaisMestre.senha}
                onChange={(e) =>
                  setCredenciaisMestre({
                    ...credenciaisMestre,
                    senha: e.target.value
                  })
                }
                style={styles.input}
                disabled={!isMestre}
              />
            </Campo>

            <Campo label="Confirmar senha">
              <SenhaInput
                value={credenciaisMestre.confirmarSenha}
                onChange={(e) =>
                  setCredenciaisMestre({
                    ...credenciaisMestre,
                    confirmarSenha: e.target.value
                  })
                }
                style={styles.input}
                disabled={!isMestre}
              />
            </Campo>

          </div>

          <button
            style={{...styles.primaryButton, marginTop: 20}}
            onClick={alterarCredenciaisMestre}
            disabled={!isMestre}
          >
            Atualizar credenciais
          </button>
        </section>
      )}
            {abaAtiva === "backup" && (
        <section style={styles.panel}>
          <div style={styles.panelHeader}>
            <div>
              <span style={styles.panelBadge}>Backup e restauração</span>
              <h2 style={styles.panelTitle}>Proteção dos dados locais</h2>
            </div>
          </div>

          <ExportacaoDados habilitado={isMestre} />

          <div style={styles.infoGrid}>
            <InfoCard title="Última exportação" value={ultimoBackup} />
            <InfoCard title="Permissão" value={isMestre ? "Liberado" : "Restrito"} />
            <InfoCard title="Tipo" value="Apenas configurações" />
          </div>

          <div style={styles.backupGrid}>
            <div style={styles.backupCard}>
              <h3>💾 Exportar configurações</h3>
              <p>
                Baixe um JSON com as configurações deste condomínio.
                Para moradores, avisos, reservas e outros registros, use "Exportar dados por período" acima.
              </p>

              <button
                style={styles.primaryButton}
                onClick={gerarBackup}
                disabled={!isMestre}
              >
                Exportar configurações
              </button>
            </div>

            <div style={styles.backupCardGold}>
              <h3>♻️ Backup do banco de dados</h3>
              <p>
                O backup completo do servidor continua com a equipe da plataforma. Em caso de perda geral de dados, solicite a restauração à Star Infinity Code.
              </p>
            </div>
          </div>
        </section>
      )}

      {abaAtiva === "whatsapp" && (
        <section className="ic-messaging-settings" style={styles.panel}>
          <div style={styles.panelHeader}><div><span style={styles.panelBadgeGold}>Avisos de encomendas</span><h2 style={styles.panelTitle}>WhatsApp e e-mail</h2><p>O padrão é enviar pelos dois canais, com confirmação na encomenda.</p></div></div>
          <p style={styles.warningBox}>Cadastrar não dispara mensagens. A portaria confere os destinatários e confirma o envio. Uma falha no WhatsApp não impede a tentativa por e-mail; cada canal tem seu próprio resultado.</p>
          <WhatsAppConnection config={whatsappConfig} onUpdated={carregarTudo} />
          <h3>Histórico de avisos</h3><p>Enviado significa aceito pelo provedor; entregue exige confirmação do provedor. Não compartilhe credenciais nos chamados.</p><button style={styles.secondaryButton} onClick={carregarHistorico}>Atualizar histórico</button>
          <div style={{overflowX:"auto"}}><table><thead><tr><th>Data</th><th>Canal</th><th>Destinatário</th><th>Situação</th><th>Ação</th></tr></thead><tbody>{messagingHistory.map(item=><tr key={item.id}><td>{new Date(item.createdAt).toLocaleString("pt-BR")}</td><td>{rotulo(item.channel)}</td><td>{item.recipient}</td><td>{({SENT:"Aceito pelo serviço",DELIVERED:"Entrega confirmada",FAILED:"Falha / conferir resultado",PENDING:"Pendente",CANCELED:"Cancelado"})[item.status]||item.status}{item.lastError&&<small style={{display:"block"}}>{item.lastError}</small>}</td><td>{item.provider==="WAHA"&&item.status==="SENT"&&<button onClick={()=>conferirEntrega(item.id)}>Conferir entrega</button>}{["FAILED","PENDING"].includes(item.status)&&<button onClick={()=>reenviarAviso(item.id)}>Tentar novamente</button>}</td></tr>)}</tbody></table></div>
        </section>
      )}

      {abaAtiva === "preferencias" && (
        <section style={styles.panel}>
          <div style={styles.panelHeader}>
            <div>
              <span style={styles.panelBadge}>Preferências</span>
              <h2 style={styles.panelTitle}>Comportamento do sistema</h2>
            </div>

            <button style={styles.primaryButton} onClick={salvarPreferencias}>
              Salvar preferências
            </button>
          </div>

          <div style={styles.formGrid}>
            <Campo label="Nome do sistema">
              <input
                value={preferencias.nomeSistema}
                onChange={(e) =>
                  setPreferencias({
                    ...preferencias,
                    nomeSistema: e.target.value
                  })
                }
                style={styles.input}
              />
            </Campo>

            <Campo label="Assinatura padrão dos relatórios">
              <input
                value={preferencias.assinaturaRelatorios}
                onChange={(e) =>
                  setPreferencias({
                    ...preferencias,
                    assinaturaRelatorios: e.target.value
                  })
                }
                style={styles.input}
              />
            </Campo>

            <Campo label="Formato de data">
              <select
                value={preferencias.formatoData}
                onChange={(e) =>
                  setPreferencias({
                    ...preferencias,
                    formatoData: e.target.value
                  })
                }
                style={styles.input}
              >
                <option value="pt-BR">Brasil</option>
                <option value="en-US">Estados Unidos</option>
              </select>
            </Campo>
          </div>

          <div style={styles.preferenceGrid}>
            <ToggleCard
              title="Notificações gerais"
              description="Ativa alertas internos do sistema."
              checked={preferencias.notificacoes}
              onChange={(valor) =>
                setPreferencias({ ...preferencias, notificacoes: valor })
              }
            />

            <ToggleCard
              title="Notificar reservas"
              description="Registra alertas sobre reservas dos moradores."
              checked={preferencias.notificarReserva}
              onChange={(valor) =>
                setPreferencias({ ...preferencias, notificarReserva: valor })
              }
            />

            <ToggleCard
              title="Notificar encomendas"
              description="Prepara avisos de encomendas para sistema e WhatsApp."
              checked={preferencias.notificarEncomenda}
              onChange={(valor) =>
                setPreferencias({ ...preferencias, notificarEncomenda: valor })
              }
            />

            <ToggleCard
              title="Notificar ocorrências"
              description="Alertas de ocorrências registradas pela portaria."
              checked={preferencias.notificarOcorrencia}
              onChange={(valor) =>
                setPreferencias({ ...preferencias, notificarOcorrencia: valor })
              }
            />

            <ToggleCard
              title="Notificar visitantes"
              description="Alertas sobre entrada, autorização e saída de visitantes."
              checked={preferencias.notificarVisitante}
              onChange={(valor) =>
                setPreferencias({ ...preferencias, notificarVisitante: valor })
              }
            />

            <ToggleCard
              title="Notificar sugestões"
              description="Alertas de sugestões e reclamações enviadas por moradores."
              checked={preferencias.notificarSugestao}
              onChange={(valor) =>
                setPreferencias({ ...preferencias, notificarSugestao: valor })
              }
            />

            <ToggleCard
              title="Confirmar exclusões"
              description="Exibe confirmação antes de apagar registros."
              checked={preferencias.confirmacaoExclusao}
              onChange={(valor) =>
                setPreferencias({ ...preferencias, confirmacaoExclusao: valor })
              }
            />

            <ToggleCard
              title="Backup automático"
              description="Mantém cópias periódicas conforme a política de backup configurada."
              checked={preferencias.backupAutomatico}
              onChange={(valor) =>
                setPreferencias({ ...preferencias, backupAutomatico: valor })
              }
            />
          </div>

          <PreferenciasReservasAlertas preferencias={preferencias} setPreferencias={setPreferencias} />

          <h3 style={{ margin: "22px 0 6px" }}>Cadastro de moradores: campos obrigatórios</h3>
          <p style={{ margin: "0 0 12px", color: "#64748b" }}>
            Nome, telefone e e-mail são sempre obrigatórios (o dependente fica dispensado de telefone e e-mail).
            Marque os outros campos que também devem ser obrigatórios. Cadastros antigos incompletos continuam editáveis.
          </p>
          <div style={styles.preferenceGrid}>
            {[["Nome", "Sempre obrigatório."], ["Telefone", "Sempre obrigatório."], ["E-mail", "Sempre obrigatório."]].map(([t, d]) => (
              <label key={t} style={{ ...styles.toggleCard, opacity: 0.75 }}>
                <div><strong>{t}</strong><p>{d}</p></div>
                <input type="checkbox" checked readOnly disabled aria-label={`${t}: sempre obrigatório`} />
              </label>
            ))}
            <ToggleCard
              title="Documento (CPF/RG)"
              description="Exigir documento no cadastro do morador."
              checked={preferencias.camposObrigatoriosMorador?.documento === true}
              onChange={(valor) =>
                setPreferencias({ ...preferencias, camposObrigatoriosMorador: { ...(preferencias.camposObrigatoriosMorador || {}), documento: valor } })
              }
            />
            <ToggleCard
              title="Data de nascimento"
              description="Exigir data de nascimento no cadastro do morador."
              checked={preferencias.camposObrigatoriosMorador?.dataNascimento === true}
              onChange={(valor) =>
                setPreferencias({ ...preferencias, camposObrigatoriosMorador: { ...(preferencias.camposObrigatoriosMorador || {}), dataNascimento: valor } })
              }
            />
          </div>
        </section>
      )}
      </div></div>
    </div>
  );
}

function Campo({ label, children }) {
  return (
    <div style={styles.group}>
      <label style={styles.label}>{label}</label>
      {children}
    </div>
  );
}

function InfoCard({ title, value }) {
  return (
    <div style={styles.infoCard}>
      <span>{title}</span>
      <strong>{value}</strong>
    </div>
  );
}

function ToggleCard({ title, description, checked, onChange }) {
  return (
    <label style={styles.toggleCard}>
      <div>
        <strong>{title}</strong>
        <p>{description}</p>
      </div>

      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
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
    background: "linear-gradient(135deg,#ffffff,var(--ic-primary-soft-3))",
    border: "1px solid var(--ic-primary-soft)",
    color: "#111827",
    borderRadius: "28px",
    padding: "34px",
    display: "flex",
    justifyContent: "space-between",
    gap: "24px",
    alignItems: "center",
    boxShadow: "0 18px 45px rgba(88,28,135,0.09)",
    marginBottom: "22px"
  },

  heroBadge: {
    display: "inline-block",
    background: "var(--ic-primary-soft)",
    border: "1px solid var(--ic-primary-border-soft)",
    color: "var(--ic-primary)",
    padding: "8px 12px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "900",
    marginBottom: "14px"
  },

  title: {
    margin: 0,
    fontSize: "42px",
    letterSpacing: "-1px",
    color: "#111827"
  },

  subtitle: {
    color: "#6b7280",
    maxWidth: "760px",
    lineHeight: "1.6"
  },

  heroInfo: {
    display: "flex",
    gap: "12px",
    flexWrap: "wrap"
  },

  heroCard: {
    minWidth: "150px",
    background: "#ffffff",
    border: "1px solid var(--ic-primary-border-soft)",
    borderRadius: "18px",
    padding: "16px"
  },

  heroCardGold: {
    minWidth: "150px",
    background: "#fffbeb",
    border: "1px solid #fde68a",
    color: "#92400e",
    borderRadius: "18px",
    padding: "16px"
  },

  tabs: {
    background: "white",
    border: "1px solid var(--ic-primary-border-soft)",
    borderRadius: "24px",
    padding: "12px",
    display: "flex",
    gap: "10px",
    flexWrap: "wrap",
    marginBottom: "20px",
    boxShadow: "0 14px 35px rgba(88,28,135,0.07)"
  },

  tab: {
    flex: 1,
    minWidth: "145px",
    background: "#fbfaff",
    color: "var(--ic-primary)",
    border: "1px solid var(--ic-primary-border)",
    borderRadius: "15px",
    padding: "13px",
    cursor: "pointer",
    fontWeight: "900"
  },

  activeTab: {
    background: "var(--ic-primary-light)",
    color: "white",
    border: "1px solid var(--ic-primary-light)"
  },

  success: {
    background: "var(--ic-primary-soft)",
    color: "var(--ic-primary)",
    padding: "14px",
    borderRadius: "16px",
    fontWeight: "900",
    marginBottom: "18px"
  },

  panel: {
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.10),transparent 34%), linear-gradient(180deg,#ffffff,#fbfaff)",
    border: "1px solid var(--ic-primary-soft-2)",
    borderRadius: "26px",
    padding: "28px",
    boxShadow: "0 18px 45px rgba(88,28,135,0.08)"
  },

  panelHeader: {
    display: "flex",
    justifyContent: "space-between",
    gap: "16px",
    alignItems: "flex-start",
    marginBottom: "22px",
    flexWrap: "wrap"
  },

  panelBadge: {
    background: "var(--ic-primary-soft)",
    color: "var(--ic-primary)",
    padding: "7px 11px",
    borderRadius: "999px",
    fontSize: "11px",
    fontWeight: "900"
  },

  panelBadgeGold: {
    background: "#fef3c7",
    color: "#92400e",
    padding: "7px 11px",
    borderRadius: "999px",
    fontSize: "11px",
    fontWeight: "900"
  },

  panelTitle: {
    margin: "12px 0 0",
    color: "#111827",
    fontSize: "26px"
  },

  formGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))",
    gap: "16px"
  },

  group: {
    display: "flex",
    flexDirection: "column",
    gap: "8px"
  },

  groupFull: {
    gridColumn: "1 / -1",
    display: "flex",
    flexDirection: "column",
    gap: "8px"
  },

  label: {
    color: "#374151",
    fontSize: "13px",
    fontWeight: "900"
  },

  input: {
    padding: "14px",
    border: "1px solid var(--ic-primary-border)",
    borderRadius: "14px",
    outline: "none",
    fontSize: "14px",
    background: "#ffffff"
  },

  colorSelectorBox: {
    marginTop: "12px",
    display: "grid",
    gap: "14px",
    transition: "opacity .2s ease"
  },

  colorSelectorHeader: {
    display: "flex",
    justifyContent: "space-between",
    gap: "16px",
    alignItems: "center",
    flexWrap: "wrap"
  },

  colorHelp: {
    margin: "6px 0 0",
    color: "#6b7280",
    fontSize: "12px",
    lineHeight: "1.45"
  },

  colorRow: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    background: "#fbfaff",
    border: "1px solid var(--ic-primary-border-soft)",
    borderRadius: "14px",
    padding: "10px"
  },

  colorInput: {
    width: "64px",
    height: "44px",
    border: "none",
    background: "none",
    cursor: "pointer"
  },

  colorPreview: {
    marginTop: "10px",
    border: "1px solid var(--ic-primary-light)",
    borderRadius: "16px",
    overflow: "hidden",
    background: "#ffffff"
  },

  colorPreviewHeader: {
    color: "white",
    padding: "12px",
    fontWeight: "900",
    fontSize: "13px"
  },

  colorPreviewBody: {
    padding: "12px",
    display: "grid",
    gap: "6px",
    color: "#374151",
    fontSize: "13px"
  },

  planInfo: {
    marginTop: "8px",
    background: "var(--ic-primary-soft-3)",
    border: "1px solid var(--ic-primary-border-soft)",
    color: "var(--ic-primary)",
    borderRadius: "12px",
    padding: "10px",
    fontSize: "12px",
    fontWeight: "700",
    lineHeight: "1.4"
  },

  primaryButton: {
    background: "var(--ic-primary-light)",
    color: "white",
    border: "none",
    padding: "13px 18px",
    borderRadius: "14px",
    cursor: "pointer",
    fontWeight: "900"
  },

  warningBox: {
    background: "#fffbeb",
    border: "1px solid #fde68a",
    color: "#92400e",
    padding: "15px",
    borderRadius: "16px",
    marginBottom: "18px",
    fontWeight: "700"
  },

  safeBox: {
    background: "var(--ic-primary-soft)",
    border: "1px solid var(--ic-primary-border-soft)",
    color: "var(--ic-primary)",
    padding: "15px",
    borderRadius: "16px",
    marginBottom: "18px",
    fontWeight: "700"
  },

  infoGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))",
    gap: "14px",
    marginBottom: "18px"
  },

  infoCard: {
    background: "#fbfaff",
    border: "1px solid var(--ic-primary-border-soft)",
    borderRadius: "18px",
    padding: "18px",
    display: "grid",
    gap: "8px"
  },

  userGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))",
    gap: "16px",
    marginBottom: "24px"
  },

  userCard: {
    background: "linear-gradient(180deg,#ffffff,#fbfaff)",
    border: "1px solid var(--ic-primary-soft-2)",
    borderRadius: "22px",
    padding: "20px",
    boxShadow: "0 12px 28px rgba(88,28,135,0.07)"
  },

  userTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center"
  },

  userAvatar: {
    width: "56px",
    height: "56px",
    borderRadius: "18px",
    background: "var(--ic-primary-light)",
    color: "white",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "26px"
  },

  statusBadge: {
    padding: "7px 11px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "900"
  },

  userName: {
    margin: "16px 0 8px",
    color: "#111827"
  },

  userText: {
    margin: "6px 0",
    color: "#6b7280"
  },

  userActions: {
    display: "flex",
    gap: "8px",
    marginTop: "16px",
    flexWrap: "wrap"
  },

  editButton: {
    background: "var(--ic-primary-soft-2)",
    color: "var(--ic-primary-strong)",
    border: "none",
    padding: "10px 12px",
    borderRadius: "12px",
    cursor: "pointer",
    fontWeight: "900"
  },

  neutralButton: {
    background: "#fef3c7",
    color: "#92400e",
    border: "none",
    padding: "10px 12px",
    borderRadius: "12px",
    cursor: "pointer",
    fontWeight: "900"
  },

  deleteButton: {
    background: "#fee2e2",
    color: "#dc2626",
    border: "none",
    padding: "10px 12px",
    borderRadius: "12px",
    cursor: "pointer",
    fontWeight: "900"
  },

  subPanel: {
    background: "#fbfaff",
    border: "1px solid var(--ic-primary-border-soft)",
    borderRadius: "22px",
    padding: "22px"
  },

  subTitle: {
    marginTop: 0,
    color: "#111827"
  },

  backupGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))",
    gap: "18px"
  },

  backupCard: {
    background: "var(--ic-primary-soft-3)",
    border: "1px solid var(--ic-primary-border-soft)",
    color: "var(--ic-primary)",
    borderRadius: "22px",
    padding: "22px"
  },

  backupCardGold: {
    background: "#fffbeb",
    border: "1px solid #fde68a",
    color: "#92400e",
    borderRadius: "22px",
    padding: "22px"
  },

  restoreButton: {
    display: "inline-block",
    background: "#f59e0b",
    color: "white",
    border: "none",
    padding: "13px 18px",
    borderRadius: "14px",
    cursor: "pointer",
    fontWeight: "900",
    marginTop: "18px"
  },

  preferenceGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))",
    gap: "14px",
    marginTop: "18px"
  },

  toggleCard: {
    background: "#fbfaff",
    border: "1px solid var(--ic-primary-border-soft)",
    borderRadius: "20px",
    padding: "18px",
    display: "flex",
    justifyContent: "space-between",
    gap: "12px",
    alignItems: "center",
    cursor: "pointer"
  }
};

export default Configuracoes;
