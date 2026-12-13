import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { DoorOpen, Layers3, Building2, X, Check, Plus } from "lucide-react";
import api from "../../Services/api.js";
import { notify } from "../GlobalDialogs.jsx";
import {
  SEM_BLOCO, adicionarUnidades, proximoNumeroDoAndar, sugerirAndarNovo, separarNumeros, unidadesDaEstrutura,
} from "../../utils/estruturaAndares.js";
import "./assistenteEstrutura.css";

const nomeAndar = (f) => (Number(f) === 0 ? "Térreo" : Number(f) < 0 ? `Subsolo ${Math.abs(f)}` : `${f}º andar`);

/**
 * Adição rápida: inclui um apartamento, um andar ou um bloco sem refazer o pré-cadastro.
 * Só adiciona; nada do que já existe é alterado ou removido.
 */
export default function AdicaoRapida({ dados, onFechar, onSalvo }) {
  const base = useMemo(() => ({ hasBlocks: dados.structure.hasBlocks, blocks: dados.structure.blocks.map((b) => ({ name: b.name, floors: b.floors.map((f) => ({ floor: f.floor, numbers: [...f.numbers] })) })) }), [dados]);
  const nomesBlocos = base.blocks.map((b) => (base.hasBlocks ? b.name : SEM_BLOCO));
  const [tipo, setTipo] = useState("APTO");
  const [bloco, setBloco] = useState(nomesBlocos[0]);
  const andaresDoBloco = (nome) => base.blocks.find((b) => (base.hasBlocks ? b.name : SEM_BLOCO) === nome)?.floors.map((f) => f.floor) ?? [];
  const [andar, setAndar] = useState(() => String(andaresDoBloco(nomesBlocos[0])[0] ?? 1));
  const [numero, setNumero] = useState("");
  const [qtdAndar, setQtdAndar] = useState("");
  const [numerosAndar, setNumerosAndar] = useState("");
  const [novoBloco, setNovoBloco] = useState({ nome: "", copiarDe: nomesBlocos[0] ?? "", modo: "COPIAR", andares: 4, aptos: 4, inicio: 1 });
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    const esc = (e) => { if (e.key === "Escape" && !salvando) onFechar(); };
    window.addEventListener("keydown", esc); document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", esc); document.body.style.overflow = ""; };
  }, [onFechar, salvando]);

  // Sugestões automáticas
  useEffect(() => { if (tipo === "APTO") setNumero(proximoNumeroDoAndar(base, bloco, Number(andar))); }, [tipo, bloco, andar, base]);
  useEffect(() => {
    if (tipo !== "ANDAR") return;
    const s = sugerirAndarNovo(base, bloco, qtdAndar === "" ? undefined : qtdAndar);
    if (s.erro) { setErro(s.erro); return; }
    setErro(""); setNumerosAndar(s.numeros.join(", ")); setAndar(String(s.andar));
    if (qtdAndar === "") setQtdAndar(String(s.numeros.length));
  }, [tipo, bloco, qtdAndar, base]);

  const adicoes = useMemo(() => {
    if (tipo === "APTO") return numero.trim() ? [{ block: bloco, floor: andar, number: numero.trim() }] : [];
    if (tipo === "ANDAR") return separarNumeros(numerosAndar).map((n) => ({ block: bloco, floor: andar, number: n }));
    const nome = novoBloco.nome.trim();
    if (!nome) return [];
    if (novoBloco.modo === "COPIAR") {
      const origem = base.blocks.find((b) => b.name === novoBloco.copiarDe);
      if (!origem) return [];
      const prefixoOrigem = String(origem.name).toUpperCase();
      return origem.floors.flatMap((f) => f.numbers.map((n) => ({ block: nome, floor: f.floor, number: n.toUpperCase().startsWith(prefixoOrigem) && /^[A-Za-z0-9]{1,4}$/.test(nome) && /^[A-Za-z]/.test(n) ? nome.toUpperCase() + n.slice(prefixoOrigem.length) : n })));
    }
    const andares = Number(novoBloco.andares), aptos = Number(novoBloco.aptos), inicio = Number(novoBloco.inicio);
    if (!Number.isInteger(andares) || andares < 1 || andares > 300 || !Number.isInteger(aptos) || aptos < 1 || aptos > 99 || inicio + aptos - 1 > 99) return [];
    return Array.from({ length: andares }, (_, i) => i + 1).flatMap((f) => Array.from({ length: aptos }, (_, k) => ({ block: nome, floor: f, number: `${f}${String(inicio + k).padStart(2, "0")}` })));
  }, [tipo, numero, bloco, andar, numerosAndar, novoBloco, base]);

  function validarBloco() {
    const nome = novoBloco.nome.trim();
    if (!nome) return "Informe o nome do novo bloco.";
    if (nome.length > 40) return "O nome do bloco pode ter até 40 caracteres.";
    if (nomesBlocos.some((n) => n.toLowerCase() === nome.toLowerCase())) return `Já existe o bloco ${nome}.`;
    if (novoBloco.modo === "INFORMAR" && !adicoes.length) return "Informe de 1 a 300 andares e de 1 a 99 apartamentos por andar.";
    return null;
  }

  async function confirmar() {
    if (salvando) return;
    setErro("");
    if (tipo === "BLOCO") { const e = validarBloco(); if (e) return setErro(e); }
    if (!adicoes.length) return setErro(tipo === "ANDAR" ? "Informe os apartamentos do novo andar." : "Informe o número do apartamento.");
    const r = adicionarUnidades(base, adicoes);
    if (r.erro) return setErro(r.erro);
    setSalvando(true);
    try {
      const payload = { hasBlocks: r.estrutura.hasBlocks, blocks: r.estrutura.blocks.map((b) => ({ name: r.estrutura.hasBlocks ? b.name : "", floors: b.floors })), generate: true, removeEmpty: false, mode: "QUICK_ADD", onlyCreate: r.adicionadas.map((u) => ({ block: u.block, number: u.number })) };
      const res = await api.put("/v1/apartments/structure", payload);
      notify(`${r.adicionadas.length} apartamento(s) adicionado(s).`, "success");
      onSalvo(res.data);
    } catch (e) { setErro(e?.message || "Não foi possível adicionar."); }
    finally { setSalvando(false); }
  }

  const rotulo = (u) => (base.hasBlocks ? `${u.block} ${u.number}` : u.number);
  const lista = adicoes.map(rotulo);
  const totalAtual = unidadesDaEstrutura(base).length;

  return createPortal(
    <div className="ic-assist-fundo" onMouseDown={(e) => e.target === e.currentTarget && !salvando && onFechar()}>
      <section className="ic-assist ic-rapida" role="dialog" aria-modal="true" aria-labelledby="ic-rapida-titulo">
        <header className="ic-assist-topo">
          <div><span className="ic-assist-sobre">ADIÇÃO RÁPIDA</span><h2 id="ic-rapida-titulo">O que você quer adicionar?</h2></div>
          <button type="button" className="ic-assist-fechar" onClick={onFechar} disabled={salvando} aria-label="Fechar"><X size={20} /></button>
        </header>
        <div className="ic-assist-corpo">
          <div className="ic-rapida-tipos" role="tablist">
            <button type="button" role="tab" aria-selected={tipo === "APTO"} className={tipo === "APTO" ? "is-on" : ""} onClick={() => { setTipo("APTO"); setErro(""); setAndar(String(andaresDoBloco(bloco)[0] ?? 1)); }}><DoorOpen size={18} /> Apartamento</button>
            <button type="button" role="tab" aria-selected={tipo === "ANDAR"} className={tipo === "ANDAR" ? "is-on" : ""} onClick={() => { setTipo("ANDAR"); setErro(""); setQtdAndar(""); }}><Layers3 size={18} /> Andar</button>
            <button type="button" role="tab" aria-selected={tipo === "BLOCO"} className={tipo === "BLOCO" ? "is-on" : ""} onClick={() => { setTipo("BLOCO"); setErro(""); }}><Building2 size={18} /> Bloco</button>
          </div>

          {tipo !== "BLOCO" && base.hasBlocks && (
            <label className="ic-assist-campo"><span>Bloco</span>
              <select value={bloco} onChange={(e) => { setBloco(e.target.value); setAndar(String(andaresDoBloco(e.target.value)[0] ?? 1)); setQtdAndar(""); setErro(""); }}>{nomesBlocos.map((n) => <option key={n} value={n}>{n}</option>)}</select>
            </label>
          )}

          {tipo === "APTO" && (
            <div className="ic-assist-grade">
              <label className="ic-assist-campo"><span>Andar</span>
                <select value={andar} onChange={(e) => { setAndar(e.target.value); setErro(""); }}>{andaresDoBloco(bloco).map((f) => <option key={f} value={String(f)}>{nomeAndar(f)}</option>)}</select>
              </label>
              <label className="ic-assist-campo"><span>Número</span><input value={numero} maxLength={12} onChange={(e) => { setNumero(e.target.value); setErro(""); }} /><small>Sugerimos o próximo número livre. Pode trocar.</small></label>
            </div>
          )}

          {tipo === "ANDAR" && (
            <div className="ic-assist-grade">
              <label className="ic-assist-campo"><span>Novo andar</span><input value={nomeAndar(andar)} readOnly /></label>
              <label className="ic-assist-campo"><span>Quantos apartamentos?</span><input type="number" min="1" max="99" value={qtdAndar} onChange={(e) => setQtdAndar(e.target.value)} /></label>
              <label className="ic-assist-campo ic-assist-largo"><span>Números</span><input value={numerosAndar} onChange={(e) => { setNumerosAndar(e.target.value); setErro(""); }} /><small>Copiamos o padrão do andar de baixo. Pode editar, separando por vírgula.</small></label>
            </div>
          )}

          {tipo === "BLOCO" && (!base.hasBlocks ? (
            <p className="ic-assist-aviso"><span>O condomínio está configurado como um prédio único. Para dividir em blocos, use <b>Refazer com perguntas</b> e escolha "Vários prédios ou blocos".</span></p>
          ) : (
            <div className="ic-assist-grade">
              <label className="ic-assist-campo"><span>Nome do novo bloco</span><input maxLength={40} value={novoBloco.nome} placeholder="Ex.: C" onChange={(e) => { setNovoBloco({ ...novoBloco, nome: e.target.value }); setErro(""); }} /></label>
              <label className="ic-assist-campo"><span>Como montar</span>
                <select value={novoBloco.modo} onChange={(e) => setNovoBloco({ ...novoBloco, modo: e.target.value })}><option value="COPIAR">Igual a um bloco existente</option><option value="INFORMAR">Informar andares e apartamentos</option></select>
              </label>
              {novoBloco.modo === "COPIAR" ? (
                <label className="ic-assist-campo"><span>Copiar do bloco</span><select value={novoBloco.copiarDe} onChange={(e) => setNovoBloco({ ...novoBloco, copiarDe: e.target.value })}>{nomesBlocos.map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
              ) : (<>
                <label className="ic-assist-campo"><span>Andares</span><input type="number" min="1" max="300" value={novoBloco.andares} onChange={(e) => setNovoBloco({ ...novoBloco, andares: e.target.value })} /></label>
                <label className="ic-assist-campo"><span>Apartamentos por andar</span><input type="number" min="1" max="99" value={novoBloco.aptos} onChange={(e) => setNovoBloco({ ...novoBloco, aptos: e.target.value })} /></label>
                <label className="ic-assist-campo"><span>Numeração começa em</span><select value={novoBloco.inicio} onChange={(e) => setNovoBloco({ ...novoBloco, inicio: Number(e.target.value) })}><option value={1}>01 (101, 102…)</option><option value={0}>00 (100, 101…)</option></select></label>
              </>)}
            </div>
          ))}

          {lista.length > 0 && !(tipo === "BLOCO" && !base.hasBlocks) && (
            <div className="ic-rapida-previa" aria-live="polite">
              <strong><Plus size={15} /> {lista.length > 1 ? `Serão adicionados ${lista.length} apartamentos` : "Será adicionado 1 apartamento"}</strong>
              <p>{lista.length > 30 ? `${lista.slice(0, 30).join(", ")} e mais ${lista.length - 30}` : lista.join(", ")}</p>
              <small>A estrutura passa de {totalAtual} para {totalAtual + lista.length} unidades. Nada do que já existe é alterado.</small>
            </div>
          )}
          {erro && <p className="ic-assist-erro" role="alert">{erro}</p>}
        </div>
        <footer className="ic-assist-rodape">
          <button type="button" className="ic-assist-secundario" disabled={salvando} onClick={onFechar}>Cancelar</button>
          <button type="button" className="ic-assist-primario" disabled={salvando || (tipo === "BLOCO" && !base.hasBlocks)} onClick={confirmar}><Check size={16} /> {salvando ? "Adicionando…" : "Confirmar e adicionar"}</button>
        </footer>
      </section>
    </div>,
    document.body
  );
}
