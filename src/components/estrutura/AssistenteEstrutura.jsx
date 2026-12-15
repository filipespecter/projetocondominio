import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Building, Building2, Home, ChevronLeft, ChevronRight, X, Check, AlertTriangle, PencilLine, Lock, Wand2, Hash } from "lucide-react";
import api from "../../Services/api.js";
import { notify } from "../GlobalDialogs.jsx";
import PredioVisual from "./PredioVisual.jsx";
import {
  respostasPadrao, nomesDosBlocos, montarEstruturaDasRespostas, unidadesDaEstrutura, chaveUnidade, SEM_BLOCO,
  montarNumeracao, sugerirNumeracao, alterarVaga, validarNumeracao, vagasEmBranco, rotulosDoTipo,
} from "../../utils/estruturaAndares.js";
import "./assistenteEstrutura.css";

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
 * Monta blocos/andares e a quantidade de unidades a partir das respostas; o síndico informa
 * os números (nem sempre seguem uma sequência), confere o desenho e confirma.
 * Unidades já cadastradas nunca são removidas nem alteradas.
 */
export default function AssistenteEstrutura({ dados, onFechar, onSalvo, onAjustarManual }) {
  const existentes = useMemo(() => dados?.existingUnits ?? [], [dados]);
  const [r, setR] = useState(() => {
    const salvo = dados?.structure?.assistant;
    const base = respostasPadrao();
    return salvo ? { ...base, ...salvo, blocos: { ...base.blocos, ...(salvo.blocos || {}) }, padrao: { ...base.padrao, ...(salvo.padrao || {}) }, porBloco: salvo.porBloco || {} } : base;
  });
  const [etapa, setEtapa] = useState(1);
  const [erro, setErro] = useState("");
  const [final, setFinal] = useState(null);
  const [grade, setGrade] = useState(null);
  const [avisoNumeros, setAvisoNumeros] = useState(false);
  const [ciente, setCiente] = useState(false);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    const esc = (e) => { if (e.key === "Escape" && !salvando) onFechar(); };
    window.addEventListener("keydown", esc);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", esc); document.body.style.overflow = ""; };
  }, [onFechar, salvando]);

  const casas = r.tipo === "CASAS";
  const comBlocos = r.tipo === "BLOCOS" || (casas && r.quadras);
  const t = rotulosDoTipo(r.tipo);
  const etapas = comBlocos ? ["Tipo", casas ? "Quadras" : "Blocos", "Padrão", "Numeração", "Conferir"] : ["Tipo", "Padrão", "Numeração", "Conferir"];
  const nomeEtapa = (n) => (comBlocos ? ["tipo", "blocos", "padrao", "numeracao", "conferir"] : ["tipo", "padrao", "numeracao", "conferir"])[n - 1];
  const atual = nomeEtapa(etapa);

  const set = (campo, v) => { setR((x) => ({ ...x, [campo]: v })); setErro(""); };
  const setPadrao = (campo, v) => { setR((x) => ({ ...x, padrao: { ...x.padrao, [campo]: v } })); setErro(""); };
  const setBlocos = (campo, v) => { setR((x) => ({ ...x, blocos: { ...x.blocos, [campo]: v } })); setErro(""); };
  const setPorBloco = (nome, campo, v) => { setR((x) => ({ ...x, porBloco: { ...x.porBloco, [nome]: { ...(x.porBloco?.[nome] || {}), [campo]: v } } })); setErro(""); };

  const nomes = comBlocos ? nomesDosBlocos(r.blocos) : { nomes: [] };
  const exemplo = useMemo(() => {
    const m = montarEstruturaDasRespostas({ ...r, mesmoPadrao: true, blocos: { ...r.blocos, quantidade: Math.max(1, Number(r.blocos.quantidade) || 1) } });
    if (m.erro) return m.erro;
    const b = m.blocks[0];
    const andares = b.floors.length, porAndar = b.floors[b.floors.length - 1].numbers.length;
    return `${comBlocos ? `${m.blocks.length} ${casas ? "quadra(s)" : "bloco(s)"} · ` : ""}${andares} ${casas ? (andares === 1 ? "rua" : "ruas") : (andares === 1 ? "andar" : "andares")} com ${porAndar} ${casas ? "casa(s)" : "apartamento(s)"} em cada · total ${m.total} ${t.unidades}. Os números você informa no próximo passo.`;
  }, [r, comBlocos, casas]);

  function avancar() {
    setErro("");
    if (atual === "blocos" && nomes.erro) return setErro(nomes.erro);
    if (atual === "padrao") {
      const m = montarEstruturaDasRespostas(r);
      if (m.erro) return setErro(m.erro);
      const g = montarNumeracao(m, existentes);
      if (g.erro) return setErro(g.erro);
      setGrade(g); setFinal(null); setCiente(false); setAvisoNumeros(true);
    }
    if (atual === "numeracao") {
      const v = validarNumeracao(grade, r.tipo);
      if (v.erro) return setErro(v.erro);
      setFinal(v.estrutura); setCiente(false);
    }
    setEtapa((e) => Math.min(e + 1, etapas.length));
  }

  const resumo = useMemo(() => {
    if (!final) return null;
    const naFinal = new Set(unidadesDaEstrutura(final).map((u) => chaveUnidade(u.block, u.number)));
    const chaveEx = (e) => chaveUnidade(final.hasBlocks ? e.block : SEM_BLOCO, e.number);
    const existentesSet = new Set(existentes.map(chaveEx));
    const criar = unidadesDaEstrutura(final).filter((u) => !existentesSet.has(chaveUnidade(u.block, u.number)));
    const fora = grade?.fora ?? [];
    return { total: naFinal.size, criar, manter: existentes.length, comDados: fora.filter((e) => e.hasData), vazios: fora.filter((e) => !e.hasData) };
  }, [final, existentes, grade]);

  async function confirmar() {
    if (salvando || !final) return;
    if (!resumo.total) return setErro("A estrutura ficou sem nenhum apartamento.");
    if (resumo.vazios.length && !ciente) return setErro("Marque “Estou ciente” para manter os apartamentos vazios fora do novo padrão.");
    setSalvando(true); setErro("");
    try {
      const payload = { hasBlocks: final.hasBlocks, blocks: final.blocks.map((b) => ({ name: final.hasBlocks ? b.name : "", floors: b.floors })), generate: true, removeEmpty: false, mode: "ASSISTANT", assistant: r };
      const res = await api.put("/v1/apartments/structure", payload);
      const s = res.data?.summary;
      notify(`Estrutura salva: ${s?.created ?? resumo.criar.length} ${t.unidade}(s) criado(s)${s?.restored ? `, ${s.restored} reativado(s)` : ""}.`, "success");
      onSalvo(res.data);
    } catch (e) { setErro(e?.message || "Não foi possível salvar a estrutura."); }
    finally { setSalvando(false); }
  }

  const fmt = (lista) => { const n = lista.map((u) => (u.block && u.block !== SEM_BLOCO ? `${u.block} ${u.number}` : u.number)); return n.length > 12 ? `${n.slice(0, 12).join(", ")} e mais ${n.length - 12}` : n.join(", "); };

  return createPortal(
    <div className="ic-assist-fundo" onMouseDown={(e) => e.target === e.currentTarget && !salvando && onFechar()}>
      <section className={`ic-assist${atual === "conferir" || atual === "numeracao" ? " is-largo" : ""}`} role="dialog" aria-modal="true" aria-labelledby="ic-assist-titulo">
        <header className="ic-assist-topo">
          <div><span className="ic-assist-sobre">PRÉ-CADASTRO DA ESTRUTURA</span><h2 id="ic-assist-titulo">{atual === "conferir" ? "Confira como ficou" : atual === "numeracao" ? `Informe os números ${casas ? "das casas" : "dos apartamentos"}` : "Conte como é o condomínio"}</h2></div>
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
                  <>
                    <Campo rotulo={comBlocos ? "Quantas ruas em cada quadra?" : "Quantas ruas?"}><input type="number" min="1" max="300" value={r.padrao.ruas ?? 1} onChange={(e) => setPadrao("ruas", e.target.value)} /></Campo>
                    <Campo rotulo="Quantas casas em cada rua?"><input type="number" min="1" max="2000" value={r.padrao.casas} onChange={(e) => setPadrao("casas", e.target.value)} /></Campo>
                  </>
                ) : (
                  <>
                    <Campo rotulo={comBlocos && !r.mesmoPadrao ? "Andares (padrão)" : "Quantos andares com apartamentos?"} ajuda="Sem contar o térreo."><input type="number" min="1" max="300" value={r.padrao.andares} onChange={(e) => setPadrao("andares", e.target.value)} /></Campo>
                    <Campo rotulo={comBlocos && !r.mesmoPadrao ? "Apartamentos por andar (padrão)" : "Quantos apartamentos por andar?"}><input type="number" min="1" max="99" value={r.padrao.aptosPorAndar} onChange={(e) => setPadrao("aptosPorAndar", e.target.value)} /></Campo>
                  </>
                )}
                <Campo rotulo="Sugestão de numeração começa em" ajuda="Usada só se você pedir a sugestão no próximo passo.">
                  <select value={r.padrao.inicio} onChange={(e) => setPadrao("inicio", Number(e.target.value))}>
                    {casas ? <><option value={1}>1 (casas 1, 2, 3…)</option><option value={0}>0 (casas 0, 1, 2…)</option></> : <><option value={1}>01 (101, 102…)</option><option value={0}>00 (100, 101…)</option></>}
                  </select>
                </Campo>
              </div>
              {!casas && <div className="ic-assist-linha"><span>O térreo tem apartamentos?</span><SimNao nome="Térreo" valor={r.padrao.terreo} onChange={(v) => setPadrao("terreo", v)} /></div>}
              {comBlocos && <div className="ic-assist-linha"><span>Na sugestão, colocar o nome {casas ? "da quadra" : "do bloco"} no número? (ex.: {casas ? "A1, A2" : "A101, A102"})</span><SimNao nome="Nome no número" valor={r.padrao.letraNoNumero} onChange={(v) => setPadrao("letraNoNumero", v)} /></div>}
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

          {atual === "numeracao" && grade && (
            <>
              {avisoNumeros && (
                <div className="ic-assist-popup" role="alertdialog" aria-labelledby="ic-assist-popup-titulo">
                  <Hash size={22} />
                  <div>
                    <strong id="ic-assist-popup-titulo">Estrutura montada! Continue a configuração.</strong>
                    <p>Agora informe o número de cada {t.unidade} gerad{t.o}. O mesmo número pode se repetir em {casas ? "quadras" : "blocos"} diferentes, mas não {t.noBloco}.{grade.blocks.some((b) => b.floors.some((f) => f.vagas.some((v) => v.fixo))) ? ` ${casas ? "As" : "Os"} ${t.unidades} já cadastrad${t.o}s aparecem com cadeado e não mudam.` : ""}</p>
                  </div>
                  <button type="button" className="ic-assist-primario" onClick={() => setAvisoNumeros(false)}>Entendi</button>
                </div>
              )}
              <div className="ic-assist-numeracao-topo">
                <span><b>{vagasEmBranco(grade)}</b> {vagasEmBranco(grade) === 1 ? "número em branco" : "números em branco"}</span>
                <button type="button" className="ic-assist-secundario" onClick={() => { setGrade(sugerirNumeracao(grade)); setErro(""); }}><Wand2 size={15} /> Preencher em branco com a sugestão</button>
              </div>
              <div className="ic-assist-numeracao">
                {grade.blocks.map((b, bi) => (
                  <article className="ic-assist-num-bloco" key={b.name || "unico"}>
                    <header><Building2 size={17} /><strong>{grade.hasBlocks ? `${t.bloco} ${b.name}` : casas ? "Casas" : "Edifício"}</strong></header>
                    {b.floors.map((f, fi) => (
                      <div className="ic-assist-num-andar" key={f.floor}>
                        <span className="ic-assist-num-nome">{t.nomeAndar(f.floor)}</span>
                        <div className="ic-assist-num-vagas">
                          {f.vagas.map((v, vi) => (
                            <label key={vi} className={`ic-assist-vaga${v.fixo ? " is-fixa" : ""}${!String(v.valor).trim() ? " is-vazia" : ""}`} title={v.fixo ? "Já cadastrado: não muda" : undefined}>
                              {v.fixo && <Lock size={11} aria-hidden="true" />}
                              <input value={v.valor} readOnly={v.fixo} maxLength={12} placeholder="nº"
                                aria-label={`${grade.hasBlocks ? `${t.bloco} ${b.name}, ` : ""}${t.nomeAndar(f.floor)}, ${t.unidade} ${vi + 1}`}
                                onChange={(e) => { setGrade(alterarVaga(grade, bi, fi, vi, e.target.value)); setErro(""); }} />
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}
                  </article>
                ))}
              </div>
              {grade.fora.length > 0 && <p className="ic-assist-aviso"><AlertTriangle size={16} /><span>{grade.fora.length === 1 ? "Este cadastro não está" : "Estes cadastros não estão"} no novo padrão e {grade.fora.length === 1 ? "continua" : "continuam"} como {grade.fora.length === 1 ? "está" : "estão"}: <b>{fmt(grade.fora)}</b>.</span></p>}
            </>
          )}

          {atual === "conferir" && final && resumo && (
            <>
              <div className="ic-assist-resumo">
                <div><strong>{resumo.total}</strong><span>{t.unidades} na estrutura</span></div>
                <div className="is-verde"><strong>{resumo.criar.length}</strong><span>serão criad{t.o}s</span></div>
                <div><strong>{resumo.manter}</strong><span>já cadastrad{t.o}s, mantid{t.o}s</span></div>
                <div className={resumo.vazios.length ? "is-amarelo" : ""}><strong>{resumo.vazios.length}</strong><span>vazi{t.o}s fora do padrão</span></div>
              </div>
              {resumo.comDados.length > 0 && <p className="ic-assist-aviso"><AlertTriangle size={16} /><span>{resumo.comDados.length === 1 ? "Este cadastro já tem" : "Estes cadastros já têm"} moradores ou registros e não {resumo.comDados.length === 1 ? "está" : "estão"} no novo padrão. {resumo.comDados.length === 1 ? "Continua" : "Continuam"} como {resumo.comDados.length === 1 ? "está" : "estão"}: <b>{fmt(resumo.comDados)}</b>.</span></p>}
              {resumo.vazios.length > 0 && (
                <div className="ic-assist-remover">
                  <p><b>{resumo.vazios.length === 1 ? "Este cadastro está vazio" : "Estes cadastros estão vazios"} (sem moradores nem registros) e fora do novo padrão:</b> {fmt(resumo.vazios)}. Nada será removido.</p>
                  <label className="ic-assist-check"><input type="checkbox" checked={ciente} onChange={(e) => { setCiente(e.target.checked); setErro(""); }} /> Estou ciente: {resumo.vazios.length === 1 ? "esse cadastro está" : "esses cadastros estão"} em desuso no momento e {resumo.vazios.length === 1 ? "permanece" : "permanecem"} assim.</label>
                </div>
              )}
              <PredioVisual estrutura={final} existentes={existentes} casas={casas} />
            </>
          )}
          {erro && <p className="ic-assist-erro" role="alert">{erro}</p>}
        </div>

        <footer className="ic-assist-rodape">
          {etapa > 1 ? <button type="button" className="ic-assist-secundario" disabled={salvando} onClick={() => { setErro(""); setEtapa(etapa - 1); }}><ChevronLeft size={16} /> {atual === "numeracao" ? "Voltar às perguntas" : "Voltar"}</button> : <span />}
          <div className="ic-assist-rodape-direita">
            {atual === "conferir" && <button type="button" className="ic-assist-secundario" disabled={salvando} onClick={() => onAjustarManual({ estrutura: final, assistant: r })}><PencilLine size={16} /> Ajustar no formulário</button>}
            {atual !== "conferir"
              ? <button type="button" className="ic-assist-primario" onClick={avancar}>Continuar <ChevronRight size={16} /></button>
              : <button type="button" className="ic-assist-primario" disabled={salvando || !resumo?.total || (resumo.vazios.length > 0 && !ciente)} onClick={confirmar}><Check size={16} /> {salvando ? "Salvando…" : resumo.criar.length ? `Confirmar e criar ${resumo.criar.length} ${casas ? (resumo.criar.length === 1 ? "casa" : "casas") : (resumo.criar.length === 1 ? "apartamento" : "apartamentos")}` : "Confirmar e salvar estrutura"}</button>}
          </div>
        </footer>
      </section>
    </div>,
    document.body
  );
}
