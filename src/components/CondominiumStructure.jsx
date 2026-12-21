import { Building2, Layers3, DoorOpen, ShieldCheck, Plus, ChevronRight, Check, X, Trash2, Wand2, Sparkles, Undo2, PencilLine } from "lucide-react";
import AssistenteEstrutura from "./estrutura/AssistenteEstrutura.jsx";
import AdicaoRapida from "./estrutura/AdicaoRapida.jsx";
import { confirmDialog, notify } from "./GlobalDialogs.jsx";
import "./estrutura/assistenteEstrutura.css";
import "./CondominiumStructure.css";
import "./OperationalReview.css";
import EscolhaArquivados from "./estrutura/EscolhaArquivados.jsx";
import {useEffect,useRef,useState} from "react";
import api from "../Services/api.js";
import { separarNumeros, juntarAndares, gerarAndares, rotulosDoTipo } from "../utils/estruturaAndares.js";
function PreencherAndares({onFill}){
 const [cfg,setCfg]=useState({de:1,ate:4,porAndar:4,inicio:1}),[aberto,setAberto]=useState(false),[erro,setErro]=useState("");
 const set=(k,v)=>{setCfg(c=>({...c,[k]:v}));setErro("");};
 const exemplo=gerarAndares({...cfg,ate:cfg.de});
 if(!aberto)return <button type="button" className="ic-structure-secondary ic-structure-fill-toggle" onClick={()=>setAberto(true)}><Wand2 size={17}/> Preencher andares automaticamente</button>;
 return <div className="ic-structure-fill" role="group" aria-label="Preencher andares automaticamente">
  <div className="ic-structure-fill-grid">
   <label className="ic-structure-field">Do andar<input type="number" min="-10" max="300" value={cfg.de} onChange={e=>set("de",e.target.value)}/></label>
   <label className="ic-structure-field">Até o andar<input type="number" min="-10" max="300" value={cfg.ate} onChange={e=>set("ate",e.target.value)}/></label>
   <label className="ic-structure-field">Apartamentos por andar<input type="number" min="1" max="99" value={cfg.porAndar} onChange={e=>set("porAndar",e.target.value)}/></label>
   <label className="ic-structure-field">Numeração começa em<select value={cfg.inicio} onChange={e=>set("inicio",e.target.value)}><option value={1}>01 (ex.: 101, 102…)</option><option value={0}>00 (ex.: 100, 101…)</option></select></label>
  </div>
  <p className="ic-structure-fill-example">{exemplo.erro?exemplo.erro:<>Exemplo do andar {cfg.de}: <b>{exemplo.floors?.[0]?.text}</b>. Depois você pode editar qualquer número.</>}</p>
  {erro&&<p className="ic-structure-error" role="alert">{erro}</p>}
  <div className="ic-structure-block-actions"><button type="button" className="ic-structure-primary" onClick={()=>{const r=gerarAndares(cfg);if(r.erro)return setErro(r.erro);onFill(r.floors);setAberto(false);}}><Check size={17}/> Preencher andares</button><button type="button" className="ic-structure-secondary" onClick={()=>setAberto(false)}>Cancelar</button></div>
 </div>;
}
export default function CondominiumStructure({onChange,requestOpen=0,versaoLista=0}){
 const [novo,setNovo]=useState(false);
 const [data,setData]=useState(null),[open,setOpen]=useState(false),[blocks,setBlocks]=useState([{name:"",floors:[{floor:0,text:""}]}]),[hasBlocks,setHasBlocks]=useState(false),[preview,setPreview]=useState(false),[generate,setGenerate]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[assistente,setAssistente]=useState(false),[rapida,setRapida]=useState(false),[origem,setOrigem]=useState({mode:"MANUAL"}),[excluirVazios,setExcluirVazios]=useState(false),[arquivados,setArquivados]=useState([]);
 // Monta o editor a partir do que está salvo: a estrutura, ou os apartamentos já cadastrados, ou vazio.
 const editorDe=d=>{if(d?.structure)return{hb:d.structure.hasBlocks,bl:d.structure.blocks.map(b=>({...b,floors:b.floors.map(f=>({...f,text:f.numbers.join(", ")}))}))};if(d?.existingUnits?.length){const grouped=new Map();for(const u of d.existingUnits){if(!grouped.has(u.block))grouped.set(u.block,new Map());const floors=grouped.get(u.block);floors.set(u.floor,[...(floors.get(u.floor)||[]),u.number]);}return{hb:[...grouped.keys()].some(b=>b!=="Sem bloco"),bl:[...grouped].map(([name,floors])=>({name,floors:[...floors].sort(([a],[b])=>a-b).map(([floor,numbers])=>({floor,text:numbers.join(", ")}))}))};}return{hb:false,bl:[{name:"",floors:[{floor:1,text:""}]}]};};
 const carregarEditor=d=>{const e=editorDe(d);setHasBlocks(e.hb);setBlocks(e.bl);};
 const aplicarDados=d=>{setData(d);carregarEditor(d);setPreview(false);setGenerate(false);setExcluirVazios(false);setOrigem({mode:"MANUAL"});onChange?.(d);};
 useEffect(()=>{api.get("/v1/apartments/structure").then(r=>{setData(r.data);onChange?.(r.data);carregarEditor(r.data);}).catch(e=>setError(e.message));},[]);
 // Busca de novo o que está salvo (ex.: apartamento excluído pela lista), sem precisar recarregar a página.
 // Com o editor aberto, mantém o que está sendo digitado e só atualiza os apartamentos já cadastrados.
 const abertoRef=useRef(open);useEffect(()=>{abertoRef.current=open;},[open]);
 async function recarregarDados(){try{const r=await api.get("/v1/apartments/structure");setData(r.data);if(!abertoRef.current)carregarEditor(r.data);return r.data;}catch(e){setError(e.message);return null;}}
 const primeiraVersao=useRef(true);
 useEffect(()=>{if(primeiraVersao.current){primeiraVersao.current=false;return;}recarregarDados();},[versaoLista]);
 async function abrirEditor(){const d=await recarregarDados();if(d)carregarEditor(d);setPreview(false);setOpen(true);}
 useEffect(()=>{if(requestOpen){if(data&&!data.structure)setAssistente(true);else setOpen(true);document.getElementById("ic-condominium-structure")?.scrollIntoView({behavior:"smooth",block:"start"});}},[requestOpen]);
 const t=rotulosDoTipo(origem.assistant?.tipo??data?.structure?.assistant?.tipo);
 const payload={hasBlocks,generate,removeEmpty:excluirVazios,mode:origem.mode,...(origem.assistant?{assistant:origem.assistant}:{}),blocks:blocks.map(b=>({name:b.name,floors:juntarAndares(b.floors.map(f=>({floor:Number(f.floor),numbers:separarNumeros(f.text)})))}))};
 const total=payload.blocks.reduce((n,b)=>n+b.floors.reduce((x,f)=>x+f.numbers.length,0),0);
 // Apartamentos já cadastrados que ficaram fora da estrutura: os vazios podem ser excluídos junto.
 const chaveApto=(bloco,numero)=>`${String(bloco??"").trim().toLowerCase()}|${String(numero??"").trim().toLowerCase()}`;
 const naEstrutura=new Set(payload.blocks.flatMap(b=>b.floors.flatMap(f=>f.numbers.map(n=>chaveApto(hasBlocks?b.name:"Sem bloco",n)))));
 const fora=(data?.existingUnits||[]).filter(u=>!naEstrutura.has(chaveApto(u.block,u.number)));
 const foraComDados=fora.filter(u=>u.hasData),foraVazios=fora.filter(u=>!u.hasData);
 const nomeApto=u=>u.block&&u.block!=="Sem bloco"?`${u.block} ${u.number}`:u.number;
 const listaAptos=l=>l.length>10?`${l.slice(0,10).map(nomeApto).join(", ")} e mais ${l.length-10}`:l.map(nomeApto).join(", ");
 async function excluirTudo(){if(busy)return;if(!await confirmDialog(`Excluir os ${foraVazios.length} apartamento(s) vazio(s) e limpar a estrutura? Só saem apartamentos sem moradores nem registros. Dá para desfazer depois.`,{title:"Excluir apartamentos e limpar estrutura",confirmText:"Excluir tudo",cancelText:"Voltar"}))return;setBusy(true);setError("");try{const r=await api.delete("/v1/apartments/structure?removeEmpty=1");aplicarDados(r.data);setBlocks([{name:"",floors:[{floor:1,text:""}]}]);setHasBlocks(false);setOpen(false);setExcluirVazios(false);notify(`Estrutura limpa e ${foraVazios.length} apartamento(s) vazio(s) excluído(s).`,"success");}catch(e){setError(e.message);}finally{setBusy(false);}}
 const change=(i,b)=>{setBlocks(old=>old.map((x,j)=>i===j?b:x));setPreview(false);};
 // Fechar a configuração descarta o que não foi salvo: ao abrir de novo, volta a estrutura salva.
 const assinatura=(hb,bl)=>JSON.stringify({hb:Boolean(hb),b:(bl||[]).map(b=>({n:hb?String(b.name||"").trim():"",f:(b.floors||[]).filter(f=>f.numbers.length).map(f=>[Number(f.floor),f.numbers.map(String)])}))});
 const blocosDoEditor=bl=>bl.map(b=>({name:b.name,floors:juntarAndares(b.floors.map(f=>({floor:Number(f.floor),numbers:separarNumeros(f.text)})))}));
 const salvoAssinatura=(()=>{const e=editorDe(data);return assinatura(e.hb,blocosDoEditor(e.bl));})();
 const alterado=open&&assinatura(hasBlocks,payload.blocks)!==salvoAssinatura;
 async function fecharEditor(){if(busy)return;if(alterado&&!await confirmDialog("Fechar e descartar as alterações que ainda não foram salvas? Ao abrir de novo, aparece a estrutura salva.",{title:"Descartar alterações",confirmText:"Descartar",cancelText:"Continuar editando"}))return;carregarEditor(data);setPreview(false);setExcluirVazios(false);setArquivados([]);setError("");setGenerate(false);setOrigem({mode:"MANUAL"});setOpen(false);}
 async function limpar(){if(busy)return;if(!await confirmDialog("Limpar a estrutura salva? Os blocos, andares e números previstos serão apagados para você configurar de novo. Nenhum apartamento é alterado, e dá para desfazer depois.",{title:"Limpar estrutura salva",confirmText:"Limpar estrutura",cancelText:"Voltar"}))return;setBusy(true);setError("");try{const r=await api.delete("/v1/apartments/structure");aplicarDados(r.data);setBlocks([{name:"",floors:[{floor:1,text:""}]}]);setHasBlocks(false);setOpen(false);notify("Estrutura limpa. Configure de novo quando quiser.","success");}catch(e){setError(e.message);}finally{setBusy(false);}}
 const podeLimpar=Boolean((data?.structure||data?.draft)&&!(data?.metrics?.registered>0));
 async function desfazer(){if(busy||!data?.lastChange)return;const lc=data.lastChange;if(!await confirmDialog(`Desfazer a última configuração da estrutura? ${lc.created} apartamento(s) criado(s) nela serão removidos e ${lc.removed} apartamento(s) removido(s) voltarão. Só funciona se ninguém cadastrou nada nos apartamentos novos.`,{title:"Desfazer configuração",confirmText:"Desfazer",cancelText:"Voltar"}))return;setBusy(true);setError("");try{const r=await api.post("/v1/apartments/structure/undo",{});aplicarDados(r.data);notify("Última configuração desfeita.","success");}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function save(acaoArquivados){const acao=typeof acaoArquivados==="string"?acaoArquivados:undefined;if(busy)return;setBusy(true);setError("");setArquivados([]);try{const r=await api.put("/v1/apartments/structure",acao?{...payload,archivedAction:acao}:payload);const s=r.data?.summary;aplicarDados(r.data);setOpen(false);if(s&&(s.created||s.removed||s.restored))notify(`Estrutura salva: ${s.created} criado(s)${s.restored?`, ${s.restored} reativado(s)`:""}${s.removed?`, ${s.removed} removido(s)`:""}.`,"success");}catch(e){if(e?.details?.code==="ARCHIVED_WITH_HISTORY")setArquivados(e.details.units??[]);else setError(e.message);}finally{setBusy(false);}}
 async function conferir(){await recarregarDados();
  setError("");
  for(const b of payload.blocks){const nome=hasBlocks?(b.name?`bloco ${b.name}`:"um dos blocos"):"edifício";
   if(b.floors.some(f=>!Number.isInteger(f.floor)))return setError(`Informe o número de todos os andares no ${nome}.`);
   const vazio=b.floors.find(f=>!f.numbers.length);if(vazio)return setError(`O andar ${vazio.floor} do ${nome} está sem apartamentos. Preencha ou remova a linha.`);
   const invalido=b.floors.flatMap(f=>f.numbers).find(n=>!/^[0-9A-Za-z-]{1,12}$/.test(n));if(invalido)return setError(`"${invalido}" não é um número de apartamento válido. Use só letras, números ou hífen.`);
   const vistos=new Map();for(const f of b.floors)for(const n of f.numbers){const k=n.toLowerCase();if(vistos.has(k))return setError(`O apartamento ${n} aparece no andar ${vistos.get(k)} e no andar ${f.floor} do ${nome}. Cada número só pode existir uma vez.`);vistos.set(k,f.floor);}
  }
  setPreview(true);
 }
 const floorCount=payload.blocks.reduce((n,b)=>n+b.floors.length,0);
 return (
  <section id="ic-condominium-structure" className="ic-structure ic-structure-final">
   <header className="ic-structure-heading">
    <span className="ic-structure-brand"><Building2 size={28}/></span>
    <div><span className="ic-structure-eyebrow">GESTÃO DE UNIDADES</span><h2>Estrutura do condomínio</h2><p>Defina blocos, andares e apartamentos para acompanhar a ocupação real.</p></div>
    {(open||data?.structure)&&<button type="button" className={open?"ic-structure-secondary":"ic-structure-primary"} aria-expanded={open} onClick={()=>open?fecharEditor():abrirEditor()}>{open?<><X size={17}/> Fechar configuração</>:<><PencilLine size={18}/> {data?.structure?"Editar manualmente":"Preencher manualmente"}</>}</button>}
   </header>
   <div className="ic-structure-status"><ShieldCheck size={18}/><span>{data?.metrics.total?`${data.metrics.registered} de ${data.metrics.total} unidades cadastradas · ${data.metrics.registrationPercent.toFixed(1)}% de cadastro concluído · ${data.metrics.occupied} unidades com ocupação confirmada.`:"Seus apartamentos e moradores existentes serão preservados. A capacidade será calculada pela estrutura que você informar."}</span></div>
   {!open&&data&&!data.structure&&<div className="ic-estrutura-entrada"><button type="button" className="is-recomendado" onClick={()=>{setNovo(false);setAssistente(true)}}><em>RECOMENDADO</em><Sparkles size={24}/><strong>Montar com perguntas</strong><small>Responda se tem blocos, quantos andares e apartamentos por andar. O sistema monta tudo e mostra o desenho para você conferir.</small></button><button type="button" onClick={abrirEditor}><PencilLine size={24}/><strong>Preencher manualmente</strong><small>Digite andar por andar os números dos apartamentos.</small></button></div>}
   {!open&&data?.structure&&<div className="ic-estrutura-acoes"><button type="button" className="ic-structure-secondary" onClick={()=>{setNovo(false);setAssistente(true)}}><Sparkles size={17}/> Editar respostas</button><button type="button" className="ic-structure-secondary" onClick={()=>{setNovo(true);setAssistente(true)}}>Refazer do zero</button><button type="button" className="ic-structure-secondary" onClick={()=>setRapida(true)}><Plus size={17}/> Adição rápida</button>{data?.draft&&<button type="button" className="ic-structure-secondary" onClick={()=>{setNovo("draft");setAssistente(true)}}>Retomar rascunho · {data.draft.total} unidades a numerar</button>}{podeLimpar&&<button type="button" className="ic-structure-secondary" disabled={busy} onClick={limpar}><Trash2 size={16}/> Limpar estrutura salva</button>}</div>}
   {!open&&data?.lastChange&&<div className="ic-estrutura-desfazer"><span>Última configuração em {new Date(data.lastChange.at).toLocaleString("pt-BR")}{data.lastChange.userName?` por ${data.lastChange.userName}`:""}: {data.lastChange.mode==="CLEAR"?"estrutura salva limpa.":`${data.lastChange.created} criado(s), ${data.lastChange.removed} removido(s).`}</span><button type="button" className="ic-structure-secondary" disabled={busy} onClick={desfazer}><Undo2 size={16}/> Desfazer última configuração</button></div>}
   {!open&&!data?.structure&&(podeLimpar||data?.draft)&&<div className="ic-estrutura-acoes">{data?.draft&&<button type="button" className="ic-structure-secondary" onClick={()=>{setNovo("draft");setAssistente(true)}}>Retomar rascunho · {data.draft.total} unidades a numerar</button>}{podeLimpar&&<button type="button" className="ic-structure-secondary" disabled={busy} onClick={limpar}><Trash2 size={16}/> Limpar estrutura salva</button>}</div>}
   {open&&podeLimpar&&<div className="ic-estrutura-acoes"><button type="button" className="ic-structure-secondary" disabled={busy} onClick={limpar}><Trash2 size={16}/> Limpar estrutura salva</button></div>}
   {assistente&&data&&<AssistenteEstrutura dados={data} modoInicial={novo} onFechar={()=>setAssistente(false)} onSalvo={d=>{setAssistente(false);aplicarDados(d);setOpen(false);}} onAjustarManual={({estrutura,assistant})=>{setAssistente(false);setHasBlocks(estrutura.hasBlocks);setBlocks(estrutura.blocks.map(b=>({name:estrutura.hasBlocks?b.name:"",floors:b.floors.map(f=>({floor:f.floor,numbers:f.numbers,text:f.numbers.join(", ")}))})));setGenerate(true);setOrigem({mode:"ASSISTANT",assistant});setPreview(false);setOpen(true);}}/>}
   {rapida&&data?.structure&&<AdicaoRapida dados={data} onFechar={()=>setRapida(false)} onSalvo={d=>{setRapida(false);aplicarDados(d);}}/>}
   {error&&<p className="ic-structure-error" role="alert">{error}</p>}
   <EscolhaArquivados unidades={arquivados} ocupado={busy} onEscolher={acao=>save(acao)} onCancelar={()=>setArquivados([])}/>
   {open&&<>
    <nav className="ic-structure-steps" aria-label="Etapas da estrutura"><span className={!preview?"is-current":"is-done"}><b>{preview?<Check size={15}/>:"1"}</b> Definir estrutura</span><i/><span className={preview?"is-current":""}><b>2</b> Conferir e salvar</span></nav>
    <div className="ic-structure-workspace">
     <div className="ic-structure-editor">
      <label className="ic-structure-choice"><input type="checkbox" checked={hasBlocks} onChange={e=>{if(blocks.length>1&&!e.target.checked){setError("Remova os blocos adicionais antes de selecionar edifício sem blocos.");return;}setHasBlocks(e.target.checked);setPreview(false);}}/><span><strong>O condomínio possui {t.casas?"quadras":"blocos"}</strong><small>Desmarcado: {t.casas?"casas sem divisão em quadras":"um edifício sem divisão em blocos"}.</small></span></label>
      {blocks.map((b,i)=><fieldset className="ic-structure-block" key={i}>
       <legend><Building2 size={18}/> {hasBlocks?`${t.bloco} ${i+1}`:t.casas?"Casas sem quadras":"Edifício sem blocos"}</legend>
       {hasBlocks&&<label className="ic-structure-field">Nome {t.casas?"da quadra":"do bloco"}<input value={b.name} placeholder="Ex.: A ou Torre Norte" onChange={e=>change(i,{...b,name:e.target.value})}/></label>}
       <PreencherAndares onFill={floors=>change(i,{...b,floors})}/>
       <div className="ic-structure-floor-header"><span>{t.andar}</span><span>{t.casas?"Casas nesta rua":"Apartamentos neste andar"}</span><span/></div>
       {b.floors.map((f,j)=><div className="ic-structure-floor" key={j}>
        <label className="ic-structure-field"><span className="ic-structure-mobile-label">Andar</span><input aria-label={`Andar ${j+1} do bloco ${i+1}`} type="number" min="-10" max="300" value={f.floor} onChange={e=>change(i,{...b,floors:b.floors.map((x,k)=>j===k?{...x,floor:e.target.value}:x)})}/></label>
        <label className="ic-structure-field"><span className="ic-structure-mobile-label">Apartamentos</span><input aria-label={`Apartamentos do andar ${j+1} do bloco ${i+1}`} required placeholder="Ex.: 101, 102, 103, 104" value={f.text} onChange={e=>change(i,{...b,floors:b.floors.map((x,k)=>j===k?{...x,text:e.target.value}:x)})}/><small>Todos os apartamentos deste andar, separados por vírgula.</small></label>
        <button type="button" className="ic-structure-remove" aria-label={`Remover andar ${j+1} da prévia do bloco ${i+1}`} onClick={()=>change(i,{...b,floors:b.floors.filter((_,k)=>j!==k)})}><Trash2 size={17}/><span>Remover</span></button>
       </div>)}
       <div className="ic-structure-block-actions"><button type="button" className="ic-structure-secondary" onClick={()=>change(i,{...b,floors:[...b.floors,{floor:b.floors.length?Math.max(...b.floors.map(f=>Number(f.floor)||0))+1:1,text:""}]})}><Plus size={17}/> Adicionar {t.casas?"rua":"andar"}</button>{hasBlocks&&blocks.length>1&&<button type="button" className="ic-structure-remove" onClick={()=>{setBlocks(blocks.filter((_,j)=>j!==i));setPreview(false);}}>Remover bloco da prévia</button>}</div>
      </fieldset>)}
      {hasBlocks&&<button type="button" className="ic-structure-secondary" onClick={()=>{setBlocks([...blocks,{name:"",floors:[{floor:0,text:""}]}]);setPreview(false);}}><Plus size={17}/> Adicionar {t.casas?"quadra":"bloco"}</button>}
      <label className="ic-structure-choice ic-structure-generate"><input type="checkbox" checked={generate} onChange={e=>{setGenerate(e.target.checked);setPreview(false);}}/><span><strong>Gerar apartamentos ainda não cadastrados</strong><small>Opcional. Serão criados com ocupação “Não informado”, sem duplicar os existentes.</small></span></label>
      {data?.existingUnits?.length>0&&<p className="ic-structure-keep-note"><ShieldCheck size={16}/> {t.unidades.charAt(0).toUpperCase()+t.unidades.slice(1)} com moradores ativos nunca são removidos pela estrutura. Os sem moradores que ficarem fora só são excluídos se você confirmar na prévia; o histórico deles fica guardado.</p>}
     </div>
     <aside className="ic-structure-summary" aria-label="Resumo da estrutura preenchida"><span className="ic-structure-eyebrow">RESUMO DA CONFIGURAÇÃO</span><h3>Capacidade prevista</h3><div className="ic-structure-capacity"><DoorOpen size={28}/><strong>{total}</strong><span>apartamentos</span></div><dl><div><dt><Building2 size={16}/>{hasBlocks?"Blocos":"Edifício"}</dt><dd>{blocks.length}</dd></div><div><dt><Layers3 size={16}/>Andares informados</dt><dd>{floorCount}</dd></div><div><dt>Já cadastrados</dt><dd>{data?.metrics.registered??"—"}</dd></div></dl><p><ShieldCheck size={18}/> Preencher a estrutura não marca apartamentos como ocupados.</p><button type="button" className="ic-structure-primary" onClick={conferir}>Conferir prévia <ChevronRight size={18}/></button><small>Revise antes de confirmar. Nenhuma unidade com moradores ativos será apagada.</small></aside>
    </div>
    {preview&&<section className="ic-structure-preview" aria-label="Prévia para confirmação"><div className="ic-structure-preview-title"><span><Check size={22}/></span><div><h3>Confira a estrutura antes de salvar</h3><p>{total} apartamentos previstos em {floorCount} andares informados.</p></div></div><div className="ic-structure-preview-blocks">{payload.blocks.map((b,i)=><article key={i}><strong>{hasBlocks?b.name:"Edifício sem blocos"}</strong>{b.floors.map((f,j)=><p key={j}><b>{t.andar} {f.floor}</b><span>{f.numbers.join(", ")||"Nenhum apartamento informado"}</span></p>)}</article>)}</div><div className="ic-structure-footer"><p>{generate?"Serão criadas somente unidades ausentes, sem ocupação presumida.":"A estrutura será salva; apartamentos poderão ser cadastrados individualmente depois."}</p>{fora.length>0&&<div className="ic-structure-error" role="status" style={{display:"grid",gap:8}}>
  <span>{fora.length} apartamento(s) cadastrado(s) ficaram fora da estrutura: {listaAptos(fora)}.</span>
  {foraComDados.length>0&&<span>Não podem ser excluídos porque têm moradores ativos: {listaAptos(foraComDados)}. Remova os moradores antes ou mantenha-os na estrutura.</span>}
  {total>0&&foraComDados.length===0&&<label style={{display:"flex",gap:8,alignItems:"center"}}><input type="checkbox" checked={excluirVazios} onChange={e=>setExcluirVazios(e.target.checked)}/> Excluir os {foraVazios.length} apartamento(s) vazio(s) que ficaram fora da estrutura</label>}
  {!total&&foraComDados.length===0&&<button type="button" className="ic-structure-remove" disabled={busy} onClick={excluirTudo}><Trash2 size={16}/> Excluir os {foraVazios.length} apartamento(s) vazio(s) e limpar a estrutura</button>}
 </div>}
 {!total&&fora.length===0&&<p className="ic-structure-error" role="status">Nenhum apartamento na prévia, então não há o que salvar.{podeLimpar?" Para apagar a estrutura salva, use “Limpar estrutura salva”.":""}</p>}<button type="button" className="ic-structure-primary" disabled={busy||!total||foraComDados.length>0||(fora.length>0&&!excluirVazios)} onClick={save}><Check size={18}/>{busy?"Salvando…":"Confirmar e salvar estrutura"}</button></div></section>}
   </>}
  </section>
 );
}
