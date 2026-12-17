import test from 'node:test';
import assert from 'node:assert/strict';
import {setupJanuary} from '../lib/billing-setup.mjs';
import {billingPlan} from '../lib/billing.mjs';
import {retainHistory} from '../lib/moloni-catalog.mjs';

test('primeiro ciclo preserva dezembro, edições e bloqueios',()=>{
 const a={company:'Blendd',id:'s',name:'A',kind:'retainers',clientId:'c',months:{},terms:[],adjustments:{},billing:{include:false,description:'',due:30,day:'1',serviceMonth:'current'}};
 const db={finance:[a],clients:[{company:'Blendd',id:'c'}]};
 const rules={items:[{id:'s',name:'A',kind:'retainers',clientId:'c',before:'',day:'1',period:'current',shared:{serviceMonth:'previous'},source:{number:1},language:'en',mapping:{customer:1},fields:{description:'Service | [mês anterior]',tax:'23'}}]};
 setupJanuary(db,rules);
 assert.equal(a.billing.include,false);
 assert.equal(billingPlan({...a,communicationLanguage:db.clients[0].communicationLanguage},'2027-01').service,'Service | December 2026');
 assert.ok(billingPlan(a,'2026-12').issues.includes('anterior ao primeiro ciclo'));
 a.billing.description='Editado';
 setupJanuary(db,rules);
 assert.equal(a.billing.description,'Editado');
});
test('consulta mantém detalhes ao mudar de ano sem misturar empresas ou recuperar anuladas',()=>{
 const old={company_id:2,nif:'1',year:2026,invoices:[{id:2,date:'2026-12-01',customer:3,status:1,lines:[{name:'Service'}]}]};
 const data={...old,invoices:[{...old.invoices[0],lines:null,status:2}]};
 retainHistory(data,old);
 assert.equal(data.invoices[0].lines,null);
 const next={...old,year:2027,invoices:[]};
 retainHistory(next,{...old,company_id:1});
 assert.equal(next.invoices.length,0);
 retainHistory(next,old);
 assert.deepEqual(next.invoices,old.invoices);
});

import {applyCycleCorrections} from '../lib/billing-setup.mjs';
test('as correções só alteram a avença indicada e nunca somam pendências ao ciclo',()=>{
 const a={company:'Blendd',id:'s',name:'A',kind:'retainers',clientId:'c',months:{'2026-12':{amount:10,status:'Previsto'}},terms:[{from:'2027-01',amount:10,mode:'Fixo'}],adjustments:{},billing:{include:false,serviceMonth:'previous'},moloni:{customer:1}};
 const db={finance:[a],clients:[{company:'Blendd',id:'c',billing:{moloniCustomer:1}}]};
 const rules={corrections:[{id:'s',client:'c',customer:1,old:10,amount:20,pending:['2026-11']}]};
 applyCycleCorrections(db,rules);
 assert.equal(billingPlan(a,'2027-01').net,2000);
 assert.equal(a.terms[0].amount,20);
 assert.equal(a.billing.include,false);
 a.pendingPeriods[0].done=true;
 applyCycleCorrections(db,rules);
 assert.equal(a.pendingPeriods[0].done,true);
});
test('o preço mensal confirmado só produz efeitos em janeiro',()=>{
 const a={company:'Blendd',id:'s',kind:'retainers',clientId:'c',months:{},terms:[{from:'2026-12',amount:0,mode:'Horas',rate:0}],adjustments:{},billing:{include:false,serviceMonth:'current'},moloni:{customer:1},januarySource:{price:120}};
 const db={finance:[a],clients:[{company:'Blendd',id:'c',billing:{moloniCustomer:1}}]};
 const r={id:'s',client:'c',customer:1,monthlyFrom:'2027-01'};
 const rules={corrections:[r]};
 applyCycleCorrections(db,rules);
 r.monthlyAmount=120;
 applyCycleCorrections(db,rules);
 assert.equal(billingPlan(a,'2026-12').net,0);
 assert.equal(billingPlan(a,'2027-01').net,12000);
 assert.equal(billingPlan(a,'2027-02').net,12000);
 assert.equal(a.billing.include,false);
});
