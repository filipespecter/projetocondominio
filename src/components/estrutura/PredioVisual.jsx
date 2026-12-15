import { useState } from "react";
import { Building2, Plus, Lock, X, Check, Trash2 } from "lucide-react";
import {
  SEM_BLOCO, chaveUnidade, situacaoDasUnidades, renomearUnidade, removerUnidade,
  proximoNumeroDoAndar, sugerirAndarNovo, adicionarUnidades,
} from "../../utils/estruturaAndares.js";

const nomeAndar = (f) => (f === 0 ? "Térreo" : f < 0 ? `Subsolo ${Math.abs(f)}` : `${f}º andar`);

/**
 * Desenho do condomínio: cada bloco como um prédio, andares em linhas e apartamentos em quadradinhos.
 * Verde = será criado · cinza = já cadastrado · cadeado = já tem moradores/registros (não pode sair).
 * Com `editavel`, um clique no apartamento permite renomear ou remover, e os "+" adicionam.
 */
export default function PredioVisual({ estrutura, existentes = [], editavel = false, onChange, casas = false }) {
  const [editando, setEditando] = useState(null);
  const [valor, setValor] = useState("");
  const [erro, setErro] = useState("");
  if (!estrutura?.blocks?.length) return null;
  const situacao = situacaoDasUnidades(estrutura, existentes);
  const nomeBloco = (b) => (estrutura.hasBlocks ? b.name : SEM_BLOCO);
  const rotuloBloco = (b) => (estrutura.hasBlocks ? `${casas ? "Quadra" : "Bloco"} ${b.name}` : casas ? "Casas" : "Edifício");

  function abrir(bloco, numero) {
    if (!editavel) return;
    setErro("");
    setEditando({ bloco, numero }); setValor(numero); setErro("");
  }
  function salvarNome() {
    const r = renomearUnidade(estrutura, editando.bloco, editando.numero, valor);
    if (r.erro) return setErro(r.erro);
    onChange?.(r.estrutura); setEditando(null); setErro("");
  }
  function remover() { onChange?.(removerUnidade(estrutura, editando.bloco, editando.numero)); setEditando(null); setErro(""); }
  function maisUm(bloco, andar) {
    const r = adicionarUnidades(estrutura, [{ block: bloco, floor: andar, number: proximoNumeroDoAndar(estrutura, bloco, andar) }]);
    if (r.erro) return setErro(r.erro);
    setErro(""); onChange?.(r.estrutura);
  }
  function maisAndar(bloco) {
    const s = sugerirAndarNovo(estrutura, bloco);
    if (s.erro) return setErro(s.erro);
    const r = adicionarUnidades(estrutura, s.numeros.map((number) => ({ block: bloco, floor: s.andar, number })));
    if (r.erro) return setErro(r.erro);
    setErro(""); onChange?.(r.estrutura);
  }

  return (
    <div className="ic-predio-area">
      {erro && !editando && <p className="ic-assist-erro" role="alert">{erro}</p>}
      <div className="ic-predio-lista">
      {estrutura.blocks.map((b) => {
        const bloco = nomeBloco(b);
        const qtd = b.floors.reduce((s, f) => s + f.numbers.length, 0);
        return (
          <article className="ic-predio" key={bloco}>
            <header><Building2 size={18} /><strong>{rotuloBloco(b)}</strong><span>{qtd} {casas ? (qtd === 1 ? "casa" : "casas") : (qtd === 1 ? "apartamento" : "apartamentos")}</span></header>
            <div className="ic-predio-corpo">
              {[...b.floors].sort((x, y) => y.floor - x.floor).map((f) => (
                <div className="ic-predio-andar" key={f.floor}>
                  {(!casas || f.floor > 0) && <span className="ic-predio-andar-nome">{casas ? `Rua ${f.floor}` : nomeAndar(f.floor)}</span>}
                  <div className="ic-predio-aptos">
                    {[...f.numbers].sort((x, y) => x.localeCompare(y, "pt-BR", { numeric: true })).map((n) => {
                      const sit = situacao.get(chaveUnidade(bloco, n)) || "nova";
                      const ativo = editando && chaveUnidade(editando.bloco, editando.numero) === chaveUnidade(bloco, n);
                      return (
                        <button type="button" key={n} className={`ic-apto ic-apto-${sit}${ativo ? " is-ativo" : ""}`} onClick={() => abrir(bloco, n)} disabled={!editavel}
                          title={sit === "com-dados" ? "Já tem moradores ou registros: será mantido" : sit === "existente" ? "Já cadastrado" : "Será criado"}>
                          {sit === "com-dados" && <Lock size={11} aria-hidden="true" />}{n}
                        </button>
                      );
                    })}
                    {editavel && <button type="button" className="ic-apto ic-apto-mais" onClick={() => maisUm(bloco, f.floor)} aria-label={`Adicionar ${casas ? "casa" : "apartamento"} em ${rotuloBloco(b)}, ${nomeAndar(f.floor)}`}><Plus size={13} /></button>}
                  </div>
                  {editando && editando.bloco === bloco && f.numbers.some((n) => chaveUnidade(bloco, n) === chaveUnidade(editando.bloco, editando.numero)) && (
                    <div className="ic-apto-editor" role="group" aria-label={`Editar ${editando.numero}`}>
                      <label>Número<input autoFocus value={valor} maxLength={12} onChange={(e) => { setValor(e.target.value); setErro(""); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); salvarNome(); } if (e.key === "Escape") { setEditando(null); setErro(""); } }} /></label>
                      <button type="button" className="ic-assist-primario" onClick={salvarNome}><Check size={15} /> Salvar</button>
                      <button type="button" className="ic-assist-perigo" disabled={situacao.get(chaveUnidade(bloco, editando.numero)) === "com-dados"} onClick={remover} title={situacao.get(chaveUnidade(bloco, editando.numero)) === "com-dados" ? "Tem moradores ou registros: não pode ser removido" : "Remover"}><Trash2 size={15} /> Remover</button>
                      <button type="button" className="ic-assist-secundario" onClick={() => { setEditando(null); setErro(""); }}><X size={15} /> Cancelar</button>
                      {situacao.get(chaveUnidade(bloco, editando.numero)) === "com-dados" && <small>Este apartamento já tem moradores ou registros e não pode ser removido.</small>}
                      {erro && <p className="ic-assist-erro" role="alert">{erro}</p>}
                    </div>
                  )}
                </div>
              ))}
            </div>
            {editavel && !casas && <footer><button type="button" className="ic-assist-secundario" onClick={() => maisAndar(bloco)}><Plus size={15} /> Adicionar andar</button></footer>}
          </article>
        );
      })}
      </div>
      <p className="ic-predio-legenda"><span className="ic-apto ic-apto-nova">101</span> será criado <span className="ic-apto ic-apto-existente">101</span> já cadastrado <span className="ic-apto ic-apto-com-dados"><Lock size={11} />101</span> tem moradores ou registros</p>
    </div>
  );
}
