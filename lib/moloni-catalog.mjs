import {HttpError} from './validation.mjs';
export const vat=s=>String(s||'').trim().toUpperCase().replace(/\s/g,'').replace(/^PT(?=\d{9}$)/,'');
const allowed=new Set(['companies','customers','taxes','documentSets','productCategories','products','invoices']);
const id=n=>Number.isSafeInteger(+n)&&+n>0?+n:0;
const text=s=>String(s??'').trim().slice(0,250);
export async function collect(token,nif,send=fetch){
 let company_id;
 async function read(name,args={}){
  if(!allowed.has(name))throw Error();
  try{
   const r=await send('https://api.moloni.pt/v1/'+name+'/getAll/?json=true&access_token='+encodeURIComponent(token),{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({company_id,...args}),redirect:'error',signal:AbortSignal.timeout(12000)});
   const rows=await r.json();
   if(!r.ok||!Array.isArray(rows))throw Error();
   return rows;
  }catch{throw new HttpError(502,'Falha de leitura na Moloni ('+name+').')}
 }
 async function pages(name,field,args={}){
  const list=[],seen=new Set();
  for(let offset=0;offset<10000;offset+=50){
   const rows=await read(name,{...args,offset,qty:50});
   for(const row of rows){
    const key=id(row[field]);if(!key||seen.has(key))throw new HttpError(502,'Página inválida ('+name+').');
    seen.add(key);list.push(row);
   }
   if(rows.length<50)return list;
  }
  throw new HttpError(502,'Importação demasiado extensa. Mantida a última versão.');
 }
 const match=(await read('companies')).filter(c=>vat(c.vat)===vat(nif));
 if(!/^\d{9}$/.test(vat(nif))||match.length!==1||!id(match[0].company_id))throw new HttpError(409,'Não foi possível identificar uma única empresa pelo NIF da Blendd.');
 company_id=id(match[0].company_id);
 const customers=(await pages('customers','customer_id')).map(c=>({id:+c.customer_id,name:text(c.name),nif:vat(c.vat),email:text(c.email||c.contact_email),address:text(c.address),postal:text(c.zip_code),city:text(c.city),country:text(c.country?.iso_3166_1)}));
 const taxes=(await read('taxes')).map(t=>({id:id(t.tax_id),name:text(t.name),value:Number(t.value),zone:text(t.fiscal_zone)}));
 const series=(await read('documentSets')).map(s=>({id:id(s.document_set_id),name:text(s.name)}));
 const products=[],warnings=[];
 try{
  const queue=[0],seen=new Set(queue);
  for(const parent_id of queue){
   for(const c of await read('productCategories',{parent_id})){
    const category_id=id(c.category_id);
    if(!category_id||seen.has(category_id))continue;
    seen.add(category_id);
    if(Number(c.num_categories)!==0)queue.push(category_id);
    if(Number(c.num_products)===0)continue;
    for(const p of await pages('products','product_id',{category_id}))products.push({id:+p.product_id,name:text(p.name),ref:text(p.reference)});
   }
  }
 }catch{warnings.push('Catálogo de artigos incompleto.')}
 const year=new Date().getUTCFullYear();
 let invoices=[];
 try{
  invoices=(await pages('invoices','document_id',{year})).map(d=>({id:+d.document_id,customer:id(d.customer_id),entity:text(d.entity_name),nif:vat(d.entity_vat),number:text(d.number),series:text(d.document_set?.name),date:text(d.date).slice(0,10),due:text(d.expiration_date).slice(0,10),total:Number(d.net_value),status:Number(d.status),reference:text(d.our_reference)}));
 }catch{warnings.push('Histórico de faturas indisponível.')}
 // The list endpoint can omit customer_id. Never infer identity from a generic VAT number.
 const recent=new Set();
 for(const inv of [...invoices].filter(d=>d.status===1&&d.entity).sort((a,b)=>b.date.localeCompare(a.date))){
  if(recent.has(inv.entity))continue;
  if(recent.size>=15)break;
  recent.add(inv.entity);
  try{
   const detail=await readInvoice(token,company_id,inv.id,send);
   Object.assign(inv,detail);
  }catch{warnings.push('Algumas linhas de fatura precisam de consulta individual.');break}
 }
 return {company_id,nif:vat(nif),year,customers,products,taxes,series,invoices,warnings};
}
export async function syncCatalog(db,refresh){
 const now=new Date().toISOString();
 const where='moloni_catalog?singleton=eq.true&locked_until=lt.'+encodeURIComponent(now);
 const rows=await db(where+'&select=data','PATCH',{locked_until:new Date(Date.now()+150000).toISOString(),job_hash:null,job_until:null});
 if(!rows.length)throw new HttpError(409,'Operação indisponível ou já em curso.');
 try{
  const [state]=await db('workspace_states?scope=eq.Blendd&select=payload->companyProfiles');
  const nif=state.companyProfiles.find(p=>p.company==='Blendd')?.nif;
  if(!nif)throw new HttpError(409,'Falta o NIF na ficha da Blendd.');
  let token;try{token=await refresh()}catch{throw new HttpError(502,'Não foi possível renovar a autorização da Moloni.')}
  const data=await collect(token,nif);
  retainHistory(data,rows[0].data);
  const synced=new Date().toISOString();
  await db('moloni_catalog?singleton=eq.true&select=singleton','PATCH',{data,synced});
  return {data,synced};
 }finally{await db('moloni_catalog?singleton=eq.true&select=singleton','PATCH',{locked_until:'-infinity'})}
}
export async function readInvoice(token,company_id,document_id,send=fetch){
 const r=await send('https://api.moloni.pt/v1/invoices/getOne/?json=true&access_token='+encodeURIComponent(token),{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({company_id,document_id}),redirect:'error',signal:AbortSignal.timeout(8000)});
 const d=await r.json();
 if(!r.ok||!id(document_id)||id(d.document_id)!==document_id||!id(d.customer_id))throw new HttpError(502,'Documento não confirmado pela Moloni.');
 return {customer:id(d.customer_id),status:Number(d.status),lines:(d.products||[]).map(p=>({product:id(p.product_id),name:text(p.name),summary:text(p.summary),qty:Number(p.qty),price:Number(p.price),taxes:(p.taxes||[]).map(t=>id(t.tax_id)),reason:text(p.exemption_reason)}))};
}

// A refresh only fetches line details for a small recent subset.
export function retainHistory(data,prior){
 if(!prior||prior.company_id!==data.company_id||prior.nif!==data.nif)return;
 const existing=new Map(prior.invoices.map(x=>[x.id,x]));
 for(const d of data.invoices){
  const old=existing.get(d.id);
  if(old&&old.customer===d.customer&&old.status===1&&d.status===1&&!d.lines&&old.lines)d.lines=old.lines;
  existing.delete(d.id);
 }
 for(const d of existing.values())if(d.date.startsWith('2026-')&&data.year>2026)data.invoices.push(d);
}
