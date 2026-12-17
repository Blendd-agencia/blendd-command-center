import {test} from 'node:test';
import assert from 'node:assert/strict';
import {billingPlan} from '../lib/billing.mjs';
import {draft,processDrafts} from '../lib/moloni.mjs';
const a={id:'a',company:'Blendd',kind:'retainers',confirmed:true,start:'2026-01',months:{},terms:[{from:'2026-01',mode:'Fixo',amount:100.50}],states:[],adjustments:{},billing:{day:'last',due:30,include:true,legalName:'Teste',description:'Serviço',nif:'123456789',email:'teste@example.org',tax:'23'}};
const config={company:1,series:2,services:{a:{customer:3,product:4,nif:'123456789'}},taxes:{23:5,0:6}};
const day='2026-12-31',period='2026-12';
test('base, IVA, vencimento e rascunho',()=>{
 const p=billingPlan(a,period);
 assert.deepEqual([p.net,p.vat,p.total,p.expiration],[10050,2312,12362,'2027-01-30']);
 assert.equal(draft(a,day,config).status,0);
});
test('fim de fevereiro e dia 1',()=>{
 assert.equal(billingPlan({...a,billing:{...a.billing,day:'custom',customDay:31}},'2028-02').date,'2028-02-29');
 assert.equal(billingPlan({...a,billing:{...a.billing,day:'1'}},period).date,'2026-12-01');
});
test('serviço pontual',()=>{
 const b={...a,kind:'oneoffs',terms:[],months:{[period]:{amount:250,status:'Previsto'}}};
 assert.equal(draft(b,day,config).products[0].price,250);
 assert.equal(draft(b,'2027-01-31',config),undefined);
});
test('horas só com aprovação mensal',()=>{
 const b={...a,terms:[{from:period,mode:'Horas',rate:40}],adjustments:{[period]:{hours:2.5}}};
 assert.equal(draft(b,day,config),undefined);
 b.adjustments[period].approved=true;
 assert.equal(draft(b,day,config).products[0].qty,2.5);
 assert.equal(draft(b,'2027-01-31',config),undefined);
});
test('exclusões, dados incompletos e divergência de NIF',()=>{
 for(const patch of [{company:'UP'},{kind:'fixed'},{confirmed:false},{archived:true},{states:[{from:period,status:'Suspenso'}]},{adjustments:{[period]:{status:'Recebido'}}},...[{include:false},{email:''},{nif:'999999999'},{tax:'0'},{day:'1'}].map(b=>({billing:{...a.billing,...b}}))])
 assert.equal(draft({...a,...patch},day,config),undefined);
});
test('sem duplicação em concorrência ou após timeout',async()=>{
 for(const timeout of [true,false]){
  let locked=false,calls=0,saved;
  const store={reserve:async()=>locked?false:locked=true,finish:async(k,id)=>{saved=id}};
  const run=()=>processDrafts([a],day,config,store,async()=>{calls++;if(timeout)throw Error();return {valid:1,document_id:77}});
  await Promise.all([run(),run()]);await run();
  assert.equal(calls,1);assert.equal(saved,timeout?undefined:77);
 }
});
import {invoiceMessage,servicePeriod} from '../lib/billing.mjs';
import {setupBilling} from '../lib/billing-setup.mjs';
test('emissão de janeiro usa dezembro e reserva por serviço',async()=>{
 const b={...a,billing:{...a.billing,day:'1',serviceMonth:'previous'},adjustments:{'2026-12':{amount:840},'2027-01':{amount:300}}};
 const doc=draft(b,'2027-01-01',config);
 assert.equal(doc.products[0].price,840);
 assert.equal(doc.expiration_date,'2027-01-31');
 assert.equal(doc.products[0].summary,'Período de serviço 2026-12');
 let key;
 await processDrafts([b],'2027-01-01',config,{reserve:k=>{key=k;return false}});
 assert.equal(key.period,'2026-12');
 assert.match(invoiceMessage(billingPlan(b,'2027-01')).body,/dezembro de 2026/);
 assert.equal(servicePeriod({...a,billing:{serviceMonth:'next'}},'2026-12'),'2027-01');
});
test('nota mensal obrigatória nunca permite automação',()=>{
 const b={...a,billing:{...a.billing,requiresPO:true,purchaseOrder:'old'},orders:{[period]:'NE-1'}};
 assert.equal(billingPlan(b,period).po,'NE-1');
 assert.equal(draft(b,day,config),undefined);
 assert.ok(billingPlan(b,'2027-01').issues.includes('nota de encomenda em falta'));
 assert.equal(billingPlan(b,'2027-01').po,'');
});
test('ativação única e serviço horário sem tarifa ou horas',()=>{
 const db={finance:[],clients:[]};
 const rules={version:'cycle1',items:[{id:'a',create:true,name:'Exemplo',start:period,hourly:true,period:'previous',day:'1'}]};
 setupBilling(db,rules);setupBilling(db,rules);
 assert.equal(db.clients.length,1);assert.equal(db.finance.length,1);
 assert.ok(billingPlan(db.finance[0],'2027-01').issues.includes('validar horas'));
});

test('descrição final é calculada na emissão e não volta a descontar o período do serviço',()=>{
 const b={...a,billing:{...a.billing,day:'1',serviceMonth:'previous',description:'Serviços de Gestão de Marketing Digital | [mês anterior]'}};
 const line=draft(b,'2027-01-01',config).products[0];
 assert.equal(line.name,'Serviços de Gestão de Marketing Digital | dezembro de 2026');
 assert.equal(line.summary,'');
 assert.equal(draft(b,'2027-02-01',config).products[0].name,'Serviços de Gestão de Marketing Digital | janeiro de 2027');
 assert.equal(b.billing.description,'Serviços de Gestão de Marketing Digital | [mês anterior]');
});
test('descrição em inglês e múltiplos marcadores',()=>{
 const b={...a,communicationLanguage:'en',billing:{...a.billing,day:'1',description:'Digital Marketing | [mês atual]'}};
 const line=draft(b,'2027-01-01',config).products[0];
 assert.equal(line.name,'Digital Marketing | January 2027');
 assert.equal(line.summary,'');
 b.billing.description='[MÊS ANTERIOR] / [ mes corrente ] / [mês atual]';
 assert.equal(draft(b,'2027-01-01',config).products[0].name,'December 2026 / January 2027 / January 2027');
});
test('bloqueia marcadores incompletos antes de contactar a Moloni',()=>{
 for(const description of ['Exemplo [mês futuro]','Serviço [mês anterior','{mês atual}','x'.repeat(488)+'[mês atual]']){
  const b={...a,billing:{...a.billing,description}};
  assert.equal(draft(b,day,config),undefined);
 }
});
import {setupDescriptions} from '../lib/billing-setup.mjs';
test('configuração inicial respeita as edições do administrador e mantém o ciclo desligado',()=>{
 const db={finance:[{...a,clientId:'c',billing:{include:false,description:'',serviceMonth:'current'}}],clients:[{id:'c',company:'Blendd'}]};
 const rules={items:[{id:'a',clientId:'c',period:'current',before:'',language:'en',description:'Digital Marketing | [mês atual]'}]};
 const b=db.finance[0].billing;
 b.description='Alteração';setupDescriptions(db,rules);assert.equal(b.description,'Alteração');
 b.description='';setupDescriptions(db,rules);assert.equal(db.clients[0].communicationLanguage,'en');assert.equal(b.description,rules.items[0].description);assert.equal(b.include,false);
 b.description='';setupDescriptions(db,rules);assert.equal(b.description,'');
});
