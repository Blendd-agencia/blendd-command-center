import test from 'node:test';
import assert from 'node:assert/strict';
import {collect} from '../lib/moloni-catalog.mjs';
import {review,internalAction} from '../lib/moloni-review.mjs';
import portal from '../lib/portal-api.mjs';
const a={id:'a',company:'Blendd',kind:'retainers',confirmed:true,start:'2026-01',months:{},terms:[{from:'2026-01',mode:'Fixo',amount:100}],states:[],adjustments:{},billing:{day:'last',due:30,include:true,legalName:'Teste',description:'Serviço',nif:'123456789',email:'teste@example.org',tax:'23',moloniCustomer:3},moloni:{customer:3,product:4,tax:5,series:2}};
const data={company_id:1,nif:'987654321',customers:[{id:3,name:'Teste',nif:'123456789'}],series:[{id:2}],products:[{id:4}],taxes:[{id:5,value:23}],invoices:[],warnings:[]};
test('importação só lê, pagina e verifica empresa',async()=>{
 const get=async(url,o)=>{
  assert.match(url,/\/getAll\//);
  const p=JSON.parse(o.body),key=url.split('/')[4];
  if(key!=='companies')assert.equal(p.company_id,1);
  return Response.json(key==='companies'?[{vat:'PT987654321',company_id:1}]:key==='customers'?Array.from({length:p.offset===0?50:1},(_,i)=>({customer_id:p.offset+i+1})):[]);
 };
 assert.equal((await collect('mock',data.nif,get)).customers.length,51);
 await assert.rejects(collect('mock','123456789',get),/empresa/);
});
test('revisão exige correspondência, referência única e nunca fecha',()=>{
 const r=review(a,'2026-12',data);assert.equal(r.payload.status,0);assert.equal(r.p.total,12300);
 for(const patch of [{customers:[]},{taxes:[]},{series:[]},{products:[]},{invoices:[{reference:r.payload.our_reference}]}])assert.ok(review(a,'2026-12',{...data,...patch}).issues.length);
 const free=review({...a,billing:{...a.billing,tax:'0',taxReason:'M40'},moloni:{...a.moloni,tax:0}},'2026-12',data);
 assert.deepEqual(free.payload.products[0].taxes,[]);assert.equal(free.payload.products[0].exemption_reason,'M40');
});
test('alteração de dados invalida a aprovação antes de contactar Moloni',async()=>{
 const db=async path=>path.startsWith('moloni')?[{data}]:[{companyProfiles:[{company:'Blendd',nif:data.nif}],finance:[a]}];
 await assert.rejects(internalAction({action:'catalog.draft',account:'a',confirm:'a',cycle:'2026-12',proof:'invalid'},db,()=>assert.fail()),/Revê/);
});
test('convites, publicação e email bloqueados no servidor',async()=>{
 process.env.VERCEL_ENV='production';process.env.APP_ORIGIN='https://qa.example.org';
 for(const action of ['admin.send','admin.invite','admin.create']){
  let status,body;
  await portal({method:'POST',headers:{origin:process.env.APP_ORIGIN},body:{action}},{setHeader(){},status(s){status=s;return this},json(b){body=b}});
  assert.equal(status,403);assert.match(body.error,/Modo interno/);
 }
});
test('a revisão interna usa o idioma da ficha persistida, ignorando o idioma do pedido',async()=>{
 const account={...a,clientId:'client',billing:{...a.billing,description:'Digital Marketing | [mês atual]'}};
 const db=async path=>path.startsWith('moloni')?[{data}]:[{companyProfiles:[{company:'Blendd',nif:data.nif}],finance:[account],clients:[{id:'client',company:'Blendd',communicationLanguage:'en'}]}];
 const r=await internalAction({action:'catalog.review',account:'a',cycle:'2027-01',communicationLanguage:'pt'},db,()=>assert.fail());
 assert.equal(r.p.service,'Digital Marketing | January 2027');
 assert.ok(r.proof);
});
test('o identificador genérico exige confirmação específica da entidade no servidor',async()=>{
 const b={...a,clientId:'client',billing:{...a.billing,country:'us',nif:'999999990'}};
 const catalog={...data,customers:[{...data.customers[0],country:'us',nif:b.billing.nif}]};
 const approval={client:b.clientId,id:b.id,customer:3,country:'us',name:'Teste'};
 const run=approved=>internalAction({action:'catalog.review',cycle:'2027-01',account:'a',approved:approval},async path=>path.startsWith('billing_setup')?[{approved}]:path.startsWith('moloni')?[{data:catalog}]:[{companyProfiles:[{company:'Blendd',nif:data.nif}],finance:[b]}],()=>assert.fail());
 assert.ok((await run(approval)).proof);
 for(const wrong of [null,{...approval,customer:4},{...approval,client:'other'},{...approval,name:'Other'}])assert.ok((await run(wrong)).issues.includes('confirmar entidade e NIF'));
});
