import { z } from "zod";
import prisma from "../config/prisma.js";
import { ApiError } from "../utils/ApiError.js";

const unitNumber = z.string().trim().regex(/^[0-9A-Za-z-]{1,12}$/);
const floor = z.object({ floor:z.number().int().min(-10).max(300), numbers:z.array(unitNumber).min(1).max(200) }).strict();
const unitKey = z.object({ block:z.string().trim().max(40), number:unitNumber }).strict();
const schema=z.object({
 hasBlocks:z.boolean(),
 blocks:z.array(z.object({name:z.string().trim().max(40),floors:z.array(floor).min(1).max(310)}).strict()).min(1).max(100),
 generate:z.boolean().default(false),
 // Mantido por compatibilidade: a estrutura não remove mais apartamentos já cadastrados.
 removeEmpty:z.boolean().default(false),
 // Apartamento arquivado com histórico e o mesmo número: REACTIVATE traz de volta (com o histórico);
 // NEW renomeia o arquivado ("102 (arquivado …)") e cria um novo. Sem escolha, a tela pergunta.
 archivedAction:z.enum(["REACTIVATE","NEW"]).optional(),
 // Adição rápida: cria somente estas unidades, mesmo que existam outras previstas e não cadastradas.
 onlyCreate:z.array(unitKey).max(2000).optional(),
 // Origem da alteração, apenas para auditoria e para a tela.
 mode:z.enum(["MANUAL","ASSISTANT","QUICK_ADD"]).default("MANUAL"),
 // Respostas do pré-cadastro guardadas para preencher o "Refazer com perguntas".
 assistant:z.record(z.string(),z.unknown()).optional(),
}).strict();

const MODE_LABEL={MANUAL:"edição manual",ASSISTANT:"pré-cadastro com perguntas",QUICK_ADD:"adição rápida"};
const key=(block,number)=>`${String(block).trim().toLowerCase()}|${String(number).trim().toLowerCase()}`;
const unitLabel=(u,hasBlocks=true)=>hasBlocks&&u.block&&u.block!=="Sem bloco"?`${u.block} ${u.number}`:String(u.number);
const listLabel=(units,hasBlocks)=>{const names=units.map(u=>unitLabel(u,hasBlocks));return names.length>8?`${names.slice(0,8).join(", ")} e mais ${names.length-8}`:names.join(", ");};

/**
 * Junta linhas repetidas do mesmo andar (ex.: andar 1 → 101 e andar 1 → 102 viram andar 1 → 101, 102)
 * e ordena os andares. Assim o síndico pode cadastrar vários apartamentos por andar
 * numa única linha separada por vírgula ou em várias linhas com o mesmo andar.
 */
export function mergeFloors(floors){
 const byFloor=new Map();
 for(const f of floors){const list=byFloor.get(f.floor)||[];for(const n of f.numbers)list.push(n);byFloor.set(f.floor,list);}
 return [...byFloor].sort(([a],[b])=>a-b).map(([floor,numbers])=>({floor,numbers}));
}
export function validateStructure(input){
 const result=schema.safeParse(input);if(!result.success)throw new ApiError("Confira blocos, andares e numeração da estrutura.",422);
 const data=result.data,units=[],keys=new Set();if(!data.hasBlocks&&data.blocks.length!==1)throw new ApiError("Sem blocos, configure apenas um edifício.",422);
 if(data.assistant&&JSON.stringify(data.assistant).length>20000)throw new ApiError("As respostas do pré-cadastro estão grandes demais.",422);
 const blockNames=new Set();
 for(const b of data.blocks){if(blockNames.has(b.name.toLowerCase()))throw new ApiError("Há blocos duplicados na estrutura.",422);blockNames.add(b.name.toLowerCase());b.floors=mergeFloors(b.floors);if(data.hasBlocks&&!b.name)throw new ApiError("Informe o nome de cada bloco.",422);const block=data.hasBlocks?b.name:"Sem bloco";
 for(const f of b.floors)for(const number of f.numbers){const k=key(block,number);if(keys.has(k))throw new ApiError(`Há unidades duplicadas na estrutura: ${unitLabel({block,number},data.hasBlocks)}.`,422);keys.add(k);units.push({block,number,floor:f.floor});}}
 if(units.length>5000)throw new ApiError("A estrutura deve conter até 5 mil unidades.",422);return {...data,units,total:units.length};
}
export function structureMetrics(structure, apartments){
 const total=structure?.total || null,occupied=apartments.filter(a=>a.status==="OCCUPIED").length;
 return {total,registered:apartments.length,occupied,unknown:apartments.filter(a=>a.status==="UNKNOWN").length,registrationPercent:total?apartments.length/total*100:null,occupancyPercent:total?occupied/total*100:null};
}

/**
 * Quais apartamentos têm alguma informação e por isso nunca podem ser removidos pela estrutura:
 * moradores, visitantes, encomendas, reservas, avisos, ocorrências, prestadores, serviços,
 * assembleias, contatos autorizados, observações ou ocupação já informada.
 */
/**
 * O que impede a estrutura de excluir um apartamento: morador ATIVO (a mesma regra do "Excluir" da
 * lista de Apartamentos). Morador já removido, encomendas, visitas etc. não impedem: o apartamento é
 * arquivado e o histórico fica guardado ("Desfazer" e "Reativar com o histórico" trazem de volta).
 */
export async function apartmentsWithActiveResidents(ids,db=prisma){
 if(!ids.length)return new Set();
 const rows=await db.resident.findMany({where:{apartmentId:{in:ids},deletedAt:null,user:{deletedAt:null,status:"ACTIVE"}},select:{apartmentId:true}});
 return new Set(rows.map(r=>r.apartmentId));
}

export async function apartmentsWithData(ids,db=prisma){
 if(!ids.length)return new Set();
 const rows=await db.apartment.findMany({where:{id:{in:ids}},select:{id:true,status:true,notes:true,_count:{select:{residents:true,visitors:true,packages:true,reservations:true,notices:true,occurrences:true,providerAccesses:true,privateServiceRequests:true,assemblyRecords:true}}}});
 const used=new Set(rows.filter(r=>(r.status&&r.status!=="UNKNOWN")||String(r.notes??"").trim()||Object.values(r._count??{}).some(n=>n>0)).map(r=>r.id));
 if(db.apartmentContact?.groupBy){const contacts=await db.apartmentContact.groupBy({by:["apartmentId"],where:{apartmentId:{in:ids}},_count:{_all:true}});for(const c of contacts)if(c._count?._all>0)used.add(c.apartmentId);}
 if(db.condominiumDocument?.findMany){
  const links=await db.condominiumDocument.findMany({where:{apartmentId:{in:ids},deletedAt:null},select:{apartmentId:true}});
  for(const link of links)used.add(link.apartmentId);
 }
 return used;
}

function lastChangeSummary(change){
 if(!change)return null;
 return {at:change.at,userName:change.userName??null,mode:change.mode??"MANUAL",created:change.createdIds?.length??0,removed:change.removedIds?.length??0};
}

export async function readStructure(user,db=prisma){
 if(!user?.condominiumId||!["CONDOMINIUM_ADMIN","MANAGER"].includes(user.role))throw new ApiError("Acesso restrito à gestão.",403);
 const c=await db.condominium.findUnique({where:{id:user.condominiumId},select:{settings:true}});const apartments=await db.apartment.findMany({where:{condominiumId:user.condominiumId,deletedAt:null},select:{id:true,block:true,number:true,floor:true,status:true}});
 const used=user.role==="CONDOMINIUM_ADMIN"&&apartments.length&&db.apartment.findMany?await apartmentsWithActiveResidents(apartments.map(a=>a.id).filter(Boolean),db).catch(()=>new Set()):new Set();
 const structure=c?.settings?.structure || null;
 return {structure,draft:c?.settings?.unitDraft??null,existingUnits:apartments.map(({id,block,number,floor})=>({block,number,floor,hasData:id?used.has(id):true})),metrics:structureMetrics(structure,apartments),lastChange:lastChangeSummary(c?.settings?.structureLastChange)};
}

export async function saveUnitDraft(user, input, db=prisma) {
 if(user?.role!=="CONDOMINIUM_ADMIN"||!user.condominiumId)throw new ApiError("Somente o síndico pode configurar a estrutura.",403);
 const data=validateStructure(input);
 if (!data.assistant || data.mode!=="ASSISTANT") throw new ApiError("Rascunho inválido.",422);
 const id=user.condominiumId;
 await db.$transaction(async tx=>{
   await tx.$executeRaw`SELECT id FROM "Condominium" WHERE id = ${id}::uuid FOR UPDATE`;
   const {settings}=await tx.condominium.findUnique({where:{id},select:{settings:true}});
   const unitDraft={assistant:data.assistant,total:data.total,updatedAt:new Date().toISOString()};
   await tx.condominium.update({where:{id},data:{settings:{...settings,unitDraft}}});
 });
 return readStructure(user,db);
}

export async function saveStructure(user,input,db=prisma){
 if(user?.role!=="CONDOMINIUM_ADMIN"||!user.condominiumId)throw new ApiError("Somente o síndico pode configurar a estrutura.",403);
 const data=validateStructure(input),id=user.condominiumId;
 let summary={created:0,restored:0,removed:0};
 await db.$transaction(async tx=>{
 await tx.$executeRaw`SELECT id FROM "Condominium" WHERE id = ${id}::uuid FOR UPDATE`;
 const condo=await tx.condominium.findUnique({where:{id},select:{settings:true}});
 const existing=await tx.apartment.findMany({where:{condominiumId:id,deletedAt:null},select:{id:true,block:true,number:true,floor:true}});
 const newByKey=new Map(data.units.map(u=>[key(u.block,u.number),u]));

 const moved=existing.filter(a=>{const u=newByKey.get(key(a.block,a.number));return u&&a.floor!=null&&u.floor!==a.floor;});
 if(moved.length)throw new ApiError(`A estrutura mudaria de andar apartamentos já cadastrados (${listLabel(moved,data.hasBlocks)}). Mantenha-os no andar atual; nenhum registro foi alterado.`,409);

 // A estrutura nunca remove nem altera apartamentos já cadastrados (mesmo vazios).
 // Excluir um apartamento vazio é feito pela lista de Apartamentos.
 const missing=existing.filter(a=>!newByKey.has(key(a.block,a.number)));
 const removedIds=[];
 if(missing.length&&!data.removeEmpty)throw new ApiError(`A estrutura precisa manter todas as unidades já cadastradas (${listLabel(missing,data.hasBlocks)}). Marque "Excluir apartamentos vazios que ficaram fora" para removê-los, se estiverem vazios. Nenhum registro foi alterado.`,409);
 if(missing.length){
  // Só sai da estrutura (e é excluído) o apartamento vazio: sem moradores, registros ou ocupação.
  const used=await apartmentsWithActiveResidents(missing.map(a=>a.id),tx);
  const blocked=missing.filter(a=>used.has(a.id));
  if(blocked.length)throw new ApiError(`Com moradores ativos, não podem ser excluídos pela estrutura: ${listLabel(blocked,data.hasBlocks)}. Remova os moradores antes ou mantenha esses apartamentos na estrutura. Nenhum registro foi alterado.`,409);
  const now=new Date();
  for(const a of missing){await tx.apartment.update({where:{id:a.id},data:{deletedAt:now}});removedIds.push(a.id);}
 }

 const createdIds=[];let restored=0;
 if(data.generate){
  let toCreate=data.units.filter(u=>!existing.some(a=>key(a.block,a.number)===key(u.block,u.number)));
  if(data.onlyCreate){
   const wanted=new Set(data.onlyCreate.map(u=>key(data.hasBlocks?u.block:"Sem bloco",u.number)));
   const unknown=[...wanted].filter(k=>!newByKey.has(k));
   if(unknown.length)throw new ApiError("A adição rápida tem apartamentos fora da estrutura. Revise e tente novamente.",422);
   toCreate=toCreate.filter(u=>wanted.has(key(u.block,u.number)));
  }
  const previousOf=new Map();
  for(const u of toCreate){
   const previous=await tx.apartment.findFirst({where:{condominiumId:id,block:{equals:u.block,mode:"insensitive"},number:{equals:u.number,mode:"insensitive"}},select:{id:true,deletedAt:true,number:true}});
   if(previous)previousOf.set(u,previous);
  }
  const archivedUsed=previousOf.size?await apartmentsWithData([...previousOf.values()].map(p=>p.id),tx):new Set();
  const conflicts=toCreate.filter(u=>previousOf.has(u)&&archivedUsed.has(previousOf.get(u).id));
  if(conflicts.length&&!data.archivedAction)throw new ApiError(`${conflicts.length===1?"Há uma unidade arquivada":"Há unidades arquivadas"} com histórico e a mesma identificação (${listLabel(conflicts,data.hasBlocks)}). Escolha reativar com o histórico ou criar uma nova.`,409,{code:"ARCHIVED_WITH_HISTORY",units:conflicts.map(u=>unitLabel(u,data.hasBlocks))});
  const stamp=new Date().toLocaleDateString("pt-BR",{timeZone:"America/Fortaleza"});
  for(const u of toCreate){
   const previous=previousOf.get(u);
   if(previous&&archivedUsed.has(previous.id)&&data.archivedAction==="NEW"){
    // O arquivado guarda o histórico com outro nome e libera a identificação para a unidade nova.
    await tx.apartment.update({where:{id:previous.id},data:{number:`${previous.number} (arquivado ${stamp} #${previous.id.slice(0,4)})`}});
    const created=await tx.apartment.create({data:{...u,condominiumId:id,status:"UNKNOWN"},select:{id:true}});
    createdIds.push(created.id);
   }else if(previous){
    // Apartamento removido antes: volta (se tiver histórico, só com a escolha REACTIVATE).
    await tx.apartment.update({where:{id:previous.id},data:{deletedAt:null,floor:u.floor,block:u.block,number:u.number,status:"UNKNOWN"}});
    createdIds.push(previous.id);restored++;
   }else{
    const created=await tx.apartment.create({data:{...u,condominiumId:id,status:"UNKNOWN"},select:{id:true}});
    createdIds.push(created.id);
   }
  }
 }

 const previousStructure=condo?.settings?.structure||null;
 const assistant=data.assistant??previousStructure?.assistant??null;
 const structure={hasBlocks:data.hasBlocks,blocks:data.blocks,total:data.total,updatedAt:new Date().toISOString(),...(assistant?{assistant}:{})};
 const lastChange={at:new Date().toISOString(),userId:user.id,userName:user.name??null,mode:data.mode,previousStructure,createdIds,removedIds};
 await tx.condominium.update({where:{id},data:{settings:{...(condo?.settings||{}),structure,...(data.mode==="ASSISTANT"?{unitDraft:null}:{}),structureLastChange:lastChange}}});
 summary={created:createdIds.length-restored,restored,removed:removedIds.length};
 await tx.auditLog.create({data:{condominiumId:id,userId:user.id,userName:user.name,userRole:user.role,action:"UPDATE",module:"CONDOMINIUM_STRUCTURE",details:`Estrutura salva por ${MODE_LABEL[data.mode]}: ${data.total} unidades; ${createdIds.length} apartamento(s) criado(s)${restored?` (${restored} reativado(s))`:""}; ${removedIds.length} apartamento(s) vazio(s) removido(s).`}});
 });
 return {...(await readStructure(user,db)),summary};
}

/**
 * Desfaz a última configuração da estrutura: volta a estrutura anterior, remove os apartamentos
 * que ela criou (somente se continuarem vazios) e traz de volta os que ela removeu.
 */
export async function undoStructure(user,db=prisma){
 if(user?.role!=="CONDOMINIUM_ADMIN"||!user.condominiumId)throw new ApiError("Somente o síndico pode desfazer a configuração da estrutura.",403);
 const id=user.condominiumId;let summary={removed:0,restored:0};
 await db.$transaction(async tx=>{
  await tx.$executeRaw`SELECT id FROM "Condominium" WHERE id = ${id}::uuid FOR UPDATE`;
  const condo=await tx.condominium.findUnique({where:{id},select:{settings:true}});
  const change=condo?.settings?.structureLastChange;
  if(!change)throw new ApiError("Não há configuração da estrutura para desfazer.",409);
  const createdIds=Array.isArray(change.createdIds)?change.createdIds:[],removedIds=Array.isArray(change.removedIds)?change.removedIds:[];
  const created=createdIds.length?await tx.apartment.findMany({where:{id:{in:createdIds},condominiumId:id,deletedAt:null},select:{id:true,block:true,number:true}}):[];
  const used=await apartmentsWithActiveResidents(created.map(a=>a.id),tx);
  const blocked=created.filter(a=>used.has(a.id));
  if(blocked.length)throw new ApiError(`Não é possível desfazer: os apartamentos ${listLabel(blocked,true)} já têm moradores ativos. Ajuste a estrutura pelo editor.`,409);
  const now=new Date();
  for(const a of created)await tx.apartment.update({where:{id:a.id},data:{deletedAt:now}});
  for(const aptId of removedIds)await tx.apartment.updateMany({where:{id:aptId,condominiumId:id},data:{deletedAt:null}});
  const settings={...(condo.settings||{})};
  if(change.previousStructure)settings.structure=change.previousStructure;else delete settings.structure;
  delete settings.structureLastChange;
  await tx.condominium.update({where:{id},data:{settings}});
  summary={removed:created.length,restored:removedIds.length};
  await tx.auditLog.create({data:{condominiumId:id,userId:user.id,userName:user.name,userRole:user.role,action:"UPDATE",module:"CONDOMINIUM_STRUCTURE",details:`Última configuração da estrutura desfeita: ${created.length} apartamento(s) criado(s) removido(s); ${removedIds.length} apartamento(s) devolvido(s).`}});
 });
 return {...(await readStructure(user,db)),summary};
}

/**
 * Limpa a configuração da estrutura salva (blocos, andares e numeração previstos) quando ainda
 * não há nenhum apartamento cadastrado. Nada é apagado de apartamentos; o "Desfazer" traz a
 * configuração de volta.
 */
export async function clearStructure(user,db=prisma,{removeEmpty=false}={}){
 if(user?.role!=="CONDOMINIUM_ADMIN"||!user.condominiumId)throw new ApiError("Somente o síndico pode limpar a estrutura.",403);
 const id=user.condominiumId;
 await db.$transaction(async tx=>{
  await tx.$executeRaw`SELECT id FROM "Condominium" WHERE id = ${id}::uuid FOR UPDATE`;
  const condo=await tx.condominium.findUnique({where:{id},select:{settings:true}});
  const settings={...(condo?.settings||{})};
  if(!settings.structure&&!settings.unitDraft&&!removeEmpty)throw new ApiError("Não há estrutura salva para limpar.",409);
  const registered=await tx.apartment.count({where:{condominiumId:id,deletedAt:null}});
  const removedIds=[];
  if(registered&&!removeEmpty)throw new ApiError(`Há ${registered} apartamento(s) cadastrado(s). Para limpar a estrutura, exclua também os apartamentos vazios.`,409);
  if(registered){
   const todos=await tx.apartment.findMany({where:{condominiumId:id,deletedAt:null},select:{id:true,block:true,number:true}});
   const used=await apartmentsWithActiveResidents(todos.map(a=>a.id),tx);
   const blocked=todos.filter(a=>used.has(a.id));
   if(blocked.length)throw new ApiError(`Com moradores ativos, não podem ser excluídos: ${listLabel(blocked,true)}. Remova os moradores antes. Nenhum registro foi alterado.`,409);
   const now=new Date();
   for(const a of todos){await tx.apartment.update({where:{id:a.id},data:{deletedAt:now}});removedIds.push(a.id);}
  }
  const previousStructure=settings.structure||null;
  delete settings.structure;
  settings.unitDraft=null;
  settings.structureLastChange={at:new Date().toISOString(),userId:user.id,userName:user.name??null,mode:"CLEAR",previousStructure,createdIds:[],removedIds};
  await tx.condominium.update({where:{id},data:{settings}});
  await tx.auditLog.create({data:{condominiumId:id,userId:user.id,userName:user.name,userRole:user.role,action:"UPDATE",module:"CONDOMINIUM_STRUCTURE",details:`Estrutura salva limpa${previousStructure?` (${previousStructure.total??0} unidades previstas)`:""}; ${removedIds.length} apartamento(s) vazio(s) excluído(s).`}});
 });
 return readStructure(user,db);
}

export async function validateStructureUnit(condominiumId,unit,db=prisma){
 const c=await db.condominium.findUnique({where:{id:condominiumId},select:{settings:true}});const structure=c?.settings?.structure;if(!structure)throw new ApiError("Configure primeiro a estrutura do condomínio em Apartamentos.",409);
 if(!structure.blocks.some(b=>(structure.hasBlocks?b.name:"Sem bloco").toLowerCase()===String(unit.block).trim().toLowerCase()&&b.floors.some(f=>f.floor===Number(unit.floor)&&f.numbers.some(n=>n.toLowerCase()===String(unit.number).trim().toLowerCase()))))throw new ApiError("A unidade precisa pertencer à estrutura configurada. Confira bloco, andar e número.",422);
}
