import { useEffect, useState } from "react";
import api from "../Services/api.js";
import { mascaraTelefone } from "../utils/mascaras.js";
import "../styles/apartmentContacts.css";

const empty = () => ({name:"",email:"",phone:"",relationship:"",receiveNotices:true,whatsappOptIn:false,canPickup:false});
const unwrap = r => r.data?.data ?? r.data;
const MINIMO = 2;

const CAMPOS = [
  ["name", "Nome completo", "text", 150, "Ex.: Maria da Silva"],
  ["email", "E-mail", "email", 254, "nome@email.com"],
  ["phone", "Celular com DDD/DDI", "tel", 25, "(85) 99999-9999 ou +DDI"],
  ["relationship", "Vínculo", "text", 80, "Familiar, responsável…"],
];

const PERMISSOES = [
  ["receiveNotices", "📦", "Avisos de encomendas", "Recebe o aviso quando chega encomenda"],
  ["whatsappOptIn", "💬", "Aceitou WhatsApp", "A pessoa autorizou receber avisos por WhatsApp"],
  ["canPickup", "🔐", "Pode retirar", "Recebe o código e pode retirar encomendas"],
];

const preenchido = c => Boolean(c.name?.trim() && c.email?.trim() && c.phone?.trim());
const inicial = nome => (nome?.trim()?.[0] || "?").toUpperCase();

export default function ApartmentContacts({ apartments, residents = [], fixedApartmentId }) {
  const [apartmentId,setApartmentId]=useState("");
  const [contacts,setContacts]=useState([]);
  const [message,setMessage]=useState({texto:"",tipo:"info"});
  const [busy,setBusy]=useState(false);
  const [loaded,setLoaded]=useState(false);
  async function load(id) {
    setApartmentId(id);setLoaded(false);setContacts([]);setMessage({texto:"",tipo:"info"});
    if(!id)return;
    setBusy(true);
    try {
      const data=unwrap(await api.get(`/v1/apartments/${id}/contacts`));
      const saved=data.contacts;
      const suggestions=saved.length?saved:residents.filter(r=>r.apartamentoId===id).map(r=>({...empty(),name:r.nome||"",email:r.email||"",phone:r.telefone||"",relationship:r.tipoMorador||"Morador",whatsappOptIn:r.whatsappOptIn===true}));
      setContacts([...suggestions,...Array.from({length:Math.max(0,MINIMO-suggestions.length)},empty)]);
      setLoaded(true);
    } catch(e) {setMessage({texto:e.message||"Não foi possível carregar os contatos.",tipo:"erro"});}
    finally {setBusy(false);}
  }
  useEffect(()=>{if(fixedApartmentId)load(fixedApartmentId);},[fixedApartmentId]);
  function change(index,key,value) {setContacts(list=>list.map((c,i)=>i===index?{...c,[key]:value}:c));}
  async function save(event) {
    event.preventDefault();setBusy(true);setMessage({texto:"",tipo:"info"});
    try {
      const payload=contacts.map(({id,name,email,phone,relationship,receiveNotices,whatsappOptIn,canPickup})=>({...id?{id}:{},name,email,phone,relationship,receiveNotices,whatsappOptIn,canPickup}));
      const data=unwrap(await api.put(`/v1/apartments/${apartmentId}/contacts`,{contacts:payload}));
      setContacts(data.contacts);setMessage({texto:"Contatos e permissões salvos. Nenhum login foi criado para estas pessoas.",tipo:"ok"});
    } catch(e) {setMessage({texto:e.message||"Não foi possível salvar os contatos.",tipo:"erro"});}
    finally {setBusy(false);}
  }

  const completos=contacts.filter(preenchido).length;
  const completo=completos>=MINIMO;
  const podeRetirar=contacts.filter(c=>preenchido(c)&&c.canPickup).length;

  return <details className="ic-ctt" open={fixedApartmentId?true:undefined}>
    <summary className="ic-ctt-head">
      <div className="ic-ctt-title">
        <span className="ic-ctt-icon" aria-hidden="true">👥</span>
        <div>
          <h3>Contatos autorizados</h3>
          <p>Familiares ou responsáveis que recebem avisos sem precisar de login. Mínimo de {MINIMO} pessoas por apartamento.</p>
        </div>
      </div>
      {loaded&&<div className="ic-ctt-resumo">
        <span className={`ic-ctt-status ${completo?"ok":"pendente"}`}>{completo?"✓ Cadastro completo":`Faltam ${MINIMO-completos} de ${MINIMO}`}</span>
        <span className="ic-ctt-pill">{completos} contato(s) · {podeRetirar} pode(m) retirar</span>
      </div>}
    </summary>

    {!fixedApartmentId&&<label className="ic-ctt-campo ic-ctt-apto">Apartamento
      <select value={apartmentId} disabled={busy} onChange={e=>load(e.target.value)}><option value="">Selecione</option>{apartments.map(a=><option key={a.id} value={a.id}>Bloco {a.block??a.bloco} — {a.number??a.numero}</option>)}</select>
    </label>}

    {message.texto&&<p role="status" className={`ic-ctt-msg ${message.tipo}`}>{message.texto}</p>}
    {busy&&!loaded&&<p className="ic-ctt-carregando">Carregando contatos…</p>}

    {loaded&&<form onSubmit={save} className="ic-ctt-form">
      {!completo&&<div className="ic-ctt-aviso" role="note"><strong>Cadastro incompleto.</strong> Informe no mínimo {MINIMO} pessoas com nome, e-mail e celular. Os acessos existentes continuam funcionando.</div>}

      <div className="ic-ctt-lista">
        {contacts.map((c,i)=><fieldset key={c.id??i} disabled={busy} className={`ic-ctt-card ${preenchido(c)?"cheio":""}`}>
          <legend className="ic-ctt-sr">Pessoa {i+1}</legend>
          <div className="ic-ctt-card-top">
            <span className="ic-ctt-avatar" aria-hidden="true">{inicial(c.name)}</span>
            <div className="ic-ctt-card-id">
              <strong>{c.name?.trim()||`Pessoa ${i+1}`}</strong>
              <span>{c.relationship?.trim()||"Vínculo não informado"}</span>
            </div>
            {contacts.length>MINIMO&&<button type="button" className="ic-ctt-remover" aria-label={`Remover ${c.name?.trim()||`pessoa ${i+1}`}`} onClick={()=>setContacts(list=>list.filter((_,index)=>index!==i))}>Remover</button>}
          </div>

          <div className="ic-ctt-campos">
            {CAMPOS.map(([key,label,type,max,ph])=><label key={key} className="ic-ctt-campo">{label}
              <input required type={type} value={key==="phone"?mascaraTelefone(c[key]):c[key]} maxLength={max} placeholder={ph} autoComplete="off"
                onChange={e=>change(i,key,key==="phone"?mascaraTelefone(e.target.value):e.target.value)}/>
            </label>)}
          </div>

          <div className="ic-ctt-perms" role="group" aria-label="Permissões">
            {PERMISSOES.map(([key,icone,titulo,desc])=><label key={key} className={`ic-ctt-perm ${c[key]?"on":""}`}>
              <input type="checkbox" checked={c[key]} onChange={e=>change(i,key,e.target.checked)}/>
              <span className="ic-ctt-perm-ico" aria-hidden="true">{icone}</span>
              <span className="ic-ctt-perm-txt"><strong>{titulo}</strong><small>{desc}</small></span>
              <span className="ic-ctt-switch" aria-hidden="true"/>
            </label>)}
          </div>
        </fieldset>)}
      </div>

      <div className="ic-ctt-acoes">
        <button type="button" className="ic-ctt-btn sec" disabled={busy||contacts.length>=30} onClick={()=>setContacts(list=>[...list,empty()])}>+ Adicionar pessoa</button>
        <button type="submit" className="ic-ctt-btn" disabled={busy}>{busy?"Salvando…":"Salvar contatos e permissões"}</button>
      </div>
    </form>}
  </details>;
}
