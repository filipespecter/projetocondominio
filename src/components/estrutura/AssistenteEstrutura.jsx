import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Building, Building2, Home, ChevronLeft, ChevronRight, X, Check, AlertTriangle, PencilLine } from "lucide-react";
import api from "../../Services/api.js";
import { notify, confirmDialog } from "../GlobalDialogs.jsx";
import PredioVisual from "./PredioVisual.jsx";
import {
  respostasPadrao, nomesDosBlocos, montarEstruturaDasRespostas, reconciliarComExistentes,
  unidadesDaEstrutura, chaveUnidade, SEM_BLOCO,
} from "../../utils/estruturaAndares.js";
import "./assistenteEstrutura.css";
import EscolhaArquivados from "./EscolhaArquivados.jsx";

const TIPOS = [
  { id: "PREDIO", icone: <Building size={26} />, titulo: "Um prédio", texto: "Um edifício só, sem divisão em blocos." },
  { id: "BLOCOS", icone: <Building2 size={26} />, titulo: "Vários prédios ou blocos", texto: "Blocos ou torres (A, B, C… ou Torre 1, Torre 2…)." },
  { id: "CASAS", icone: <Home size={26} />, titulo: "Casas", texto: "Condomínio horizontal, com ou sem quadras." },
];

function Campo({ rotulo, ajuda, children }) {
  return <label className="ic-assist-campo"><span>{rotulo}</span>{children}{ajuda && <small>{ajuda}</small>}</label>;
}
function SimNao({ valor, onChange, nome }) {
  return (
    <div className="ic-assist-simnao" role="radiogroup" aria-label={nome}>
      <button type="button" role="radio" aria-checked={valor === true} className={valor === true ? "is-on" : ""} onClick={() => onChange(true)}>Sim</button>
      <button type="button" role="radio" aria-checked={valor === false} className={valor === false ? "is-on" : ""} onClick={() => onChange(false)}>Não</button>
    </div>
  );
}

/**
 * Pré-cadastro da estrutura com perguntas.
 * Monta blocos/andares/apartamentos a partir das respostas, mostra o desenho para conferir
 * e, ao confirmar, salva a estrutura e cria os apartamentos automaticamente.
 */
export default function AssistenteEstrutura({ dados, modoInicial, onFechar, onSalvo, onAjustarManual }) {
  const existentes = useMemo(() => dados?.existingUnits ?? [], [dados]);
  const [r, setR] = useState(() => {
    const salvo = modoInicial==="draft"?dados.draft.assistant:modoInicial?null:dados?.structure?.assistant;
    const base = respostasPadrao();
    return salvo ? { ...base, ...salvo, blocos: { ...base.blocos, ...(salvo.blocos || {}) }, padrao: { ...base.padrao, ...(salvo.padrao || {}) }, porBloco: salvo.porBloco || {} } : base;
  });
  const [etapa, setEtapa] = useState(1);
  const [erro, setErro] = useState("");
  const [final, setFinal] = useState(null);
  const [preservadas, setPreservadas] = useState([]);
  const [mantidosComDados, setMantidosComDados] = useState([]);

  const [salvando, setSalvando] = useState(false);
  const [arquivados, setArquivados] = useState([]);

  useEffect(() => {
    const esc = (e) => { if (e.key === "Escape" && !salvando) onFechar(); };
    window.addEventListener("keydown", esc);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", esc); document.body.style.overflow = ""; };
  }, [onFechar, salvando]);

  const casas = r.tipo === "CASAS";
  const comBlocos = r.tipo === "BLOCOS" || (casas && r.quadras);
  const etapas = comBlocos ? ["Tipo", casas ? "Quadras" : "Blocos", "Padrão", "Conferir"] : ["Tipo", "Padrão", "Conferir"];
  const nomeEtapa = (n) => (comBlocos ? ["tipo", "blocos", "padrao", "conferir"] : ["tipo", "padrao", "conferir"])[n - 1];
  const atual = nomeEtapa(etapa);

  const set = (campo, v) => { setR((x) => ({ ...x, [campo]: v })); setErro(""); };
  const setPadrao = (campo, v) => { setR((x) => ({ ...x, padrao: { ...x.padrao, [campo]: v } })); setErro(""); };
  const setBlocos = (campo, v) => { setR((x) => ({ ...x, blocos: { ...x.blocos, [campo]: v } })); setErro(""); };
  const setPorBloco = (nome, campo, v) => { setR((x) => ({ ...x, porBloco: { ...x.porBloco, [nome]: { ...(x.porBloco?.[nome] || {}), [campo]: v } } })); setErro(""); };

  const nomes = comBlocos ? nomesDosBlocos(r.blocos) : { nomes: [] };
  const exemplo = useMemo(() => {
    const m = montarEstruturaDasRespostas({ ...r, mesmoPadrao: true, blocos: { ...r.blocos, quantidade: Math.max(1, Number(r.blocos.quantidade) || 1) } });
    if (m.erro) return m.erro;
    const b = m.blocks[0]; const f = b.floors.find((x) => x.floor === 1) || b.floors[0];
    const nums = f.numbers;
    return `${comBlocos ? `${casas ? "Quadra" : "Bloco"} ${b.name}` : casas ? "Casas" : "1º andar"}: ${nums.slice(0, 4).join(", ")}${nums.length > 4 ? "…" : ""} · total ${m.total} ${casas ? "casas" : "apartamentos"}`;
  }, [r, comBlocos, casas]);

  function avancar() {
    setErro("");
    if (atual === "blocos" && nomes.erro) return setErro(nomes.erro);
    if (atual === "padrao") {
      const m = montarEstruturaDasRespostas(r);
      if (m.erro) return setErro(m.erro);
      // Refazer/editar: apartamentos VAZIOS fora das novas respostas saem (ex.: 5 blocos → 4).
      // Os que têm moradores ou registros continuam na estrutura.
      const rec = reconciliarComExistentes(m, existentes, { manterVazios: false });
      if (rec.erro) return setErro(rec.erro);
      setFinal(rec.estrutura); setPreservadas(rec.mantidosVazios); setMantidosComDados(rec.mantidosComDados);
    }
    setEtapa((e) => Math.min(e + 1, etapas.length));
  }

  const resumo = useMemo(() => {
    if (!final) return null;
    const naFinal = new Set(unidadesDaEstrutura(final).map((u) => chaveUnidade(u.block, u.number)));
    const chaveEx = (e) => (final.hasBlocks ? chaveUnidade(e.block, e.number) : e.block && e.block !== SEM_BLOCO ? `fora-de-bloco|${e.block}|${e.number}` : chaveUnidade(SEM_BLOCO, e.number));
    const existentesSet = new Set(existentes.map(chaveEx));
    const criar = unidadesDaEstrutura(final).filter((u) => !existentesSet.has(chaveUnidade(u.block, u.number)));
    const remover = existentes.filter((e) => !naFinal.has(chaveEx(e)));
    return { total: naFinal.size, criar, remover, manter: existentes.length - remover.length };
  }, [final, existentes]);

  async function adiar(){
    const m=montarEstruturaDasRespostas(r);
    if(m.erro)return setErro(m.erro);
    setSalvando(true);
    try{
     const result=await api.put("/v1/apartments/structure/draft",{hasBlocks:m.hasBlocks,blocks:m.blocks,mode:"ASSISTANT",assistant:r,generate:false});
     notify("Rascunho salvo. Numere as unidades antes de ativá-las.","success");
     onSalvo(result.data);
    }catch(e){setErro(e.message)}finally{setSalvando(false)}
  }
  async function confirmar(acaoArquivados) {
    const acao = typeof acaoArquivados === "string" ? acaoArquivados : undefined;
    if (salvando || !final) return;
    if (resumo.remover.some((e) => e.hasData)) return setErro(`Com moradores ou registros, precisam ficar na estrutura: ${fmt(resumo.remover.filter((e) => e.hasData))}.`);
    if (!resumo.total) return setErro("A estrutura ficou sem nenhum apartamento.");
    if (!acao && resumo.remover.length && !(await confirmDialog(`Salvar a nova estrutura e excluir ${resumo.remover.length} ${casas ? "casa(s)" : "apartamento(s)"} vazio(s) que não fazem mais parte dela (${fmt(resumo.remover)})? Dá para desfazer depois.`, { title: "Excluir unidades vazias", confirmText: "Salvar e excluir", cancelText: "Voltar" }))) return;
    setSalvando(true); setErro(""); setArquivados([]);
    try {
      const payload = { ...(acao ? { archivedAction: acao } : {}), hasBlocks: final.hasBlocks, blocks: final.blocks.map((b) => ({ name: final.hasBlocks ? b.name : "", floors: b.floors })), generate: true, removeEmpty: resumo.remover.length > 0, mode: "ASSISTANT", assistant: r };
      const res = await api.put("/v1/apartments/structure", payload);
      const s = res.data?.summary;
      notify(`Estrutura salva: ${s?.created ?? resumo.criar.length} apartamento(s) criado(s)${s?.restored ? `, ${s.restored} reativado(s)` : ""}${s?.removed ? `, ${s.removed} removido(s)` : ""}.`, "success");
      onSalvo(res.data);
    } catch (e) {
      if (e?.details?.code === "ARCHIVED_WITH_HISTORY") setArquivados(e.details.units ?? []);
      else setErro(e?.message || "Não foi possível salvar a estrutura.");
    }
    finally { setSalvando(false); }
  }

  const fmt = (lista) => { const n = lista.map((u) => (final?.hasBlocks && u.block && u.block !== SEM_BLOCO ? `${u.block} ${u.number}` : u.number)); return n.length > 12 ? `${n.slice(0, 12).join(", ")} e mais ${n.length - 12}` : n.join(", "); };

  return createPortal(
    <div className="ic-assist-fundo" onMouseDown={(e) => e.target === e.currentTarget && !salvando && onFechar()}>
      <section className={`ic-assist${atual === "conferir" ? " is-largo" : ""}`} role="dialog" aria-modal="true" aria-labelledby="ic-assist-titulo">
        <header className="ic-assist-topo">
          <div><span className="ic-assist-sobre">PRÉ-CADASTRO DA ESTRUTURA</span><h2 id="ic-assist-titulo">{atual === "conferir" ? "Confira como ficou" : "Conte como é o condomínio"}</h2></div>
          <button type="button" className="ic-assist-fechar" onClick={onFechar} disabled={salvando} aria-label="Fechar"><X size={20} /></button>
        </header>
        <ol className="ic-assist-etapas">{etapas.map((nome, i) => <li key={nome} className={i + 1 === etapa ? "is-atual" : i + 1 < etapa ? "is-feita" : ""}><b>{i + 1 < etapa ? <Check size={13} /> : i + 1}</b>{nome}</li>)}</ol>

        <div className="ic-assist-corpo">
          {atual === "tipo" && (
            <div className="ic-assist-tipos" role="radiogroup" aria-label="Tipo do condomínio">
              {TIPOS.map((t) => (
                <button type="button" role="radio" aria-checked={r.tipo === t.id} key={t.id} className={`ic-assist-tipo${r.tipo === t.id ? " is-on" : ""}`} onClick={() => set("tipo", t.id)}>
                  {t.icone}<strong>{t.titulo}</strong><small>{t.texto}</small>
                </button>
              ))}
              {casas && <div className="ic-assist-linha"><span>As casas são divididas em quadras ou ruas?</span><SimNao nome="Quadras" valor={r.quadras} onChange={(v) => set("quadras", v)} /></div>}
            </div>
          )}

          {atual === "blocos" && (
            <div className="ic-assist-grade">
              <Campo rotulo={casas ? "Quantas quadras?" : "Quantos blocos?"}><input type="number" min="1" max="100" value={r.blocos.quantidade} onChange={(e) => setBlocos("quantidade", e.target.value)} /></Campo>
              <Campo rotulo="Como se chamam?">
                <select value={r.blocos.nomeacao} onChange={(e) => setBlocos("nomeacao", e.target.value)}>
                  <option value="LETRAS">Letras (A, B, C…)</option>
                  <option value="NUMEROS">Números (1, 2, 3…)</option>
                  <option value="LIVRE">Vou digitar os nomes</option>
                </select>
              </Campo>
              {r.blocos.nomeacao === "LIVRE" && (
                <div className="ic-assist-nomes">
                  {Array.from({ length: Math.min(100, Math.max(0, Number(r.blocos.quantidade) || 0)) }, (_, i) => (
                    <Campo key={i} rotulo={`${casas ? "Quadra" : "Bloco"} ${i + 1}`}><input maxLength={40} value={r.blocos.nomes?.[i] ?? ""} placeholder={casas ? "Ex.: Rua das Flores" : "Ex.: Torre Norte"} onChange={(e) => { const lista = [...(r.blocos.nomes || [])]; lista[i] = e.target.value; setBlocos("nomes", lista); }} /></Campo>
                  ))}
                </div>
              )}
              {!nomes.erro && <p className="ic-assist-exemplo">{casas ? "Quadras" : "Blocos"}: <b>{nomes.nomes.slice(0, 10).join(", ")}{nomes.nomes.length > 10 ? "…" : ""}</b></p>}
              {!casas && <div className="ic-assist-linha"><span>Todos os blocos têm a mesma quantidade de andares e apartamentos?</span><SimNao nome="Mesmo padrão" valor={r.mesmoPadrao} onChange={(v) => set("mesmoPadrao", v)} /></div>}
            </div>
          )}

          {atual === "padrao" && (
            <>
              <div className="ic-assist-grade">
                {casas ? (
                  <Campo rotulo={comBlocos ? "Quantas casas em cada quadra?" : "Quantas casas?"}><input type="number" min="1" max="2000" value={r.padrao.casas} onChange={(e) => setPadrao("casas", e.target.value)} /></Campo>
                ) : (
                  <>
                    <Campo rotulo={comBlocos && !r.mesmoPadrao ? "Andares (padrão)" : "Quantos andares com apartamentos?"} ajuda="Sem contar o térreo."><input type="number" min="1" max="300" value={r.padrao.andares} onChange={(e) => setPadrao("andares", e.target.value)} /></Campo>
                    <Campo rotulo={comBlocos && !r.mesmoPadrao ? "Apartamentos por andar (padrão)" : "Quantos apartamentos por andar?"}><input type="number" min="1" max="99" value={r.padrao.aptosPorAndar} onChange={(e) => setPadrao("aptosPorAndar", e.target.value)} /></Campo>
                  </>
                )}
                <Campo rotulo="Numeração"><select value={r.padrao.sequencia||"auto"} onChange={e=>setPadrao("sequencia",e.target.value)}><option value="auto">Automática por andar</option><option value="livre">Personalizar sequência</option></select></Campo>
                {r.padrao.sequencia==="livre"?<>
                <Campo rotulo="Primeiro número"><input type="number" min="0" value={r.padrao.primeiro??1} onChange={e=>setPadrao("primeiro",e.target.value)}/></Campo>
                <Campo rotulo="Incremento"><input type="number" min="1" value={r.padrao.passo??1} onChange={e=>setPadrao("passo",e.target.value)}/></Campo>
                <Campo rotulo="Salto por andar" ajuda="0 continua a sequência. 100 inicia em 101, 201… se o primeiro for 101."><input type="number" min="0" value={r.padrao.salto??0} onChange={e=>setPadrao("salto",e.target.value)}/></Campo></>:
                <>
                <Campo rotulo="A numeração começa em">
                  <select value={r.padrao.inicioLivre || ![0, 1].includes(Number(r.padrao.inicio)) ? "outro" : Number(r.padrao.inicio)} onChange={(e) => { if (e.target.value === "outro") { setPadrao("inicioLivre", true); } else { setPadrao("inicioLivre", false); setPadrao("inicio", Number(e.target.value)); } }}>
                    {casas ? <><option value={1}>1 (casas 1, 2, 3…)</option><option value={0}>0 (casas 0, 1, 2…)</option></> : <><option value={1}>01 (101, 102…)</option><option value={0}>00 (100, 101…)</option></>}
                    <option value="outro">Outro (digitar)</option>
                  </select>
                </Campo>
                {(r.padrao.inicioLivre || ![0, 1].includes(Number(r.padrao.inicio))) && (
                  <Campo rotulo={casas ? "Número da primeira casa" : "Final do primeiro apartamento de cada andar"} ajuda={casas ? "Ex.: 10 → casas 10, 11, 12…" : `Ex.: 5 → ${r.padrao.terreo ? "05, 06… no térreo e " : ""}105, 106…; 11 → 111, 112…`}>
                    <input type="number" min="0" max={casas ? 99999 : 98} value={r.padrao.inicio} onChange={(e) => setPadrao("inicio", e.target.value === "" ? "" : Number(e.target.value))} aria-label="Número inicial digitado" />
                  </Campo>
                )}
                </>}
              </div>
              {!casas && <div className="ic-assist-linha"><span>O térreo tem apartamentos?</span><SimNao nome="Térreo" valor={r.padrao.terreo} onChange={(v) => setPadrao("terreo", v)} /></div>}
              {comBlocos && <div className="ic-assist-linha"><span>Colocar o nome {casas ? "da quadra" : "do bloco"} no número? (ex.: {casas ? "A1, A2" : "A101, A102"})</span><SimNao nome="Nome no número" valor={r.padrao.letraNoNumero} onChange={(v) => setPadrao("letraNoNumero", v)} /></div>}
              {comBlocos && !casas && !r.mesmoPadrao && !nomes.erro && (
                <div className="ic-assist-porbloco">
                  <h3>Ajuste por bloco</h3>
                  <p>Deixe em branco para usar o padrão acima.</p>
                  <div className="ic-assist-porbloco-tabela">
                    <span>Bloco</span><span>Andares</span><span>Aptos por andar</span>
                    {nomes.nomes.map((n) => (
                      <div className="ic-assist-porbloco-linha" key={n}>
                        <strong>{n}</strong>
                        <input type="number" min="1" max="300" aria-label={`Andares do bloco ${n}`} placeholder={String(r.padrao.andares)} value={r.porBloco?.[n]?.andares ?? ""} onChange={(e) => setPorBloco(n, "andares", e.target.value === "" ? undefined : e.target.value)} />
                        <input type="number" min="1" max="99" aria-label={`Apartamentos por andar do bloco ${n}`} placeholder={String(r.padrao.aptosPorAndar)} value={r.porBloco?.[n]?.aptosPorAndar ?? ""} onChange={(e) => setPorBloco(n, "aptosPorAndar", e.target.value === "" ? undefined : e.target.value)} />
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <p className="ic-assist-exemplo" aria-live="polite">Exemplo — {exemplo}</p>
            </>
          )}

          {atual === "conferir" && final && resumo && (
            <>
              <div className="ic-assist-resumo">
                <div><strong>{resumo.total}</strong><span>{casas ? "casas" : "apartamentos"} na estrutura</span></div>
                <div className="is-verde"><strong>{resumo.criar.length}</strong><span>serão criados</span></div>
                <div><strong>{resumo.manter}</strong><span>já cadastrados, mantidos</span></div>
                <div className={resumo.remover.length ? "is-vermelho" : ""}><strong>{resumo.remover.length}</strong><span>vazios serão removidos</span></div>
              </div>
              {mantidosComDados.length > 0 && <p className="ic-assist-aviso"><AlertTriangle size={16} /><span>{mantidosComDados.length === 1 ? "Este apartamento já tem" : "Estes apartamentos já têm"} moradores ou registros e não {mantidosComDados.length === 1 ? "estava" : "estavam"} no padrão. {mantidosComDados.length === 1 ? "Ele foi mantido" : "Foram mantidos"} na estrutura: <b>{fmt(mantidosComDados)}</b>.</span></p>}
              {preservadas.length>0&&<p className="ic-assist-aviso">Unidades existentes fora do novo padrão serão mantidas: {fmt(preservadas)}.</p>}
              {resumo.remover.length>0&&<p className="ic-assist-aviso" role="status"><AlertTriangle size={16} /><span>{resumo.remover.length} {casas ? "casa(s) vazia(s)" : "apartamento(s) vazio(s)"} fora da nova estrutura {resumo.remover.length===1?"será excluído":"serão excluídos"} ao salvar: {fmt(resumo.remover)}. Unidades com moradores ou registros nunca são excluídas. Dá para desfazer depois.</span></p>}
              <p className="ic-assist-dica"><PencilLine size={15} /><span>Clique em um {casas ? "número" : "apartamento"} para renomear ou remover. Use o botão <b>+</b> para incluir mais um{casas ? "" : " no andar"}.</span></p>
              <PredioVisual estrutura={final} existentes={existentes} editavel casas={casas} onChange={(e) => { setFinal(e); setErro(""); }} />
            </>
          )}
          {erro && <p className="ic-assist-erro" role="alert">{erro}</p>}
          <EscolhaArquivados unidades={arquivados} ocupado={salvando} onEscolher={(acao) => confirmar(acao)} onCancelar={() => setArquivados([])} />
        </div>

        <footer className="ic-assist-rodape">
          {etapa > 1 ? <button type="button" className="ic-assist-secundario" disabled={salvando} onClick={() => { setErro(""); setEtapa(etapa - 1); }}><ChevronLeft size={16} /> {atual === "conferir" ? "Voltar às perguntas" : "Voltar"}</button> : <span />}
          <div className="ic-assist-rodape-direita" style={{flexWrap:"wrap"}}>
          {atual==="padrao"&&<button type="button" disabled={salvando} className="ic-assist-secundario" onClick={adiar}>Numerar depois · salvar rascunho</button>}
            {atual === "conferir" && <button type="button" className="ic-assist-secundario" disabled={salvando} onClick={() => onAjustarManual({ estrutura: final, removeEmpty: false, assistant: r })}><PencilLine size={16} /> Digitar números manualmente</button>}
            {atual !== "conferir"
              ? <button type="button" className="ic-assist-primario" disabled={salvando} onClick={avancar}>Continuar <ChevronRight size={16} /></button>
              : <button type="button" className="ic-assist-primario" disabled={salvando || !resumo?.total || resumo.remover.some((e) => e.hasData)} onClick={confirmar}><Check size={16} /> {salvando ? "Salvando…" : resumo.criar.length ? `Confirmar e criar ${resumo.criar.length} ${casas ? (resumo.criar.length === 1 ? "casa" : "casas") : (resumo.criar.length === 1 ? "apartamento" : "apartamentos")}` : "Confirmar e salvar estrutura"}</button>}
          </div>
        </footer>
      </section>
    </div>,
    document.body
  );
}
