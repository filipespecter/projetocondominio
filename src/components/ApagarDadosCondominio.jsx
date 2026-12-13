import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, DatabaseBackup, ShieldAlert, CheckCircle2, Trash2, Download, Lock } from "lucide-react";
import api from "../Services/api.js";
import exportApi from "../Services/exportApi.js";
import { confirmDialog, notify } from "./GlobalDialogs.jsx";
import SenhaInput from "./SenhaInput.jsx";
import { montarPlanilha, baixar, nomeArquivoSeguro } from "./ExportacaoDados.jsx";
import "../styles/apagarDados.css";

const dataHora = (v) => (v ? new Date(v).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "");

/**
 * Área de risco → Apagar todos os dados do condomínio.
 * Etapas: ver o que será apagado → baixar o backup completo → confirmar com frase, usuário e senha.
 */
export default function ApagarDadosCondominio() {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [baixando, setBaixando] = useState(false);
  const [apagando, setApagando] = useState(false);
  const [guardei, setGuardei] = useState(false);
  const [frase, setFrase] = useState("");
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [resultado, setResultado] = useState(null);

  const carregar = useCallback(async () => {
    try { const r = await api.get("/v1/configuration/wipe"); setDados(r.data); setErro(""); }
    catch (e) { setErro(e?.message || "Não foi possível carregar a Área de risco."); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  async function baixarBackup() {
    if (baixando) return;
    setBaixando(true); setErro("");
    try {
      const opcoes = await exportApi.opcoes();
      const modulos = (opcoes?.modulos ?? []).map((m) => m.id);
      const exp = await exportApi.exportar({ periodo: "tudo", modulos });
      if (exp.cortado || exp.completo === false) throw new Error("O backup ficou grande demais e foi cortado. Fale com a Central antes de apagar os dados.");
      const buffer = await montarPlanilha(exp);
      baixar(buffer, `backup-completo-${nomeArquivoSeguro(exp.condominio)}-${new Date().toLocaleDateString("sv-SE")}.xlsx`);
      notify(`Backup completo baixado com ${exp.total} registro(s). Guarde o arquivo em local seguro.`, "success");
      setGuardei(false);
      await carregar();
    } catch (e) { setErro(e?.payload?.message || e?.message || "Não foi possível gerar o backup."); }
    finally { setBaixando(false); }
  }

  if (!dados) return <section className="ic-nov-card ic-apagar"><h2>Área de risco</h2>{erro ? <p className="ic-apagar-erro" role="alert">{erro}</p> : <p>Carregando…</p>}</section>;

  const backupOk = Boolean(dados.backup?.valido);
  const fraseOk = frase.trim() === dados.frase;
  const podeApagar = backupOk && guardei && fraseOk && usuario.trim() && senha && !apagando && dados.total + dados.acessos > 0;
  const pend = dados.pendencias || {};
  const temPendencia = pend.encomendasNaPortaria || pend.visitantesDentro || pend.reservasFuturas;

  async function apagar(e) {
    e.preventDefault();
    if (!podeApagar) return;
    const ok = await confirmDialog(
      `Última confirmação: ${dados.total} registro(s) e ${dados.acessos} acesso(s) de moradores e porteiros serão apagados agora. Moradores e porteiros não conseguirão mais entrar. Esta ação não pode ser desfeita pela tela.`,
      { title: "Apagar todos os dados do condomínio", danger: true, confirmText: "Sim, apagar tudo", cancelText: "Cancelar" }
    );
    if (!ok) return;
    setApagando(true); setErro("");
    try {
      const r = await api.post("/v1/configuration/wipe", { confirmation: frase.trim(), username: usuario.trim(), password: senha, backupConfirmed: true });
      setResultado(r.data); setFrase(""); setSenha(""); setGuardei(false);
      notify("Todos os dados do condomínio foram apagados.", "success");
      await carregar();
    } catch (err) { setErro(err?.message || "Não foi possível apagar os dados."); setSenha(""); }
    finally { setApagando(false); }
  }

  return (
    <section className="ic-nov-card ic-apagar">
      <header className="ic-apagar-topo"><ShieldAlert size={26} /><div><h2>Área de risco</h2><p>Apagar todos os dados do condomínio para começar do zero.</p></div></header>

      {resultado && (
        <div className="ic-apagar-ok" role="status"><CheckCircle2 size={20} /><div><strong>Dados apagados.</strong> {resultado.total} registro(s) e {resultado.acessos} acesso(s) foram removidos. A auditoria guardou o que foi feito. Agora você pode configurar a estrutura e cadastrar tudo de novo.</div></div>
      )}

      <ol className="ic-apagar-etapas">
        <li>
          <h3><span>1</span> Confira o que será apagado</h3>
          <div className="ic-apagar-colunas">
            <div className="ic-apagar-lista is-perigo">
              <strong><Trash2 size={16} /> Será apagado</strong>
              <ul>
                {dados.itens.filter((i) => i.total > 0).map((i) => <li key={i.id}><span>{i.nome}</span><b>{i.total}</b></li>)}
                {dados.acessos > 0 && <li><span>Acessos de moradores e porteiros</span><b>{dados.acessos}</b></li>}
                {!dados.itens.some((i) => i.total > 0) && !dados.acessos && <li><span>Não há dados para apagar.</span></li>}
                <li className="ic-apagar-sub"><span>Também: estrutura do condomínio (blocos e andares)</span></li>
              </ul>
            </div>
            <div className="ic-apagar-lista">
              <strong><Lock size={16} /> Continua como está</strong>
              <ul>{dados.mantidos.map((m) => <li key={m}><span>{m}</span></li>)}</ul>
            </div>
          </div>
          {temPendencia ? (
            <p className="ic-apagar-aviso"><AlertTriangle size={16} /> Atenção: há {pend.encomendasNaPortaria} encomenda(s) na portaria, {pend.visitantesDentro} visitante(s) dentro do condomínio e {pend.reservasFuturas} reserva(s) futura(s). Elas também serão apagadas.</p>
          ) : null}
        </li>

        <li>
          <h3><span>2</span> Baixe o backup completo</h3>
          <p>Uma planilha Excel com todos os registros do condomínio. Ela precisa ter sido gerada nas últimas {dados.validadeBackupHoras} horas.</p>
          {backupOk
            ? <p className="ic-apagar-backup is-ok"><DatabaseBackup size={18} /> Backup completo gerado em {dataHora(dados.backup.em)}{dados.backup.por ? ` por ${dados.backup.por}` : ""}. Válido até {dataHora(dados.backup.validoAte)}.</p>
            : <p className="ic-apagar-backup"><DatabaseBackup size={18} /> {dados.backup ? `O último backup completo (${dataHora(dados.backup.em)}) venceu. Baixe um novo.` : "Nenhum backup completo encontrado."}</p>}
          <button type="button" className="ic-pkg-outline ic-apagar-botao" disabled={baixando} onClick={baixarBackup}><Download size={16} /> {baixando ? "Gerando backup…" : backupOk ? "Baixar novo backup" : "Baixar backup completo agora"}</button>
          <label className={`ic-apagar-check${backupOk ? "" : " is-desativado"}`}>
            <input type="checkbox" checked={guardei} disabled={!backupOk} onChange={(e) => setGuardei(e.target.checked)} />
            Baixei o backup completo e guardei o arquivo em local seguro.
          </label>
        </li>

        <li>
          <h3><span>3</span> Confirme com seu usuário e senha</h3>
          <form onSubmit={apagar} className="ic-apagar-form">
            <label>Digite <b className="ic-apagar-frase">{dados.frase}</b>
              <input value={frase} onChange={(e) => { setFrase(e.target.value); setErro(""); }} autoComplete="off" disabled={!backupOk || !guardei} placeholder={dados.frase} />
              {frase && !fraseOk && <small className="ic-apagar-dica">A frase precisa ser exatamente igual, com letras maiúsculas e minúsculas.</small>}
            </label>
            <label>Seu usuário ou e-mail<input value={usuario} onChange={(e) => { setUsuario(e.target.value); setErro(""); }} autoComplete="username" disabled={!backupOk || !guardei} /></label>
            <label>Sua senha<SenhaInput value={senha} onChange={(e) => { setSenha(e.target.value); setErro(""); }} autoComplete="current-password" disabled={!backupOk || !guardei} /></label>
            {!backupOk && <p className="ic-apagar-dica">Baixe o backup completo para liberar a confirmação.</p>}
            {backupOk && !guardei && <p className="ic-apagar-dica">Marque que guardou o backup para liberar a confirmação.</p>}
            <button type="submit" className="ic-apagar-perigo" disabled={!podeApagar}><Trash2 size={17} /> {apagando ? "Apagando…" : "Apagar todos os dados"}</button>
          </form>
        </li>
      </ol>
      {erro && <p className="ic-apagar-erro" role="alert">{erro}</p>}
    </section>
  );
}
