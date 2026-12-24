import { useEffect, useMemo, useRef, useState } from "react";
import packageApi from "../Services/packageApi.js";
import { rotuloUnidade } from "../utils/unidade.js";
import "./RecebimentoLote.css";

/**
 * Recebimento de encomendas em lote (24/12/2026), dentro da aba Encomendas.
 * 1. Leitura: o leitor (modo teclado HID) digita no campo e envia Enter. Só este campo
 *    reage ao Enter; nenhuma tecla é capturada fora dele. Zeros iniciais e letras ficam como lidos.
 * 2. Distribuição: selecionar volumes, pesquisar a unidade e destinar.
 * 3. Revisão: o servidor confere unidades, repetições e conflitos. Nada é gravado e nenhum
 *    morador recebe mensagem antes de "Confirmar".
 * 4. Confirmação única: uma chave por tentativa; em queda de conexão, consulta pela chave antes de reenviar.
 */

export const TIPOS = ["Pacote pequeno", "Pacote médio", "Pacote grande", "Documento", "Caixa", "Outro"];
const MAX_ITENS = 200;
const MAX_CODIGO = 120;

// Mesmas regras do servidor; a validação definitiva é sempre a do servidor.
export function conferirCodigo(bruto) {
  const codigo = String(bruto ?? "").trim();
  if (!codigo) return { erro: "Leitura vazia. Nenhum volume foi adicionado." };
  if (codigo.length > MAX_CODIGO) return { erro: `Código maior que ${MAX_CODIGO} caracteres.` };
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(codigo)) return { erro: "O código contém caracteres de controle." };
  if (/:\/\/|^www\./i.test(codigo)) return { erro: "Endereços de site não são aceitos como código de encomenda." };
  if (!/^[A-Za-z0-9 _\-.:/#+*]+$/.test(codigo)) return { erro: "Formato não aceito. Use letras, números e - _ . : / # + *." };
  return { codigo };
}

const novaChave = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`);
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const situacaoAviso = { PENDING: "aguardando envio", SENT: "aceito pelo provedor", DELIVERED: "entregue", FAILED: "com falha", CANCELED: "cancelado" };

export default function RecebimentoLote({ onClose, onDone }) {
  const [etapa, setEtapa] = useState("leitura");
  const [itens, setItens] = useState([]);
  const [proximo, setProximo] = useState(1);
  const [leitura, setLeitura] = useState("");
  const [aviso, setAviso] = useState(null); // { tipo: "ok"|"erro"|"info", texto }
  const [repetido, setRepetido] = useState(null); // código lido de novo, aguardando decisão
  const [ultima, setUltima] = useState(null);
  const [tipo, setTipo] = useState("");
  const [transportadora, setTransportadora] = useState("");
  const [selecionados, setSelecionados] = useState(() => new Set());
  const [unidades, setUnidades] = useState([]);
  const [busca, setBusca] = useState("");
  const [destino, setDestino] = useState(null);
  const [editando, setEditando] = useState(null); // { seq, valor }
  const [revisao, setRevisao] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [chave, setChave] = useState(null);
  const [incerto, setIncerto] = useState(false);
  const [resultado, setResultado] = useState(null);
  const campoLeitura = useRef(null);
  const campoBusca = useRef(null);

  useEffect(() => {
    let ativo = true;
    packageApi.apartmentsDirectory().then((lista) => { if (ativo) setUnidades((lista ?? []).filter((u) => u.status !== "INACTIVE")); }).catch(() => { if (ativo) setAviso({ tipo: "erro", texto: "Não foi possível carregar as unidades. Atualize a página." }); });
    campoLeitura.current?.focus();
    return () => { ativo = false; };
  }, []);

  // Acompanha o envio dos avisos depois da gravação.
  useEffect(() => {
    if (!resultado?.id || !resultado.noticeSummary?.pending) return undefined;
    let tentativas = 0;
    const timer = setInterval(async () => {
      tentativas += 1;
      try { const atual = await packageApi.batch(resultado.id); setResultado(atual); if (!atual.noticeSummary?.pending || tentativas > 20) clearInterval(timer); } catch { if (tentativas > 20) clearInterval(timer); }
    }, 3000);
    return () => clearInterval(timer);
  }, [resultado?.id, resultado?.noticeSummary?.pending]);

  const porId = useMemo(() => new Map(unidades.map((u) => [u.id, u])), [unidades]);
  const contagem = useMemo(() => {
    const vinculados = itens.filter((i) => i.apartmentId).length;
    return { lidos: itens.length, vinculados, pendentes: itens.length - vinculados };
  }, [itens]);
  const resultadosBusca = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    if (!termo) return [];
    return unidades.filter((u) => `${rotuloUnidade(u)} ${u.number}`.toLowerCase().includes(termo)).slice(0, 12);
  }, [busca, unidades]);
  const bloqueado = incerto || carregando;
  const temFalhas = Boolean(resultado?.notices?.some((n) => n.canRetry && n.status === "FAILED"));

  function alterou() { setChave(null); setRevisao(null); }

  function adicionar(codigo, compartilhado = false) {
    if (itens.length >= MAX_ITENS) { setAviso({ tipo: "erro", texto: `Limite de ${MAX_ITENS} volumes por lote. Confirme este lote e comece outro.` }); return; }
    setItens((atual) => [...atual, { seq: proximo, codigo, apartmentId: null, compartilhado }]);
    setProximo((n) => n + 1);
    setUltima({ seq: proximo, codigo });
    setAviso({ tipo: "ok", texto: `Volume ${proximo} adicionado.` });
    alterou();
  }

  function registrarLeitura() {
    if (bloqueado) return;
    const conferido = conferirCodigo(leitura);
    setLeitura("");
    if (conferido.erro) { setAviso({ tipo: "erro", texto: conferido.erro }); return; }
    const igual = itens.find((i) => i.codigo === conferido.codigo);
    if (igual) { setRepetido({ codigo: conferido.codigo, seq: igual.seq }); setAviso({ tipo: "erro", texto: `Código já lido no volume ${igual.seq}. Nada foi adicionado.` }); return; }
    setRepetido(null);
    adicionar(conferido.codigo);
  }

  function aoTeclar(e) {
    // Enter só neste campo: é o fim da leitura do leitor HID.
    if (e.key === "Enter") { e.preventDefault(); registrarLeitura(); }
  }

  function alternar(seq) {
    setSelecionados((atual) => { const novo = new Set(atual); if (novo.has(seq)) novo.delete(seq); else novo.add(seq); return novo; });
  }

  function selecionarPendentes() { setSelecionados(new Set(itens.filter((i) => !i.apartmentId).map((i) => i.seq))); }
  function selecionarTodos() { setSelecionados(new Set(itens.map((i) => i.seq))); }

  function destinar() {
    if (!destino || !selecionados.size || bloqueado) return;
    setItens((atual) => atual.map((i) => (selecionados.has(i.seq) ? { ...i, apartmentId: destino.id } : i)));
    setAviso({ tipo: "ok", texto: `${plural(selecionados.size, "volume destinado", "volumes destinados")} para ${rotuloUnidade(destino)}.` });
    setSelecionados(new Set());
    setDestino(null);
    setBusca("");
    alterou();
    campoLeitura.current?.focus();
  }

  function remover(seq) {
    if (bloqueado) return;
    setItens((atual) => atual.filter((i) => i.seq !== seq));
    setSelecionados((atual) => { const novo = new Set(atual); novo.delete(seq); return novo; });
    setAviso({ tipo: "info", texto: `Volume ${seq} removido.` });
    alterou();
  }

  function salvarEdicao() {
    if (!editando) return;
    const conferido = conferirCodigo(editando.valor);
    if (conferido.erro) { setAviso({ tipo: "erro", texto: conferido.erro }); return; }
    setItens((atual) => atual.map((i) => (i.seq === editando.seq ? { ...i, codigo: conferido.codigo } : i)));
    setAviso({ tipo: "ok", texto: `Volume ${editando.seq} corrigido.` });
    setEditando(null);
    alterou();
  }

  function marcarCompartilhado(seq, valor) {
    setItens((atual) => atual.map((i) => (i.seq === seq ? { ...i, compartilhado: valor } : i)));
    setChave(null);
    setRevisao((r) => (r ? { ...r, canConfirm: false, desatualizada: true } : r));
  }

  const payload = () => ({
    type: tipo, carrier: transportadora.trim() || null,
    items: itens.map((i) => ({ sequence: i.seq, trackingCode: i.codigo, apartmentId: i.apartmentId, ...(i.compartilhado ? { sharedTracking: true } : {}) })),
  });

  async function revisar() {
    if (!tipo) { setAviso({ tipo: "erro", texto: "Escolha o tipo da encomenda." }); return; }
    if (!itens.length) { setAviso({ tipo: "erro", texto: "Leia ao menos um volume." }); return; }
    setCarregando(true);
    try {
      const dados = await packageApi.validateBatch(payload());
      setRevisao(dados);
      setEtapa("revisao");
      setAviso(dados.canConfirm ? null : { tipo: "erro", texto: "Há volumes sem destino ou com conflito. Corrija antes de confirmar." });
    } catch (e) {
      setAviso({ tipo: "erro", texto: e?.message || "Não foi possível conferir o lote." });
    } finally { setCarregando(false); }
  }

  async function confirmar() {
    if (!revisao?.canConfirm || carregando) return;
    const chaveAtual = chave || novaChave();
    setChave(chaveAtual);
    setCarregando(true);
    try {
      const dados = await packageApi.confirmBatch({ ...payload(), idempotencyKey: chaveAtual });
      setResultado(dados);
      setIncerto(false);
      setEtapa("resultado");
      setAviso({ tipo: "ok", texto: dados.replayed ? "Este lote já estava registrado. Nenhum registro novo foi criado." : "Lote registrado no sistema." });
      onDone?.();
    } catch (e) {
      if (!e?.status) {
        // Resposta perdida: não sabemos se gravou. A lista continua aqui; consultar antes de reenviar.
        setIncerto(true);
        setAviso({ tipo: "erro", texto: "A conexão caiu durante a confirmação. A lista foi mantida. Consulte o resultado antes de tentar de novo." });
      } else {
        setChave(null);
        const porSeq = new Map((e?.details?.items ?? []).map((x) => [x.sequence, x]));
        if (porSeq.size && revisao) setRevisao({ ...revisao, canConfirm: false, items: revisao.items.map((i) => (porSeq.has(i.sequence) ? { ...i, status: porSeq.get(i.sequence).status, issues: porSeq.get(i.sequence).issues.map((x) => ({ ...x, blocking: true })) } : i)) });
        setAviso({ tipo: "erro", texto: e?.message || "Não foi possível confirmar o lote." });
      }
    } finally { setCarregando(false); }
  }

  async function consultar() {
    if (!chave) return;
    setCarregando(true);
    try {
      const dados = await packageApi.batchByKey(chave);
      setResultado(dados);
      setIncerto(false);
      setEtapa("resultado");
      setAviso({ tipo: "ok", texto: "O lote já estava registrado. Nenhum registro novo foi criado." });
      onDone?.();
    } catch (e) {
      if (e?.status === 404) { setIncerto(false); setAviso({ tipo: "info", texto: "O lote não foi gravado. Confira e confirme novamente; nenhum aviso foi enviado." }); }
      else setAviso({ tipo: "erro", texto: "Ainda sem conexão. Tente consultar de novo em instantes." });
    } finally { setCarregando(false); }
  }

  async function reenviarFalhas() {
    if (!resultado?.id) return;
    setCarregando(true);
    try { const dados = await packageApi.retryBatch(resultado.id); setResultado(dados); setAviso({ tipo: "info", texto: "Falhas confirmadas enviadas novamente. Avisos já entregues não se repetem." }); }
    catch (e) { setAviso({ tipo: "erro", texto: e?.message || "Não foi possível reenviar." }); }
    finally { setCarregando(false); }
  }

  function novoLote() {
    setItens([]); setProximo(1); setSelecionados(new Set()); setRevisao(null); setResultado(null); setChave(null); setUltima(null); setRepetido(null); setAviso(null);
    setEtapa("leitura");
    setTimeout(() => campoLeitura.current?.focus(), 0);
  }

  const grupos = useMemo(() => {
    const base = revisao?.items ?? [];
    const mapa = new Map();
    for (const item of base) {
      const k = item.apartmentId || "__sem";
      if (!mapa.has(k)) mapa.set(k, { chave: k, rotulo: item.apartmentId ? (item.apartmentLabel || rotuloUnidade(porId.get(item.apartmentId))) : "Sem destino", itens: [] });
      mapa.get(k).itens.push(item);
    }
    return [...mapa.values()].sort((a, b) => (a.chave === "__sem" ? -1 : b.chave === "__sem" ? 1 : a.rotulo.localeCompare(b.rotulo, "pt-BR", { numeric: true })));
  }, [revisao, porId]);

  return (
    <section className="ic-lote" aria-labelledby="ic-lote-titulo">
      <header className="ic-lote-topo">
        <div>
          <h2 id="ic-lote-titulo">Registrar em lote</h2>
          <p>Leia os volumes, distribua por unidade e confira. Os moradores só recebem aviso depois da confirmação.</p>
        </div>
        <button type="button" className="ic-lote-sec" onClick={onClose} disabled={carregando}>Fechar</button>
      </header>

      <ol className="ic-lote-etapas" aria-label="Etapas">
        <li aria-current={etapa === "leitura" ? "step" : undefined}>1. Leitura e destino</li>
        <li aria-current={etapa === "revisao" ? "step" : undefined}>2. Revisão</li>
        <li aria-current={etapa === "resultado" ? "step" : undefined}>3. Registrado</li>
      </ol>

      <p className={`ic-lote-aviso ${aviso ? `is-${aviso.tipo}` : ""}`} role="status" aria-live="polite">{aviso?.texto || ""}</p>

      {etapa === "leitura" && (
        <>
          <div className="ic-lote-campos">
            <label className="ic-lote-campo">
              <span>Tipo da encomenda *</span>
              <select value={tipo} onChange={(e) => { setTipo(e.target.value); alterou(); }} disabled={bloqueado}>
                <option value="">Escolha</option>
                {TIPOS.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <label className="ic-lote-campo">
              <span>Remetente / transportadora (opcional)</span>
              <input value={transportadora} maxLength={120} onChange={(e) => { setTransportadora(e.target.value); alterou(); }} disabled={bloqueado} />
            </label>
          </div>

          <div className="ic-lote-leitura">
            <label className="ic-lote-campo" htmlFor="ic-lote-codigo">
              <span>Código do volume (leitor ou digitação)</span>
            </label>
            <div className="ic-lote-linha">
              <input id="ic-lote-codigo" ref={campoLeitura} value={leitura} onChange={(e) => setLeitura(e.target.value)} onKeyDown={aoTeclar}
                autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} maxLength={MAX_CODIGO * 2} inputMode="text" disabled={bloqueado}
                aria-describedby="ic-lote-dica" placeholder="Leia a etiqueta ou digite" />
              <button type="button" className="ic-lote-pri" onClick={registrarLeitura} disabled={bloqueado}>Adicionar</button>
            </div>
            <small id="ic-lote-dica">O leitor deve estar no modo teclado (HID) com Enter ao fim da leitura. Se falhar, digite e toque em Adicionar.</small>
            {ultima && <p className="ic-lote-ultima">Última leitura: <strong>#{ultima.seq}</strong> <code>{ultima.codigo}</code></p>}
            {repetido && (
              <div className="ic-lote-repetido">
                <span>O código <code>{repetido.codigo}</code> já está no volume {repetido.seq}.</span>
                <button type="button" className="ic-lote-sec" onClick={() => { adicionar(repetido.codigo, true); setRepetido(null); campoLeitura.current?.focus(); }}>É outro volume do mesmo rastreio</button>
                <button type="button" className="ic-lote-sec" onClick={() => { setRepetido(null); campoLeitura.current?.focus(); }}>Ignorar</button>
              </div>
            )}
          </div>

          <div className="ic-lote-contadores" aria-label="Totais do lote">
            <span><strong>{contagem.lidos}</strong> lidos</span>
            <span className="is-ok"><strong>{contagem.vinculados}</strong> vinculados</span>
            <span className={contagem.pendentes ? "is-pend" : ""}><strong>{contagem.pendentes}</strong> pendentes</span>
          </div>

          {itens.length > 0 && (
            <>
              <div className="ic-lote-destino">
                <label className="ic-lote-campo" htmlFor="ic-lote-busca"><span>Destinar volumes selecionados</span></label>
                <div className="ic-lote-linha">
                  <input id="ic-lote-busca" ref={campoBusca} value={busca} onChange={(e) => { setBusca(e.target.value); setDestino(null); }} placeholder="Pesquisar unidade (ex.: 101 ou A 101)" autoComplete="off" disabled={bloqueado} aria-controls="ic-lote-unidades" />
                  <button type="button" className="ic-lote-pri" onClick={destinar} disabled={!destino || !selecionados.size || bloqueado}>
                    Destinar {selecionados.size || ""}{destino ? ` para ${rotuloUnidade(destino)}` : ""}
                  </button>
                </div>
                {resultadosBusca.length > 0 && (
                  <div id="ic-lote-unidades" className="ic-lote-unidades" role="group" aria-label="Unidades encontradas">
                    {resultadosBusca.map((u) => (
                      <button type="button" key={u.id} className={destino?.id === u.id ? "is-sel" : ""} aria-pressed={destino?.id === u.id} onClick={() => setDestino(u)}>{rotuloUnidade(u)}</button>
                    ))}
                  </div>
                )}
                {busca.trim() && !resultadosBusca.length && <small>Nenhuma unidade encontrada.</small>}
                <div className="ic-lote-selecao">
                  <span>{plural(selecionados.size, "selecionado", "selecionados")}</span>
                  <button type="button" className="ic-lote-link" onClick={selecionarPendentes} disabled={bloqueado}>Selecionar pendentes</button>
                  <button type="button" className="ic-lote-link" onClick={selecionarTodos} disabled={bloqueado}>Selecionar todos</button>
                  <button type="button" className="ic-lote-link" onClick={() => setSelecionados(new Set())} disabled={!selecionados.size}>Limpar seleção</button>
                </div>
              </div>

              <ul className="ic-lote-lista" aria-label="Volumes lidos">
                {itens.map((i) => {
                  const unidade = i.apartmentId ? porId.get(i.apartmentId) : null;
                  return (
                    <li key={i.seq} className={i.apartmentId ? "is-ok" : "is-pend"}>
                      <label className="ic-lote-check">
                        <input type="checkbox" checked={selecionados.has(i.seq)} onChange={() => alternar(i.seq)} disabled={bloqueado} />
                        <span className="ic-lote-seq">#{i.seq}</span>
                      </label>
                      <div className="ic-lote-info">
                        {editando?.seq === i.seq ? (
                          <span className="ic-lote-linha">
                            <input aria-label={`Corrigir código do volume ${i.seq}`} value={editando.valor} onChange={(e) => setEditando({ ...editando, valor: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); salvarEdicao(); } if (e.key === "Escape") setEditando(null); }} autoFocus />
                            <button type="button" className="ic-lote-sec" onClick={salvarEdicao}>Salvar</button>
                          </span>
                        ) : <code>{i.codigo}</code>}
                        <span className="ic-lote-estado">{unidade ? `Vinculado · ${rotuloUnidade(unidade)}` : "Pendente · sem destino"}{i.compartilhado ? " · mesmo rastreio" : ""}</span>
                      </div>
                      <div className="ic-lote-acoes">
                        <button type="button" className="ic-lote-link" onClick={() => setEditando({ seq: i.seq, valor: i.codigo })} disabled={bloqueado} aria-label={`Corrigir volume ${i.seq}`}>Corrigir</button>
                        <button type="button" className="ic-lote-link is-perigo" onClick={() => remover(i.seq)} disabled={bloqueado} aria-label={`Remover volume ${i.seq}`}>Remover</button>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <div className="ic-lote-rodape">
                <span>{plural(itens.length, "volume lido", "volumes lidos")} (ainda não registrados)</span>
                <button type="button" className="ic-lote-pri" onClick={revisar} disabled={bloqueado}>{carregando ? "Conferindo…" : "Revisar lote"}</button>
              </div>
            </>
          )}
        </>
      )}

      {etapa === "revisao" && revisao && (
        <div className="ic-lote-revisao">
          <p className="ic-lote-resumo"><strong>{plural(revisao.summary.total, "volume", "volumes")}</strong> • {plural(revisao.summary.units, "unidade", "unidades")} • {plural(revisao.summary.pending, "pendente", "pendentes")}{revisao.summary.conflicts ? ` • ${plural(revisao.summary.conflicts, "conflito", "conflitos")}` : ""}</p>
          {grupos.map((g) => (
            <div key={g.chave} className={`ic-lote-grupo ${g.chave === "__sem" ? "is-pend" : ""}`}>
              <h3>{g.rotulo} — {plural(g.itens.length, "volume", "volumes")}</h3>
              <ul>
                {g.itens.map((i) => {
                  const bloqueios = i.issues.filter((x) => x.blocking && x.code !== "NO_UNIT");
                  const info = i.issues.filter((x) => !x.blocking);
                  const podeCompartilhar = i.issues.some((x) => ["DUPLICATE_IN_BATCH", "OPEN_CONFLICT"].includes(x.code));
                  const local = itens.find((x) => x.seq === i.sequence);
                  return (
                    <li key={i.sequence} className={i.status === "ERROR" ? "is-erro" : i.status === "PENDING" ? "is-pend" : ""}>
                      <span className="ic-lote-seq">#{i.sequence}</span> <code>{i.trackingCode}</code>
                      <span className="ic-lote-estado">{i.status === "OK" ? "Pronto" : i.status === "PENDING" ? "Sem destino" : "Conflito"}</span>
                      {[...bloqueios, ...info].map((x) => <small key={x.code} className={x.blocking ? "is-erro" : ""}>{x.message}</small>)}
                      {(podeCompartilhar || local?.compartilhado) && (
                        <label className="ic-lote-check">
                          <input type="checkbox" checked={Boolean(local?.compartilhado)} onChange={(e) => marcarCompartilhado(i.sequence, e.target.checked)} />
                          <span>É outro volume do mesmo rastreio</span>
                        </label>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {incerto && (
            <div className="ic-lote-repetido" role="alert">
              <span>Não sabemos se o lote foi gravado. Consulte antes de reenviar.</span>
              <button type="button" className="ic-lote-pri" onClick={consultar} disabled={carregando}>Consultar resultado</button>
            </div>
          )}
          <div className="ic-lote-rodape">
            <button type="button" className="ic-lote-sec" onClick={() => { setEtapa("leitura"); setAviso(null); }} disabled={bloqueado}>Voltar e corrigir</button>
            {revisao.desatualizada && <button type="button" className="ic-lote-sec" onClick={revisar} disabled={bloqueado}>Conferir de novo</button>}
            <button type="button" className="ic-lote-pri" onClick={confirmar} disabled={!revisao.canConfirm || bloqueado}>
              {carregando ? "Gravando…" : `Confirmar ${plural(revisao.summary.total, "encomenda", "encomendas")}`}
            </button>
          </div>
        </div>
      )}

      {etapa === "resultado" && resultado && (
        <div className="ic-lote-resultado">
          <p className="ic-lote-resumo"><strong>Registrado:</strong> {plural(resultado.totalItems, "encomenda", "encomendas")} em {plural(resultado.totalUnits, "unidade", "unidades")}. Cada volume tem o seu código de retirada.</p>
          <ul className="ic-lote-unidades-res">
            {resultado.units.map((u) => <li key={u.apartmentId}>{u.label} — {plural(u.count, "volume", "volumes")}</li>)}
          </ul>
          <h3>Avisos aos moradores</h3>
          <p className="ic-lote-resumo">
            {resultado.noticeSummary.total === 0 ? "Nenhum morador ou contato com WhatsApp ou e-mail válido nestas unidades." : (
              <>{plural(resultado.noticeSummary.sent, "enviado", "enviados")} • {plural(resultado.noticeSummary.pending, "aguardando", "aguardando")} • {plural(resultado.noticeSummary.failed, "falha", "falhas")}{resultado.noticeSummary.uncertain ? ` • ${plural(resultado.noticeSummary.uncertain, "incerto", "incertos")}` : ""}</>
            )}
          </p>
          {resultado.notices.length > 0 && (
            <ul className="ic-lote-avisos">
              {resultado.notices.map((n) => (
                <li key={n.id} className={n.status === "FAILED" ? "is-erro" : ["SENT", "DELIVERED"].includes(n.status) ? "is-ok" : ""}>
                  <span>{n.apartmentLabel} · {n.recipientName}</span>
                  <span>{n.channel === "WHATSAPP" ? "WhatsApp" : "E-mail"}: {n.uncertain ? "resultado incerto — confira no histórico antes de reenviar" : situacaoAviso[n.status] || n.status}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="ic-lote-rodape">
            {temFalhas && <button type="button" className="ic-lote-sec" onClick={reenviarFalhas} disabled={carregando}>Reenviar falhas</button>}
            <button type="button" className="ic-lote-sec" onClick={onClose}>Fechar</button>
            <button type="button" className="ic-lote-pri" onClick={novoLote}>Novo lote</button>
          </div>
        </div>
      )}
    </section>
  );
}
