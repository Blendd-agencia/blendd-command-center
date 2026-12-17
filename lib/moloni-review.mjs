import {createHash} from 'node:crypto';
import {billingPlan} from './billing.mjs';
import {draft} from './moloni.mjs';
import {vat,readInvoice} from './moloni-catalog.mjs';
import {HttpError} from './validation.mjs';
const stop=m=>{throw new HttpError(409,m)};
const fingerprint=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
export function review(a,cycle,data,approved){
 if(!a||!/^\d{4}-(0[1-9]|1[012])$/.test(cycle)||a.company!=='Blendd'||!['retainers','oneoffs'].includes(a.kind))stop('Serviço inválido.');
 const b=a.billing||{},m=a.moloni||{},p=billingPlan(a,cycle);
 const c=data.customers.find(x=>x.id===b.moloniCustomer),product=data.products.find(x=>x.id===m.product),series=data.series.find(x=>x.id===m.series);
 const tax=data.taxes.find(x=>x.id===m.tax&&String(x.value)===p.tax);
 const issues=[...p.issues];
 if(p.excluded)issues.push(p.excluded);
 // The shared placeholder VAT number never identifies a customer by itself.
 const confirmed=approved&&approved.id===a.id&&approved.client===a.clientId&&approved.customer===c?.id&&
  approved.name===c?.name&&approved.country==='us'&&c?.country===approved.country&&b.country===c.country;
 if(!c||!c.nif||(c.nif==='999999990'&&!confirmed)||c.nif!==p.nif||c.name!==p.legal||m.customer!==c.id)issues.push('confirmar entidade e NIF');
 if(!product)issues.push('artigo');
 if(!series)issues.push('série');
 if(!tax&&!(m.tax===0&&p.tax==='0'&&/^M\d{2}$/.test(p.reason)))issues.push('confirmar IVA ou isenção');
 if(data.invoices.some(d=>d.reference==='CC-'+a.id+'-'+p.period))issues.push('referência já existente');
 if(data.warnings.some(w=>w.includes('Histórico')))issues.push('atualizar histórico');
 if(issues.length)return {p,issues};
 const payload=draft(a,p.date,{company:data.company_id,series:series.id,services:{[a.id]:{nif:c.nif,customer:c.id,product:product.id}},taxes:{[p.tax]:tax?.id||0}});
 if(!payload||payload.status!==0)stop('Não foi possível preparar o rascunho.');
 const summary={p,issues,product:product.name,customer:c.name,series:series.name};
 return {...summary,payload,proof:fingerprint({summary,payload})};
}
export async function internalAction(body,db,refresh,request){
 const [{data,synced}]=await db('moloni_catalog?select=data,synced');
 const [state]=await db('workspace_states?scope=eq.Blendd&select=payload->companyProfiles,payload->finance,payload->clients');
 if(!data||data.nif!==vat(state.companyProfiles.find(p=>p.company==='Blendd')?.nif))stop('Atualiza o catálogo da empresa.');
 if(body.action==='catalog.pdf'){
  const d=data.invoices.find(x=>x.id===body.id&&x.status===1);
  if(!d)stop('Fatura indisponível.');
  const token=await refresh();
  const current=await readInvoice(token,data.company_id,d.id);
  if(current.status!==1||d.customer&&current.customer!==d.customer)stop('Confirma o estado da fatura.');
  const result=await request('https://api.moloni.pt/v1/documents/getPDFLink/?json=true&access_token='+encodeURIComponent(token),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({company_id:data.company_id,document_id:d.id})});
  const u=new URL(result.url);
  if(u.protocol!=='https:'||!/(^|\.)moloni\.pt$/i.test(u.hostname)||u.username||u.password||u.searchParams.has('access_token'))stop('Endereço do PDF inválido.');
  return {url:u.href};
 }
 const account=state.finance.find(x=>x.id===body.account);
 const client=state.clients?.find(c=>c.id===account?.clientId&&c.company===account.company);
 const a=account&&{...account,communicationLanguage:client?.communicationLanguage||'pt'};
 const approved=a?.billing?.nif==='999999990'?
  (await db('billing_setup?scope=eq.january-Blendd&select=rules->approved'))[0]?.approved:null;
 const {payload,...result}=review(a,body.cycle,data,approved);
 if(body.action==='catalog.review')return result;
 if(body.action!=='catalog.draft'||!payload||result.proof!==body.proof||body.confirm!==a.id)stop('Revê os dados antes de criar o rascunho.');
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon'}).format(new Date());
 if(payload.date!==today||Date.now()-Date.parse(synced)>86400000)stop('Só é possível criar na data prevista, com a importação atualizada nas últimas 24 horas.');
 const token=await refresh();
 const call=(method,values)=>request('https://api.moloni.pt/v1/invoices/'+method+'/?json=true&access_token='+encodeURIComponent(token),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(values)});
 const existing=await call('getAll',{company_id:data.company_id,customer_id:payload.customer_id,our_reference:payload.our_reference});
 if(!Array.isArray(existing)||existing.length)stop('Confirma a referência na Moloni antes de avançar.');
 const key={account:a.id,period:result.p.period};
 if(!await db('moloni_drafts','POST',key,true))stop('Já existe um pedido para este período. Verifica na Moloni.');
 try{
  const r=await call('insert',payload);
  if(+r.valid!==1||!Number.isSafeInteger(+r.document_id)||+r.document_id<1)throw Error();
  const record=await readInvoice(token,data.company_id,+r.document_id);
  if(record.status!==0||record.customer!==payload.customer_id)throw Error();
  const filter=new URLSearchParams({account:'eq.'+JSON.stringify(a.id),period:'eq.'+key.period,document_id:'is.null'});
  const saved=await db('moloni_drafts?'+filter,'PATCH',{document_id:+r.document_id});
  if(saved.length!==1)throw Error();
  return {id:+r.document_id};
 }catch{stop('Resultado por confirmar. A repetição está bloqueada. Verifica o documento na Moloni.')}
}
