import test from 'node:test';
import assert from 'node:assert/strict';
import {operatorShiftLog,doormenList} from '../src/services/OperationalReviewService.js';

const user={id:'11111111-1111-4111-8111-111111111111',condominiumId:'22222222-2222-4222-8222-222222222222',role:'CONDOMINIUM_ADMIN',name:'Síndico'};
const p1='33333333-3333-4333-8333-333333333333',p2='44444444-4444-4444-8444-444444444444',outro='55555555-5555-4555-8555-555555555555';
const now=new Date('2026-12-10T15:00:00Z');
function fakeDb(rows=[]){
 const calls={findMany:[],count:[],groupBy:[],create:[],users:[]};
 return {calls,db:{
  condominium:{findUnique:async()=>({timezone:'America/Recife'})},
  user:{findMany:async q=>{calls.users.push(q);return [{id:p1,name:'Ana Porteira',status:'ACTIVE'},{id:p2,name:'Bruno Porteiro',status:'INACTIVE'}];}},
  auditLog:{
   findMany:async q=>{calls.findMany.push(q);return rows;},
   count:async q=>{calls.count.push(q);return rows.length;},
   groupBy:async q=>{calls.groupBy.push(q);return q.by[0]==='module'?[{module:'PACKAGE',_count:{_all:3}},{module:'VISITOR_INVITATION',_count:{_all:2}},{module:'AUTH',_count:{_all:1}},{module:'SOMETHING',_count:{_all:1}}]:[{userId:p1,_count:{_all:7},_min:{createdAt:new Date('2026-12-09T10:00:00Z')},_max:{createdAt:new Date('2026-12-09T18:00:00Z')}}];},
   create:async q=>{calls.create.push(q);return q.data;},
  }}};
}

test('histórico do plantão é restrito à gestão do condomínio',async()=>{
 for(const role of ['DOORMAN','RESIDENT','PLATFORM_ADMIN'])await assert.rejects(operatorShiftLog({...user,role},{},fakeDb().db,now),e=>e.statusCode===403);
 await assert.rejects(doormenList({...user,role:'DOORMAN'},fakeDb().db),e=>e.statusCode===403);
});

test('lista apenas porteiros do condomínio do síndico',async()=>{
 const {db,calls}=fakeDb();const r=await doormenList(user,db);
 assert.equal(r.items.length,2);assert.equal(calls.users[0].where.condominiumId,user.condominiumId);assert.equal(calls.users[0].where.role,'DOORMAN');
});

test('filtra por porteiro, período no fuso do condomínio e nunca lê dados sensíveis',async()=>{
 const {db,calls}=fakeDb([{id:'a',userId:p1,userName:'x',createdAt:new Date(),action:'PICKUP_NO_CODE',module:'PACKAGE',details:'Retirada SEM CÓDIGO'}]);
 const r=await operatorShiftLog(user,{operatorId:p1,from:'2026-12-01',to:'2026-12-09'},db,now);
 const q=calls.findMany[0];
 assert.equal(q.where.condominiumId,user.condominiumId);
 assert.deepEqual(q.where.userId,{in:[p1]});
 assert.equal(q.where.createdAt.gte.toISOString(),'2026-12-01T03:00:00.000Z');
 assert.equal(q.where.createdAt.lte.toISOString(),'2026-12-10T02:59:59.999Z');
 assert.equal(q.select.beforeData,undefined);assert.equal(q.select.afterData,undefined);assert.equal(q.select.ipAddress,undefined);
 assert.equal(q.take,50);
 assert.equal(r.items[0].userName,'Ana Porteira');assert.equal(r.items[0].noCode,true);assert.equal(r.items[0].group,'PACKAGE');
 assert.equal(r.summary.total,7);assert.equal(r.summary.PACKAGE,3);assert.equal(r.summary.VISITOR,2);assert.equal(r.summary.AUTH,1);assert.equal(r.summary.OTHER,1);
 assert.equal(r.operators[0].name,'Ana Porteira');
 assert.equal(calls.create.length,0);
});

test('sem porteiro escolhido considera todos os porteiros; padrão são os últimos 7 dias',async()=>{
 const {db,calls}=fakeDb();const r=await operatorShiftLog(user,{},db,now);
 assert.deepEqual(calls.findMany[0].where.userId,{in:[p1,p2]});assert.equal(r.from,'2026-12-04');assert.equal(r.to,'2026-12-10');
});

test('porteiro de outro condomínio, datas e tipo inválidos são recusados',async()=>{
 await assert.rejects(operatorShiftLog(user,{operatorId:outro},fakeDb().db,now),e=>e.statusCode===404);
 await assert.rejects(operatorShiftLog(user,{operatorId:'abc'},fakeDb().db,now),e=>e.statusCode===422);
 await assert.rejects(operatorShiftLog(user,{from:'01/12/2026'},fakeDb().db,now),e=>e.statusCode===422);
 await assert.rejects(operatorShiftLog(user,{from:'2026-01-01',to:'2026-12-09'},fakeDb().db,now),e=>e.statusCode===422);
 await assert.rejects(operatorShiftLog(user,{group:'HACK'},fakeDb().db,now),e=>e.statusCode===422);
});

test('filtro por tipo de ação usa os módulos do grupo',async()=>{
 const {db,calls}=fakeDb();await operatorShiftLog(user,{group:'VISITOR'},db,now);
 assert.deepEqual(calls.findMany[0].where.module,{in:['VISITOR','VISITOR_INVITATION','PROVIDER_ACCESS']});
 const o=fakeDb();await operatorShiftLog(user,{group:'OTHER'},o.db,now);assert.ok(o.calls.findMany[0].where.module.notIn.includes('PACKAGE'));
});

test('exportação traz até 5.000 linhas e fica registrada na auditoria',async()=>{
 const {db,calls}=fakeDb();const r=await operatorShiftLog(user,{all:'true',operatorId:p2},db,now);
 assert.equal(calls.findMany[0].take,5000);assert.equal(calls.findMany[0].skip,0);
 assert.equal(calls.create.length,1);assert.equal(calls.create[0].data.module,'SHIFT_LOG');assert.equal(calls.create[0].data.action,'EXPORT');assert.equal(calls.create[0].data.userId,user.id);
 assert.equal(r.truncated,false);
});
