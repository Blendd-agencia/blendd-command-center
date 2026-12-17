import {billingPlan,servicePeriod} from './billing.mjs';
const id=n=>Number.isSafeInteger(n)&&n>0;
export function draft(a,day,config){
 if(a.company!=='Blendd'||!a.id||!['retainers','oneoffs'].includes(a.kind))return;
 const p=billingPlan(a,day.slice(0,7));
 if(!p.ready||p.date!==day)return;
 const mapping=config.services?.[a.id];
 const tax_id=config.taxes?.[p.tax];
 if(!mapping||mapping.nif!==p.nif||![config.company,config.series,mapping.customer,mapping.product].every(id)||(!id(tax_id)&&!(tax_id===0&&p.tax==='0')))return;
 if(p.tax==='0'&&!/^M\d{2}$/.test(p.reason))return;
 return {company_id:config.company,document_set_id:config.series,customer_id:mapping.customer,
  date:day,expiration_date:p.expiration,status:0,our_reference:'CC-'+a.id+'-'+p.period,your_reference:p.po,
  products:[{product_id:mapping.product,name:p.service,summary:p.hasMonth?'':(p.language==='en'?'Service period ':'Período de serviço ')+p.period,
   qty:p.hours==null?1:Number(p.hours),price:p.hours==null?p.net/100:Number(p.rate),
   taxes:tax_id===0?[]:[{tax_id,order:1,cumulative:0}],...(p.tax==='0'?{exemption_reason:p.reason}:{})}]};
}
export async function processDrafts(accounts,day,config,store,send){
 const result={created:0,review:0,skipped:0};
 for(const a of accounts){
  const payload=draft(a,day,config);
  if(!payload){if(a.company==='Blendd'&&['retainers','oneoffs'].includes(a.kind)){const p=billingPlan(a,day.slice(0,7));if(p.ready&&p.date===day){result.review++;continue}}result.skipped++;continue}
  const key={account:a.id,period:servicePeriod(a,day.slice(0,7))};
  if(!await store.reserve(key)){result.skipped++;continue}
  try{
   const r=await send(payload);
   if(Number(r.valid)!==1||!id(Number(r.document_id)))throw Error();
   await store.finish(key,Number(r.document_id));
   result.created++;
  }catch{result.review++} // A timeout may already have created a draft. Keep the reservation.
 }
 return result;
}

