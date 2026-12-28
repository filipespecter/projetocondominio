import { useSearchParams } from "react-router-dom";
import UnitDirectory, {unitLabel} from "../../components/UnitDirectory.jsx";
import ResidentAccess from "../../components/ResidentAccess.jsx";
import ApartmentContacts from "../../components/ApartmentContacts.jsx";
import { confirmDialog, notify } from "../../components/GlobalDialogs.jsx";
import { useEffect, useState } from "react";
import { situacaoIdade, dataISO, dataBR, hojeISO, LIMITE_MORADORES_POR_APARTAMENTO } from "../../utils/idade.js";
import apartmentApi from "../../Services/apartmentApi";
import residentApi from "../../Services/residentApi";
import reservationApi from "../../Services/reservationApi";
import { mascaraTelefone, mascaraDocumento } from "../../utils/mascaras.js";
import { erroSenha } from "../../utils/senhaPolicy.js";
import SenhaInput from "../../components/SenhaInput.jsx";
import UsuarioPadrao, { confirmarUsuarioPadrao } from "../../components/UsuarioPadrao.jsx";
import usernameApi from "../../Services/usernameApi.js";
import configurationApi from "../../Services/configurationApi.js";
import { rotuloUnidade } from "../../utils/unidade.js";

function limparTelefone(valor) {
  return String(valor ?? "")
    .replace(/\D/g, "")
    .slice(0, 15);
}

const PERMISSOES_MORADOR = [
  ["podeReservar", "Reservar áreas comuns"],
  ["podeAbrirSugestao", "Enviar sugestões e reclamações"],
  ["podeVisualizarEncomendas", "Ver encomendas e gerar QR de retirada"],
  ["podeConvidarVisitantes", "Convidar visitantes"],
  ["podeSolicitarPrestadores", "Solicitar prestadores de serviço"],
];

function Moradores() {
  const estadoInicialMorador = {
    id: null, nome: "", apto: "", apartamento: "", telefone: "", documento: "", email: "", dataNascimento: "",
    usuario: "", senha: "", status: "Ativo", tipoMorador: "Proprietário",
    whatsappOptIn: false, moradorPrincipal: false, moradorSecundario:false, perfilMorador: "principal", apartamentoId: null,
    permissoesMorador: { podeReservar: true, podeAbrirSugestao: true, podeVisualizarEncomendas: true, podeConvidarVisitantes: true, podeSolicitarPrestadores: true }
  };

  const [params,setParams]=useSearchParams();
  const unitFromLink=params.get("apartamento");
  const [activeUnit,setActiveUnit]=useState(unitFromLink);
  const [unitTab,setUnitTab]=useState("residents");
  const [moradores, setMoradores] = useState([]);
  const [apartamentos, setApartamentos] = useState([]);
  const [mostrarModal, setMostrarModal] = useState(false);
  const [busca, setBusca] = useState("");
  const [filtroStatus, setFiltroStatus] = useState("Todos");
  const [novoMorador, setNovoMorador] = useState(estadoInicialMorador);
  const [editId, setEditId] = useState(null);
  const [saving,setSaving] = useState(false);
  const [createAccess,setCreateAccess] = useState(true);
  const [accessReceipt,setAccessReceipt] = useState(null);
  // 28/12/2026: vincular moradores desta unidade a outras unidades (mesmo login).
  const [vinculo,setVinculo] = useState(null); // { origem, moradores:Set, unidades:Set, busca }
  const [vinculando,setVinculando] = useState(false);

  const typeFront = { OWNER:"Proprietário", TENANT:"Inquilino", DEPENDENT:"Dependente", OTHER:"Outro" };
  const typeBack = { "Proprietário":"OWNER", "Inquilino":"TENANT", "Dependente":"DEPENDENT", "Cônjuge":"DEPENDENT", "Outro":"OTHER" };
  const statusFront = { ACTIVE:"Ativo", INACTIVE:"Inativo", BLOCKED:"Bloqueado", PENDING:"Pendente" };
  const statusBack = { "Ativo":"ACTIVE", "Inativo":"INACTIVE", "Bloqueado":"BLOCKED", "Pendente":"PENDING" };

  function mapApartment(ap) {
    return { ...ap, bloco: ap.block ?? "", numero: ap.number ?? "", andar: String(ap.floor ?? "") };
  }

  // Morador cadastrado sem acesso: o backend ainda exige um nome de usuário único,
  // então geramos um interno (nome + unidade + sufixo). O login continua bloqueado
  // até o síndico liberar em "Acesso do morador".
  // Sem usuário digitado (ex.: cadastro sem acesso): gera pelo padrão do sistema.
  async function usuarioDoPadrao() {
    try { return (await usernameApi.sugerir(novoMorador.nome || "morador")).usuario || ""; } catch { return ""; }
  }


  function hojeLocalISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function mapResident(r) {
    const user = r.user ?? r;
    const number = r.apartment?.number ?? r.apartmentNumber ?? "";
    return {
      ...r,
      whatsappOptIn: r.whatsappOptIn === true,
      nome: user.name ?? r.name ?? "",
      usuario: user.username ?? r.username ?? "",
      email: user.email ?? r.email ?? "",
      telefone: user.phone ?? r.phone ?? "",
      documento: user.document ?? r.document ?? "",
      dataNascimento: dataISO(r.birthDate),
      apto: number,
      apartamento: number,
      apartamentoId: r.apartmentId ?? r.apartment?.id ?? null,
      tipoMorador: typeFront[r.residentType] ?? r.residentType ?? "Proprietário",
      moradorPrincipal: Boolean(r.isPrimary),
      moradorSecundario:r.isSecondary===true,
      perfilMorador: r.isPrimary ? "principal" : "dependente",
      permissoesMorador: {
        podeReservar: r.canReserve !== false,
        podeAbrirSugestao: r.canOpenOccurrence !== false,
        podeVisualizarEncomendas: r.canViewPackages !== false,
        podeConvidarVisitantes: r.canInviteVisitors !== false,
        podeSolicitarPrestadores: r.canRequestServices !== false
      },
      status: statusFront[user.status ?? r.status] ?? user.status ?? r.status ?? "Ativo"
    };
  }

  async function carregar() {
    try {
      const [residents, aps] = await Promise.all([residentApi.list(), apartmentApi.list()]);
      setMoradores((residents ?? []).map(mapResident));
      setApartamentos((aps ?? []).map(mapApartment));
    } catch (error) {
      notify(error?.message ?? "Não foi possível carregar moradores.", "error");
    }
  }

  useEffect(() => { carregar(); }, []);
  // Campos obrigatórios: nome, telefone e e-mail sempre (dependente dispensado de telefone/e-mail);
  // documento e data de nascimento conforme Configurações › Preferências.
  const [camposExtras, setCamposExtras] = useState({ documento: false, dataNascimento: false });
  useEffect(() => { configurationApi.residentRules().then((r) => r?.camposObrigatoriosMorador && setCamposExtras(r.camposObrigatoriosMorador)).catch(() => {}); }, []);
  const ehDependente = typeBack[novoMorador.tipoMorador] === "DEPENDENT";
  const obrigatorio = (campo) => !ehDependente && (campo === "telefone" || campo === "email" || (campo === "documento" && camposExtras.documento) || (campo === "dataNascimento" && camposExtras.dataNascimento));
  const rotuloCampo = (texto, campo) => (obrigatorio(campo) ? `${texto} *` : `${texto} (opcional)`);

  const moradoresFiltrados = moradores.filter((morador) => {
    const texto = busca.toLowerCase();
    const correspondeBusca =
      morador.nome?.toLowerCase().includes(texto) ||
      morador.apto?.toLowerCase().includes(texto) ||
      morador.telefone?.toLowerCase().includes(texto) ||
      morador.documento?.toLowerCase().includes(texto) ||
      morador.email?.toLowerCase().includes(texto) ||
      morador.usuario?.toLowerCase().includes(texto) ||
      morador.tipoMorador?.toLowerCase().includes(texto) ||
      morador.status?.toLowerCase().includes(texto);
    return correspondeBusca && (filtroStatus === "Todos" || morador.status === filtroStatus);
  });

  const selectedUnit=apartamentos.find(ap=>ap.id===activeUnit);
  const residentCounts=new Map();
  for(const person of moradoresFiltrados) residentCounts.set(person.apartamentoId,(residentCounts.get(person.apartamentoId)||0)+1);
  const directoryUnits=apartamentos.filter(ap=>residentCounts.has(ap.id)||((filtroStatus==="Todos")&&(!busca.trim()||unitLabel(ap).toLowerCase().includes(busca.trim().toLowerCase())))).map(ap=>({...ap,count:residentCounts.get(ap.id)||0}));
  if(residentCounts.has(null))directoryUnits.push({id:"unlinked",count:residentCounts.get(null)});
  const shownResidents=moradoresFiltrados.filter(m=>activeUnit==="unlinked"?!m.apartamentoId:m.apartamentoId===activeUnit);
  const newResidentForUnit=()=>({...estadoInicialMorador,...(selectedUnit?{apartamentoId:selectedUnit.id,apto:selectedUnit.numero,apartamento:selectedUnit.numero}: {})});
  const totalAtivos = moradores.filter((m) => m.status === "Ativo").length;
  const totalInativos = moradores.filter((m) => m.status === "Inativo").length;
  const totalBloqueados = moradores.filter((m) => m.status === "Bloqueado").length;
  const totalPrincipais = moradores.filter((m) => m.moradorPrincipal).length;
  const totalDependentes = moradores.filter((m) => !m.moradorPrincipal).length;
  const apartamentosVinculados = new Set(moradores.map((m) => m.apartamentoId).filter(Boolean)).size;

  const apartamentosDisponiveisParaSelect = apartamentos.map((ap) => ({
    id: ap.id, label: `Bloco ${ap.bloco} - Apto ${ap.numero}`, value: ap.id,
    bloco: ap.bloco, numero: ap.numero
  }));

  // Quantos moradores ativos o apartamento já tem (sem contar o que está em edição).
  function moradoresNoApartamento(apartamentoId) {
    if (!apartamentoId) return 0;
    return moradores.filter((m) => String(m.apartamentoId) === String(apartamentoId) && m.id !== editId).length;
  }

  function apartamentoLotado(apartamentoId) {
    const original = editId ? moradores.find((m) => m.id === editId) : null;
    if (original && String(original.apartamentoId) === String(apartamentoId)) return false;
    return moradoresNoApartamento(apartamentoId) >= LIMITE_MORADORES_POR_APARTAMENTO;
  }

  function selecionarApartamento(valor) {
    const ap = apartamentos.find((a) => String(a.id) === String(valor));
    setNovoMorador((prev) => ({ ...prev, apto: ap?.numero ?? valor, apartamento: ap?.numero ?? valor, apartamentoId: ap?.id ?? null }));
    if (ap?.id && apartamentoLotado(ap.id)) {
      notify(`Este apartamento já tem ${LIMITE_MORADORES_POR_APARTAMENTO} moradores, o limite por unidade. Exclua ou transfira um morador antes de cadastrar outro.`, "error");
    }
  }

  function validarMorador() {
    const precisaUsuario = Boolean(editId) || createAccess;
    if (!novoMorador.nome.trim() || !novoMorador.apartamentoId || (precisaUsuario && !novoMorador.usuario.trim())) {
      notify(precisaUsuario ? "Preencha nome, usuário e apartamento." : "Preencha nome e apartamento.", "error");
      return false;
    }
    if (!editId) {
      const faltando = [
        ["telefone", "telefone", novoMorador.telefone],
        ["email", "e-mail", novoMorador.email],
        ["documento", "documento", novoMorador.documento],
        ["dataNascimento", "data de nascimento", novoMorador.dataNascimento],
      ].filter(([campo, , valor]) => obrigatorio(campo) && !String(valor ?? "").trim()).map(([, rotulo]) => rotulo);
      if (faltando.length) {
        notify(`Preencha os campos obrigatórios: ${faltando.join(", ")}.`, "error");
        return false;
      }
    }
    if (novoMorador.dataNascimento && novoMorador.dataNascimento > hojeISO()) {
      notify("A data de nascimento não pode ser no futuro.", "error");
      return false;
    }
    if (apartamentoLotado(novoMorador.apartamentoId)) {
      notify(`Este apartamento já tem ${LIMITE_MORADORES_POR_APARTAMENTO} moradores, o limite por unidade.`, "error");
      return false;
    }
    if (!editId && createAccess && erroSenha(novoMorador.senha, "senha inicial")) {
      notify(erroSenha(novoMorador.senha, "senha inicial"), "error");
      return false;
    }
    return true;
  }

  async function salvarMorador() {
    if (saving || !validarMorador()) return;
    if (!editId && novoMorador.usuario.trim() && !await confirmarUsuarioPadrao(novoMorador.usuario, novoMorador.nome)) return;
    setSaving(true);
    const payload = {
      apartmentId: novoMorador.apartamentoId,
      name: novoMorador.nome.trim(),
      username: novoMorador.usuario.trim() || await usuarioDoPadrao(),
      email: novoMorador.email?.trim() || null,
      whatsappOptIn: novoMorador.whatsappOptIn === true,
      phone: novoMorador.telefone?.trim() || null,
      document: novoMorador.documento?.trim() || null,
      birthDate: novoMorador.dataNascimento || null,
      residentType: typeBack[novoMorador.tipoMorador] ?? "OWNER",
      isPrimary: Boolean(novoMorador.moradorPrincipal),
      isSecondary:Boolean(novoMorador.moradorSecundario),
      canReserve: novoMorador.permissoesMorador?.podeReservar !== false,
      canOpenOccurrence: novoMorador.permissoesMorador?.podeAbrirSugestao !== false,
      canViewPackages: novoMorador.permissoesMorador?.podeVisualizarEncomendas !== false,
      canInviteVisitors: novoMorador.permissoesMorador?.podeConvidarVisitantes !== false,
      canRequestServices: novoMorador.permissoesMorador?.podeSolicitarPrestadores !== false,
      status: statusBack[novoMorador.status] ?? "ACTIVE"
    };
    try {
      if (editId) await residentApi.update(editId, payload);
      else await residentApi.create({ ...payload, password: createAccess ? novoMorador.senha : undefined, createAccess, mustChangePassword: true });
      if (!editId && createAccess) setAccessReceipt({username:payload.username,password:novoMorador.senha});
      await carregar();
      fecharModal(true);
    } catch (error) {
      notify(error?.message ?? "Erro ao salvar morador.", "error");
    } finally { setSaving(false); }
  }

  // Reservas pendentes/aprovadas de hoje em diante feitas no nome do morador.
  async function reservasAtivasDoMorador(morador) {
    const userId = morador?.userId ?? morador?.user?.id;
    if (!userId) return [];
    try {
      const resposta = await reservationApi.list();
      const lista = Array.isArray(resposta) ? resposta : resposta?.items ?? [];
      const hoje = hojeLocalISO();
      return lista.filter((r) =>
        r.requestedByUserId === userId &&
        ["PENDING", "APPROVED"].includes(r.status) &&
        String(r.reservationDate ?? r.date ?? "").slice(0, 10) >= hoje
      );
    } catch {
      return [];
    }
  }

  // Outras unidades do mesmo login (mesmo usuário em mais de um apartamento).
  function outrasUnidades(morador) {
    const userId = morador?.userId ?? morador?.user?.id;
    if (!userId) return [];
    return moradores.filter((m) => m.id !== morador.id && (m.userId ?? m.user?.id) === userId);
  }

  function rotuloApto(m) {
    return rotuloUnidade(m.apartment) || (m.apto ? `Apto ${m.apto}` : "-");
  }

  function abrirVinculo(morador) {
    setVinculo({ origem: morador, moradores: new Set([morador.id]), unidades: new Set(), busca: "" });
  }

  async function confirmarVinculo() {
    if (!vinculo || vinculando) return;
    if (!vinculo.moradores.size || !vinculo.unidades.size) { notify("Marque ao menos um morador e uma unidade.", "error"); return; }
    setVinculando(true);
    try {
      const r = await residentApi.linkUnits({ residentIds: [...vinculo.moradores], apartmentIds: [...vinculo.unidades] });
      const criados = r?.criados?.length ?? 0;
      const ignorados = r?.ignorados?.length ?? 0;
      notify(`${criados} vínculo(s) criado(s)${ignorados ? `, ${ignorados} já existia(m)` : ""}. Cada morador entra com o mesmo login e escolhe a unidade.`, "success");
      setVinculo(null);
      await carregar();
    } catch (error) {
      notify(error?.message ?? "Não foi possível vincular.", "error");
    } finally { setVinculando(false); }
  }

  async function excluirMorador(id) {
    const morador = moradores.find((m) => m.id === id);
    const outras = outrasUnidades(morador);
    if (outras.length) {
      if (!await confirmDialog(`Remover o vínculo de ${morador.nome} com ${rotuloApto(morador)}?\n\nEle continua em ${outras.map(rotuloApto).join(", ")}, com o mesmo login e senha.`, { title: "Remover vínculo da unidade", danger: true, confirmText: "Remover vínculo" })) return;
      try {
        const resposta = await residentApi.remove(id);
        notify(resposta?.message ?? "Vínculo removido.", "success");
        await carregar();
      } catch (error) { notify(error?.message ?? "Não foi possível remover o vínculo.", "error"); }
      return;
    }
    if (!await confirmDialog("Deseja realmente excluir este morador?\n\nSe ele não tiver histórico (encomendas, visitas, reservas...), o cadastro e o usuário são apagados definitivamente. Se tiver, o histórico é mantido. Nos dois casos o nome de usuário e o e-mail ficam livres para um novo cadastro.", { title: "Excluir morador", danger: true, confirmText: "Excluir" })) return;
    const reservas = await reservasAtivasDoMorador(morador);
    let cancelarReservas = false;
    if (reservas.length) {
      const lista = reservas.slice(0, 5).map((r) => {
        const [a, m, d] = String(r.reservationDate ?? r.date ?? "").slice(0, 10).split("-");
        return `• ${r.commonArea?.name ?? "Área comum"} em ${d}/${m}/${a}${r.startTime ? ` às ${r.startTime}` : ""}`;
      }).join("\n");
      const extra = reservas.length > 5 ? `\n• e mais ${reservas.length - 5}` : "";
      cancelarReservas = await confirmDialog(
        `${morador?.nome ?? "Este morador"} possui ${reservas.length} reserva(s) ativa(s):\n${lista}${extra}\n\nDeseja cancelar essas reservas também? Se escolher manter, elas continuam na agenda das áreas comuns.`,
        { title: "Reservas do morador", confirmText: "Cancelar reservas", cancelText: "Manter reservas" }
      );
    }
    // As reservas são canceladas ANTES de excluir: depois da exclusão o usuário fica
    // inativo e o backend recusa o aviso de cancelamento ao morador.
    const falhas = [];
    if (cancelarReservas) {
      for (const r of reservas) {
        try { await reservationApi.cancel(r.id); } catch { falhas.push(r); }
      }
    }
    let resultado;
    try {
      resultado = await residentApi.remove(id);
    } catch (error) {
      notify(error?.message ?? "Não foi possível excluir o morador.", "error");
      await carregar();
      return;
    }
    if (cancelarReservas) {
      notify(falhas.length
        ? `Morador excluído. ${reservas.length - falhas.length} reserva(s) cancelada(s); ${falhas.length} não puderam ser canceladas — verifique em Reservas.`
        : `Morador excluído e ${reservas.length} reserva(s) cancelada(s).`, falhas.length ? "error" : "success");
    } else if (reservas.length) {
      notify(`Morador excluído. ${reservas.length} reserva(s) mantida(s) na agenda.`, "info");
    } else {
      notify(resultado?.message ?? "Morador excluído.", "success");
    }
    await carregar();
  }

  function editarMorador(morador) {
    setEditId(morador.id);
    setNovoMorador({ ...estadoInicialMorador, ...morador, senha: "" });
    setMostrarModal(true);
  }

  async function fecharModal(force=false) {
    if (force !== true && mostrarModal && !await confirmDialog("Alterações ainda não salvas serão descartadas.", { title: "Fechar a ficha?" })) return;
    setMostrarModal(false);
    setEditId(null);
    setNovoMorador(estadoInicialMorador);
  }

  function corStatus(status) {
    if (status === "Ativo") {
      return {
        background: "var(--ic-primary-soft)",
        color: "var(--ic-primary)",
        border: "var(--ic-primary-border-soft)"
      };
    }

    if (status === "Bloqueado") {
      return {
        background: "#fef3c7",
        color: "#92400e",
        border: "#fde68a"
      };
    }

    return {
      background: "#fee2e2",
      color: "#b91c1c",
      border: "#fecaca"
    };
  }

  return (
    <div style={styles.container}>
      {accessReceipt && <section className="ic-feature-panel" role="status"><h2>Acesso do morador criado</h2><p>Usuário: {accessReceipt.username}</p><p>Senha temporária: {accessReceipt.password}</p><p>Portal: {location.origin}/login/morador. Troca obrigatória no primeiro acesso.</p><button onClick={()=>navigator.clipboard.writeText(`Usuário: ${accessReceipt.username}\nSenha temporária: ${accessReceipt.password}\nPortal: ${location.origin}/login/morador`).catch(()=>notify("Selecione e copie os dados manualmente.", "info"))}>Copiar dados</button><button onClick={()=>setAccessReceipt(null)}>Fechar e ocultar senha</button></section>}
      
      <section style={styles.hero}>
        <div style={styles.heroLeft}>
          <span style={styles.heroBadge}>
            Diretório residencial
          </span>

          <h1 style={styles.title}>
            Moradores
          </h1>

          <p style={styles.subtitle}>
            Central de cadastro, acesso e vínculo residencial dos moradores.
          </p>
        </div>

        <div style={styles.heroRight}>
          <div style={styles.heroCounter}>
            <strong style={styles.heroCounterNumber}>{moradores.length}</strong>
            <span style={styles.heroCounterLabel}>{moradores.length === 1 ? "morador" : "moradores"}</span>
          </div>

          <button
            style={styles.heroButton}
            onClick={() => {
              setEditId(null);
              setNovoMorador(newResidentForUnit());
              setMostrarModal(true);
            }}
          >
            + Novo morador
          </button>
        </div>
      </section>

      <section style={styles.toolbar}>
        <div style={styles.searchWrap}>
          <span style={styles.searchIcon}>⌕</span>

          <input
            placeholder="Buscar por nome, apartamento, telefone, e-mail, usuário ou tipo..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            style={styles.search}
          />
        </div>

        <select
          value={filtroStatus}
          onChange={(e) => setFiltroStatus(e.target.value)}
          style={styles.filter}
        >
          <option>Todos</option>
          <option>Ativo</option>
          <option>Inativo</option>
          <option>Bloqueado</option>
        </select>

        <div style={styles.inlineNumbers}>
          <span style={styles.inlineChip}>
            <b>{totalAtivos}</b> ativos
          </span>

          <span style={styles.inlineChip}>
            <b>{totalInativos}</b> inativos
          </span>

          <span style={styles.inlineChip}>
            <b>{totalBloqueados}</b> bloqueados
          </span>

          <span style={styles.inlineChip}>
            <b>{apartamentosVinculados}</b> aptos
          </span>

          <span style={styles.inlineChip}>
            <b>{totalPrincipais}</b> principais
          </span>

          <span style={styles.inlineChip}>
            <b>{totalDependentes}</b> dependentes
          </span>
        </div>
      </section>

      <section style={styles.registry}>
        <div style={styles.registryHeader}>
          <div>
            <span style={styles.registryLabel}>
              Cadastro geral
            </span>

            <h2 style={styles.registryTitle}>
              {activeUnit ? `Moradores · ${unitLabel(selectedUnit || {})}` : "Unidades do condomínio"}
            </h2>
          </div>

          <span style={styles.resultBadge}>
            {activeUnit ? shownResidents.length : directoryUnits.length} resultado(s)
          </span>
        </div>

        {activeUnit&&<div className="ic-unit-detail"><button type="button" className="ic-unit-back" onClick={()=>{setActiveUnit(null);if(unitFromLink)setParams({}, {replace:true});}}>← Voltar às unidades</button>{selectedUnit&&<><button type="button" className="ic-unit-back" aria-pressed={unitTab==="residents"} onClick={()=>setUnitTab("residents")}>Moradores</button><button type="button" className="ic-unit-back" aria-pressed={unitTab==="contacts"} onClick={()=>setUnitTab("contacts")}>Contatos autorizados</button></>}</div>}
        {!activeUnit ? <UnitDirectory units={directoryUnits} onOpen={u=>{setActiveUnit(u.id);setUnitTab("residents");}} noun="morador(es)" action="Ver moradores"/> : unitTab==="contacts"&&selectedUnit ? <ApartmentContacts key={selectedUnit.id} apartments={[selectedUnit]} residents={moradores} fixedApartmentId={selectedUnit.id} /> : shownResidents.length === 0 ? (
          <div style={styles.empty}>
            <div style={styles.emptyIcon}>
              👥
            </div>

            <h3 style={styles.emptyTitle}>
              Nenhum morador encontrado
            </h3>

            <p style={styles.emptyText}>
              Cadastre moradores para liberar acesso ao portal e integrar com reservas, encomendas e portaria.
            </p>

            <button
              style={styles.emptyButton}
              onClick={() => {
                setEditId(null);
                setNovoMorador(newResidentForUnit());
                setMostrarModal(true);
              }}
            >
              Cadastrar morador
            </button>
          </div>
        ) : (
          <div style={styles.roster}>
            {shownResidents.map((morador) => {
              const status = corStatus(morador.status);

              return (
                <article
                  key={morador.id}
                  style={{
                    ...styles.residentCard,
                    borderColor: status.border
                  }}
                >
                  <div style={styles.cardAccent}></div>

                  <div style={styles.residentMain}>
                    <div style={styles.avatarBox}>
                      {morador.nome
                        ? morador.nome.charAt(0).toUpperCase()
                        : "M"}
                    </div>

                    <div style={styles.residentIdentity}>
                      <div style={styles.nameLine}>
                        <h3 style={styles.residentName}>
                          {morador.nome}
                        </h3>

                        <span
                          style={{
                            ...styles.status,
                            background: status.background,
                            color: status.color
                          }}
                        >
                          {morador.status}
                        </span>
                      </div>

                      <p style={styles.residentEmail} title={morador.email || undefined}>
                        {morador.email || "Sem e-mail cadastrado"}
                      </p>
                    </div>
                  </div>

                  <div style={styles.residentData}>
                    <div style={styles.dataPill}>
                      <span>Apto: </span>
                      <strong>
                        {morador.apto || morador.apartamento || "-"}
                      </strong>
                    </div>

                    <div style={styles.dataPill}>
                      <span>Tipo: </span>
                      <strong>
                        {morador.tipoMorador || "Proprietário"}
                      </strong>
                    </div>

                    <div style={styles.dataPill}>
                      <span>Idade: </span>
                      {(() => {
                        const situacao = situacaoIdade(morador.dataNascimento);
                        if (!situacao) return <strong style={styles.semData}>Data de nascimento não informada</strong>;
                        return (
                          <>
                            <strong title={`Nascimento: ${dataBR(morador.dataNascimento)}`}>{situacao.texto}</strong>
                            <span style={situacao.menor ? styles.seloMenor : styles.seloMaior}>{situacao.rotulo}</span>
                          </>
                        );
                      })()}
                    </div>

                    <div style={styles.dataPill}>
                      <span>Telefone: </span>
                      <strong>{mascaraTelefone(morador.telefone) || "-"}</strong>
                    </div>

                    <div style={styles.dataPill}>
                      <span>Login: </span>
                      <strong>{morador.usuario || "-"}</strong>
                    </div>

                    {outrasUnidades(morador).length > 0 && (
                      <div style={{ ...styles.dataPill, background: "#efe3fd", color: "#4c1d95" }}>
                        <span>Também em: </span>
                        <strong>{outrasUnidades(morador).map(rotuloApto).join(", ")}</strong>
                      </div>
                    )}
                  </div>

                  <div style={styles.residentActions}>
                    <button
                      style={styles.editButton}
                      onClick={() => editarMorador(morador)}
                    >
                      Editar
                    </button>

                    <button
                      style={styles.editButton}
                      onClick={() => abrirVinculo(morador)}
                      title="Dar acesso a outras unidades com o mesmo login"
                    >
                      Vincular a outras unidades
                    </button>

                    <button
                      style={styles.deleteButton}
                      onClick={() => excluirMorador(morador.id)}
                    >
                      {outrasUnidades(morador).length ? "Remover desta unidade" : "Excluir"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {vinculo && (
        <div style={styles.modalBackground}>
          <div style={styles.modal} className="ic-apartment-modal" role="dialog" aria-modal="true" aria-labelledby="ic-vinculo-titulo">
            <div style={styles.modalTop}>
              <div>
                <span style={styles.modalBadge}>Várias unidades</span>
                <h2 id="ic-vinculo-titulo" style={styles.modalTitle}>Vincular a outras unidades</h2>
                <p style={{ margin: "6px 0 0", fontSize: "0.9rem", opacity: 0.9 }}>Cada morador marcado continua com o mesmo login e, ao entrar, escolhe a unidade. Encomendas, reservas, visitantes e cobranças ficam separados por unidade.</p>
              </div>
            </div>
            <div style={{ display: "grid", gap: "16px", padding: "18px 0" }}>
              <fieldset style={{ border: "1px solid #e5dcf5", borderRadius: "14px", padding: "12px 14px", margin: 0 }}>
                <legend style={{ fontWeight: 800, color: "#4c1d95", padding: "0 6px" }}>1. Moradores de {rotuloApto(vinculo.origem)} (um por um)</legend>
                {moradores.filter((m) => m.apartamentoId === vinculo.origem.apartamentoId).map((m) => (
                  <label key={m.id} style={{ display: "flex", alignItems: "center", gap: "10px", padding: "8px 2px", minHeight: "40px", cursor: "pointer" }}>
                    <input type="checkbox" style={{ width: 20, height: 20 }} checked={vinculo.moradores.has(m.id)}
                      onChange={(e) => { const s = new Set(vinculo.moradores); if (e.target.checked) s.add(m.id); else s.delete(m.id); setVinculo({ ...vinculo, moradores: s }); }} />
                    <span><strong>{m.nome}</strong> · {m.tipoMorador}{m.usuario ? ` · login ${m.usuario}` : ""}</span>
                  </label>
                ))}
              </fieldset>
              <fieldset style={{ border: "1px solid #e5dcf5", borderRadius: "14px", padding: "12px 14px", margin: 0 }}>
                <legend style={{ fontWeight: 800, color: "#4c1d95", padding: "0 6px" }}>2. Unidades que eles também vão acessar</legend>
                <input placeholder="Pesquisar unidade (ex.: 1204)" value={vinculo.busca} onChange={(e) => setVinculo({ ...vinculo, busca: e.target.value })}
                  style={{ width: "100%", boxSizing: "border-box", minHeight: "44px", padding: "10px 12px", border: "1px solid #d8cdea", borderRadius: "12px", marginBottom: "8px" }} />
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))", gap: "6px", maxHeight: "240px", overflow: "auto" }}>
                  {apartamentos
                    .filter((a) => a.id !== vinculo.origem.apartamentoId && a.status !== "INACTIVE")
                    .filter((a) => !vinculo.busca.trim() || rotuloUnidade(a).toLowerCase().includes(vinculo.busca.trim().toLowerCase()))
                    .map((a) => (
                      <label key={a.id} style={{ display: "flex", alignItems: "center", gap: "8px", padding: "8px", border: "1px solid #ece4f8", borderRadius: "10px", cursor: "pointer", minHeight: "40px", background: vinculo.unidades.has(a.id) ? "#f3eafe" : "#fff" }}>
                        <input type="checkbox" style={{ width: 18, height: 18 }} checked={vinculo.unidades.has(a.id)}
                          onChange={(e) => { const s = new Set(vinculo.unidades); if (e.target.checked) s.add(a.id); else s.delete(a.id); setVinculo({ ...vinculo, unidades: s }); }} />
                        <span>{rotuloUnidade(a)}{outrasUnidades(vinculo.origem).some((m) => m.apartamentoId === a.id) ? " · já vinculada" : ""}</span>
                      </label>
                    ))}
                </div>
              </fieldset>
              <p style={{ margin: 0, fontSize: "0.85rem", color: "#4b5563" }}>Nas outras unidades eles entram com o mesmo tipo e as mesmas permissões, sem ser morador principal. Você pode ajustar depois em cada unidade.</p>
            </div>
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", justifyContent: "flex-end" }}>
              <button type="button" style={styles.cancelButton} onClick={() => setVinculo(null)} disabled={vinculando}>Cancelar</button>
              <button type="button" style={styles.saveButton} onClick={confirmarVinculo} disabled={vinculando || !vinculo.moradores.size || !vinculo.unidades.size}>
                {vinculando ? "Vinculando..." : `Vincular ${vinculo.moradores.size} morador(es) a ${vinculo.unidades.size} unidade(s)`}
              </button>
            </div>
          </div>
        </div>
      )}

      {mostrarModal && (
        <div style={styles.modalBackground}>
          <div style={styles.modal} className="ic-apartment-modal">
            <div style={styles.modalTop}>
              <div>
                <span style={styles.modalBadge}>
                  {editId !== null ? "Editar cadastro" : "Novo cadastro"}
                </span>

                <h2 style={styles.modalTitle}>
                  {editId !== null
                    ? "Editar morador"
                    : "Cadastrar morador"}
                </h2>
              </div>

              <button
                style={styles.closeButton}
                onClick={fecharModal}
              >
                ✕
              </button>
            </div>

            <div style={styles.formPanel} className="ic-apartment-form">
              <div style={styles.formRow}>
                <label style={styles.label}>
                  Nome completo *
                </label>

                <input
                  minLength="3"
                  placeholder="Ex: João Silva"
                  value={novoMorador.nome}
                  onChange={(e) =>
                    setNovoMorador({
                      ...novoMorador,
                      nome: e.target.value
                    })
                  }
                  style={styles.input}
                />
              </div>

              <div style={styles.formRow}>
                <label style={styles.label}>
                  Apartamento
                </label>

                {apartamentosDisponiveisParaSelect.length > 0 ? (
                  <select
                    value={novoMorador.apartamentoId??""}
                    onChange={(e) =>
                      selecionarApartamento(e.target.value)
                    }
                    style={styles.input}
                  >
                    <option value="">
                      Selecione um apartamento
                    </option>

                    {apartamentosDisponiveisParaSelect.map((ap) => (
                      <option
                        key={ap.id}
                        value={ap.value}
                      >
                        {ap.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    inputMode="numeric"
                    placeholder="Ex: 101"
                    value={novoMorador.apartamentoId??""}
                    onChange={(e) =>
                      setNovoMorador({
                        ...novoMorador,
                        apto: e.target.value.replace(/\D/g, "").slice(0, 6),
                        apartamento: e.target.value.replace(/\D/g, "").slice(0, 6),
                        apartamentoId: null
                      })
                    }
                    style={styles.input}
                  />
                )}
              </div>

              <div style={styles.formRow}>
                <label style={styles.label}>
                  Tipo de morador
                </label>

                <select
                  value={novoMorador.tipoMorador}
                  onChange={(e) =>
                    setNovoMorador({
                      ...novoMorador,
                      tipoMorador: e.target.value
                    })
                  }
                  style={styles.input}
                >
                  <option>Proprietário</option>
                  <option>Inquilino</option>
                  <option>Dependente</option>
                  <option>Cônjuge</option>
                </select>
              </div>

              {/* 21/12/2026: não existe mais 1º/2º responsável. Qualquer morador recebe aviso e pode
                  retirar encomenda; o valor antigo do cadastro é mantido ao editar. */}

              <div style={styles.formRow}><label style={styles.checkRow}><input type="checkbox" style={styles.checkInput} checked={Boolean(novoMorador.whatsappOptIn)} onChange={e=>setNovoMorador({...novoMorador,whatsappOptIn:e.target.checked})} /><span style={styles.checkText}>Morador autorizou receber avisos de encomendas por WhatsApp neste número</span></label></div>
              <div style={styles.formRow}>
                <label style={styles.label}>
                  {rotuloCampo("Data de nascimento", "dataNascimento")}
                </label>

                <input
                  type="date"
                  max={hojeISO()}
                  min="1900-01-01"
                  value={novoMorador.dataNascimento || ""}
                  onChange={(e) => setNovoMorador({ ...novoMorador, dataNascimento: e.target.value })}
                  style={styles.input}
                />
                {situacaoIdade(novoMorador.dataNascimento) && (
                  <small style={styles.idadeDica}>
                    {situacaoIdade(novoMorador.dataNascimento).texto} ·{" "}
                    <span style={situacaoIdade(novoMorador.dataNascimento).menor ? styles.seloMenor : styles.seloMaior}>
                      {situacaoIdade(novoMorador.dataNascimento).rotulo}
                    </span>
                  </small>
                )}
              </div>

              <div style={styles.formRow}>
                <label style={styles.label}>
                  {rotuloCampo("Telefone", "telefone")}
                </label>

                <input
                  inputMode="tel"
                  maxLength="20"
                  placeholder="(85) 99999-9999 ou +DDI"
                  value={mascaraTelefone(novoMorador.telefone)}
                  onChange={(e) =>
                    setNovoMorador({
                      ...novoMorador,
                      telefone: limparTelefone(e.target.value)
                    })
                  }
                  style={styles.input}
                />
              </div>

              <div style={styles.formRow}>
                <label style={styles.label}>
                  {rotuloCampo("Documento", "documento")}
                </label>

                <input
                  maxLength="30"
                  placeholder="CPF, RG ou documento de identificação"
                  value={novoMorador.documento}
                  onChange={(e) =>
                    setNovoMorador({
                      ...novoMorador,
                      documento: mascaraDocumento(e.target.value)
                    })
                  }
                  style={styles.input}
                />
              </div>

              <div style={styles.formRow}>
                <label style={styles.label}>
                  {rotuloCampo("E-mail", "email")}
                </label>

                <input
                  type="email"
                  required
                  placeholder="Ex: morador@email.com"
                  value={novoMorador.email}
                  onChange={(e) =>
                    setNovoMorador({
                      ...novoMorador,
                      email: e.target.value
                    })
                  }
                  style={styles.input}
                />
              </div>

              <div style={styles.formRow}>
                <label style={styles.label}>
                  Usuário de login{!editId && !createAccess ? " (opcional)" : ""}
                </label>

                <UsuarioPadrao
                  key={editId ?? "novo"}
                  nome={novoMorador.nome}
                  value={novoMorador.usuario}
                  novo={!editId}
                  disabled={!!editId}
                  onChange={(usuario) => setNovoMorador((atual) => ({ ...atual, usuario }))}
                  inputStyle={styles.input}
                />
              </div>

              <div style={styles.formRow}>
                <label style={styles.label}>
                  {editId ? "Senha protegida — redefina abaixo" : "Senha temporária inicial"}
                </label>

                <SenhaInput
                  minLength="8"
                  disabled={!!editId || !createAccess}
                  placeholder={editId ? "A senha atual não é exibida" : "Senha temporária de primeiro acesso"}
                  value={novoMorador.senha}
                  onChange={(e) =>
                    setNovoMorador({
                      ...novoMorador,
                      senha: e.target.value
                    })
                  }
                  style={styles.input}
                />
              </div>

              <fieldset style={styles.permissionsBox}>
                <legend style={styles.permissionsLegend}>Permissões do morador</legend>
                <p style={styles.permissionsHint}>Desmarque o que este morador não pode fazer no portal. Útil para dependentes.</p>
                <div style={styles.permissionsGrid}>
                  {PERMISSOES_MORADOR.map(([chave, rotulo]) => (
                    <label key={chave} style={styles.checkRow}>
                      <input
                        type="checkbox"
                        style={styles.checkInput}
                        checked={novoMorador.permissoesMorador?.[chave] !== false}
                        onChange={(e) =>
                          setNovoMorador({
                            ...novoMorador,
                            permissoesMorador: {
                              ...(novoMorador.permissoesMorador ?? {}),
                              [chave]: e.target.checked,
                            },
                          })
                        }
                      />
                      <span style={styles.checkText}>{rotulo}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              {!editId && <label style={{...styles.checkRow, gridColumn: "1 / -1"}}><input type="checkbox" style={styles.checkInput} checked={createAccess} onChange={e=>setCreateAccess(e.target.checked)}/><span style={styles.checkText}><strong>Criar acesso agora.</strong> Desmarcado: salvar somente o cadastro, sem liberar login.</span></label>}
              {editId && <div style={styles.formRowFull}><ResidentAccess key={editId} resident={novoMorador} onChanged={carregar}/></div>}
              <div style={styles.formRowFull}>
                <label style={styles.label}>
                  Status
                </label>

                <select
                  value={novoMorador.status}
                  onChange={(e) =>
                    setNovoMorador({
                      ...novoMorador,
                      status: e.target.value
                    })
                  }
                  style={styles.input}
                >
                  <option>Ativo</option>
                  <option>Inativo</option>
                  <option>Bloqueado</option>
                </select>
              </div>
            </div>

            <div style={styles.modalActions}>
              <button
                style={styles.saveButton}
                onClick={salvarMorador} disabled={saving}
              >
                Salvar morador
              </button>

              <button
                style={styles.cancelButton}
                onClick={fecharModal}
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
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
      "radial-gradient(circle at top right,rgba(255,255,255,0.18),transparent 30%), radial-gradient(circle at bottom left,rgb(var(--ic-primary-bright-rgb) / 0.24),transparent 34%), linear-gradient(135deg,var(--ic-primary-deepest),var(--ic-primary-deep),var(--ic-primary))",
    borderRadius: "42px",
    padding: "38px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "26px",
    color: "white",
    boxShadow:
      "0 30px 80px rgba(88,28,135,0.26), 0 0 46px rgb(var(--ic-primary-bright-rgb) / 0.16)",
    border: "1px solid rgba(255,255,255,0.18)",
    marginBottom: "24px",
    position: "relative",
    overflow: "hidden"
  },

  heroLeft: {
    maxWidth: "720px",
    position: "relative",
    zIndex: 2
  },

  heroBadge: {
    display: "inline-block",
    background: "rgba(255,255,255,0.14)",
    border: "1px solid rgba(255,255,255,0.22)",
    color: "var(--ic-primary-soft-4)",
    padding: "9px 13px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "900",
    marginBottom: "15px",
    boxShadow: "0 10px 26px rgba(0,0,0,0.10)"
  },

  title: {
    margin: 0,
    fontSize: "46px",
    letterSpacing: "-1px",
    fontWeight: "900"
  },

  subtitle: {
    margin: "10px 0 0",
    color: "rgba(255,255,255,0.78)",
    lineHeight: "1.6"
  },

  heroRight: {
    display: "flex",
    alignItems: "center",
    gap: "14px",
    position: "relative",
    zIndex: 2
  },

  heroCounter: {
    background: "rgba(255,255,255,0.13)",
    border: "1px solid rgba(255,255,255,0.18)",
    borderRadius: "26px",
    padding: "14px 24px",
    textAlign: "center",
    boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.06)",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "4px",
    minWidth: "110px",
    color: "#ffffff",
    userSelect: "none"
  },

  heroCounterNumber: {
    fontSize: "30px",
    lineHeight: 1,
    fontWeight: "900",
    color: "#ffffff"
  },

  heroCounterLabel: {
    fontSize: "12px",
    fontWeight: "700",
    letterSpacing: "0.04em",
    textTransform: "uppercase",
    color: "rgba(255,255,255,0.82)"
  },

  heroButton: {
    background: "linear-gradient(135deg,#ffffff,var(--ic-primary-soft))",
    color: "var(--ic-primary-strong)",
    border: "1px solid rgba(255,255,255,0.28)",
    padding: "16px 22px",
    borderRadius: "18px",
    cursor: "pointer",
    fontWeight: "900",
    whiteSpace: "nowrap",
    boxShadow: "0 16px 34px rgba(0,0,0,0.16)"
  },

  toolbar: {
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.10),transparent 34%), white",
    border: "1px solid var(--ic-primary-border-soft)",
    borderRadius: "30px",
    padding: "18px",
    marginBottom: "24px",
    display: "flex",
    alignItems: "center",
    gap: "14px",
    boxShadow: "0 18px 45px rgba(88,28,135,0.09)"
  },

  searchWrap: {
    flex: 1,
    background: "#fbfaff",
    border: "1px solid var(--ic-primary-border)",
    borderRadius: "18px",
    display: "flex",
    alignItems: "center",
    padding: "0 14px",
    boxShadow: "inset 0 0 0 1px rgb(var(--ic-primary-bright-rgb) / 0.04)"
  },

  searchIcon: {
    color: "var(--ic-primary)",
    fontSize: "20px",
    marginRight: "8px"
  },

  search: {
    flex: 1,
    padding: "15px 0",
    border: "none",
    outline: "none",
    background: "transparent",
    fontSize: "14px",
    color: "#111827"
  },

  filter: {
    width: "160px",
    padding: "15px",
    borderRadius: "18px",
    border: "1px solid var(--ic-primary-border)",
    outline: "none",
    background: "#fbfaff",
    color: "#111827"
  },

  inlineNumbers: {
    display: "flex",
    gap: "8px",
    flexWrap: "wrap",
    alignItems: "center",
    fontSize: "12px",
    color: "#4b5563"
  },

  inlineChip: {
    background: "var(--ic-primary-soft-3, #f6f1ff)",
    border: "1px solid var(--ic-primary-soft-2, #ece3fb)",
    borderRadius: "999px",
    padding: "6px 11px",
    whiteSpace: "nowrap"
  },

  registry: {
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.10),transparent 34%), linear-gradient(180deg,#ffffff,#fbfaff)",
    border: "1px solid var(--ic-primary-border-soft)",
    borderRadius: "36px",
    padding: "28px",
    boxShadow: "0 20px 60px rgba(88,28,135,0.10)"
  },

  registryHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: "24px"
  },

  registryLabel: {
    background: "var(--ic-primary-soft)",
    color: "var(--ic-primary)",
    border: "1px solid var(--ic-primary-border-soft)",
    padding: "7px 11px",
    borderRadius: "999px",
    fontSize: "11px",
    fontWeight: "900"
  },

  registryTitle: {
    margin: "12px 0 0",
    color: "var(--ic-primary-deep)",
    fontSize: "28px",
    letterSpacing: "-0.4px"
  },

  resultBadge: {
    background: "var(--ic-primary-soft-3)",
    color: "var(--ic-primary)",
    border: "1px solid var(--ic-primary-border-soft)",
    padding: "9px 13px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "900"
  },

  roster: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(330px,1fr))",
    gap: "18px"
  },

  residentCard: {
    position: "relative",
    overflow: "hidden",
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.10),transparent 34%), linear-gradient(180deg,#ffffff,#fbfaff)",
    borderRadius: "30px",
    padding: "22px",
    boxShadow: "0 18px 42px rgba(88,28,135,0.10)",
    border: "1px solid var(--ic-primary-soft-2)"
  },

  cardAccent: {
    position: "absolute",
    inset: "0 auto 0 0",
    width: "7px",
    background:
      "linear-gradient(180deg,var(--ic-primary-strong),var(--ic-primary-bright),var(--ic-primary-border-soft))"
  },

  residentMain: {
    display: "flex",
    alignItems: "center",
    gap: "14px",
    marginBottom: "18px"
  },

  avatarBox: {
    width: "62px",
    height: "62px",
    borderRadius: "23px",
    background:
      "linear-gradient(135deg,var(--ic-primary-deep),var(--ic-primary),var(--ic-primary-bright))",
    color: "white",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "27px",
    fontWeight: "900",
    boxShadow: "0 16px 30px rgb(var(--ic-primary-rgb) / 0.24)"
  },

  residentIdentity: {
    flex: 1
  },

  nameLine: {
    display: "flex",
    justifyContent: "space-between",
    gap: "10px",
    alignItems: "center"
  },

  residentName: {
    margin: 0,
    color: "#111827",
    fontSize: "21px"
  },

  residentEmail: {
    margin: "5px 0 0",
    color: "#6b7280",
    fontSize: "13px",
    maxWidth: "100%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    overflowWrap: "normal"
  },

  status: {
    padding: "7px 11px",
    borderRadius: "999px",
    fontWeight: "900",
    fontSize: "12px",
    whiteSpace: "nowrap",
    border: "1px solid transparent"
  },

  residentData: {
    display: "grid",
    gridTemplateColumns: "1fr",
    gap: "10px"
  },

  seloMenor: {
    display: "inline-block",
    marginLeft: "8px",
    padding: "2px 9px",
    borderRadius: "999px",
    background: "#fff4e5",
    color: "#9a5b00",
    fontSize: "11.5px",
    fontWeight: "900",
  },

  seloMaior: {
    display: "inline-block",
    marginLeft: "8px",
    padding: "2px 9px",
    borderRadius: "999px",
    background: "var(--ic-primary-soft, #f1e9ff)",
    color: "var(--ic-primary-dark, #5b21b6)",
    fontSize: "11.5px",
    fontWeight: "900",
  },

  semData: {
    color: "#9a5b00",
    fontWeight: "700",
  },

  idadeDica: {
    display: "block",
    marginTop: "6px",
    color: "#5b5168",
    fontSize: "12.5px",
    fontWeight: "700",
  },

  dataPill: {
    background: "#ffffff",
    border: "1px solid var(--ic-primary-soft-2)",
    borderRadius: "17px",
    padding: "13px",
    boxShadow: "0 8px 20px rgba(88,28,135,0.04)"
  },

  residentActions: {
    display: "flex",
    gap: "10px",
    marginTop: "18px"
  },

  editButton: {
    flex: 1,
    background: "var(--ic-primary-soft)",
    color: "var(--ic-primary)",
    border: "1px solid var(--ic-primary-border-soft)",
    padding: "12px",
    borderRadius: "15px",
    cursor: "pointer",
    fontWeight: "900"
  },

  deleteButton: {
    flex: 1,
    background: "#fee2e2",
    color: "#dc2626",
    border: "1px solid #fecaca",
    padding: "12px",
    borderRadius: "15px",
    cursor: "pointer",
    fontWeight: "900"
  },

  empty: {
    background: "#fbfaff",
    border: "1px dashed var(--ic-primary-border)",
    borderRadius: "28px",
    padding: "48px",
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
    background:
      "linear-gradient(135deg,var(--ic-primary-strong),var(--ic-primary-bright))",
    color: "white",
    border: "none",
    padding: "13px 18px",
    borderRadius: "15px",
    cursor: "pointer",
    fontWeight: "900",
    boxShadow: "0 16px 32px rgb(var(--ic-primary-rgb) / 0.22)"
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
    padding: "20px"
  },

  modal: {
    width: "720px",
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.10),transparent 34%), #fbfaff",
    padding: "26px",
    borderRadius: "36px",
    boxShadow: "0 34px 90px rgba(88,28,135,0.30)",
    border: "1px solid rgba(255,255,255,0.55)"
  },

  modalTop: {
    background:
      "radial-gradient(circle at top right,rgba(255,255,255,0.16),transparent 34%), linear-gradient(135deg,var(--ic-primary-deep),var(--ic-primary))",
    color: "white",
    borderRadius: "28px",
    padding: "26px",
    display: "flex",
    justifyContent: "space-between",
    marginBottom: "20px",
    boxShadow: "0 18px 38px rgba(88,28,135,0.18)"
  },

  modalBadge: {
    background: "rgba(255,255,255,0.14)",
    border: "1px solid rgba(255,255,255,0.18)",
    padding: "8px 12px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "900"
  },

  modalTitle: {
    margin: "14px 0 0",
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

  formPanel: {
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.08),transparent 34%), white",
    border: "1px solid var(--ic-primary-soft-2)",
    borderRadius: "26px",
    padding: "20px",
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "15px"
  },

  formRow: {
    display: "flex",
    flexDirection: "column",
    gap: "7px"
  },

  permissionsBox: {
    gridColumn: "1 / -1",
    margin: 0,
    padding: "16px",
    border: "1px solid var(--ic-primary-soft-2, #ece3fb)",
    borderRadius: "18px",
    background: "white",
    minWidth: 0
  },

  permissionsLegend: {
    padding: "0 6px",
    fontWeight: 800,
    fontSize: "14px",
    color: "var(--ic-primary-deep, #4c1d95)"
  },

  permissionsHint: {
    margin: "0 0 12px",
    color: "#6b7280",
    fontSize: "13px"
  },

  permissionsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: "10px"
  },

  checkRow: {
    display: "flex",
    alignItems: "flex-start",
    flexWrap: "nowrap",
    gap: "10px",
    padding: "12px 14px",
    border: "1px solid var(--ic-primary-soft-2, #ece3fb)",
    borderRadius: "14px",
    background: "var(--ic-primary-soft-3, #faf7ff)",
    color: "#374151",
    fontSize: "13px",
    lineHeight: 1.45,
    cursor: "pointer"
  },

  checkText: {
    flex: "1 1 auto",
    minWidth: 0,
    width: "auto",
    display: "block"
  },

  checkInput: {
    width: "18px",
    height: "18px",
    margin: "1px 0 0",
    flex: "0 0 auto",
    accentColor: "var(--ic-primary, #7c3aed)",
    cursor: "pointer"
  },

  formRowFull: {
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
    padding: "15px",
    borderRadius: "16px",
    border: "1px solid var(--ic-primary-border)",
    outline: "none",
    fontSize: "14px",
    background: "#fbfaff",
    color: "#111827",
    boxSizing: "border-box"
  },

  modalActions: {
    display: "flex",
    gap: "12px",
    marginTop: "18px"
  },

  saveButton: {
    flex: 1,
    background:
      "linear-gradient(135deg,var(--ic-primary-strong),var(--ic-primary-light),var(--ic-primary-bright))",
    color: "white",
    border: "none",
    padding: "14px",
    borderRadius: "17px",
    cursor: "pointer",
    fontWeight: "900",
    boxShadow: "0 18px 34px rgb(var(--ic-primary-rgb) / 0.28), 0 0 28px rgb(var(--ic-primary-bright-rgb) / 0.18)"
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

export default Moradores;
