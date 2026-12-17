import {syncCatalog} from '../lib/moloni-catalog.mjs';
import portal from '../lib/portal-api.mjs';
import {exchangeCode} from '../lib/moloni-authorization.mjs';
import {identify,response,failure} from '../lib/supabase.mjs';
import {backendConfig,appOrigins} from '../lib/config.mjs';
import {fullAdmin} from '../lib/workspace-model.mjs';
import {HttpError,sameOrigin} from '../lib/validation.mjs';
import {processDrafts} from '../lib/moloni.mjs';
const env=process.env;
async function request(url,options={},reserve=false){
 const r=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(8000)});
 if(reserve&&r.status===409)return false;
 if(!r.ok)throw Error('Upstream error');
 return r.status===204?true:r.json();
}
function db(path,method='GET',body,reserve=false){
 const key=env.SUPABASE_SERVICE_ROLE_KEY?.trim();
 if(!key)throw Error('Missing configuration');
 return request(backendConfig().url+'/rest/v1/cc_'+path,{method,headers:{apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+key}),
  'Content-Type':'application/json',Prefer:'return=representation'+(path==='moloni_auth'?',resolution=merge-duplicates':'')},
  body:JSON.stringify(body)},reserve);
}
async function refresh(){
 const [saved]=await db('moloni_auth?select=refresh_token');
 const refresh_token=saved?.refresh_token||env.MOLONI_REFRESH_TOKEN;
 if(!refresh_token)throw Error();
 const query=new URLSearchParams({grant_type:'refresh_token',client_id:env.MOLONI_CLIENT_ID.trim(),client_secret:env.MOLONI_CLIENT_SECRET.trim(),refresh_token});
 const grant=await request('https://api.moloni.pt/v1/grant/?'+query);
 if(!grant.access_token||!grant.refresh_token)throw Error();
 await db('moloni_auth','POST',{singleton:true,refresh_token:grant.refresh_token});
 return grant.access_token;
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(req.query?.portal==='1')return portal(req,res);
 try{
  if(req.method==='POST'){
   sameOrigin(req,appOrigins());
   if(req.body?.action==='catalog.job'&&env.VERCEL_ENV==='production'&&typeof req.body.job==='string')return response(res,200,await syncCatalog(db,refresh,req.body.job));
   if(!fullAdmin((await identify(req)).memberships))throw new HttpError(403,'Acesso reservado.');
   if(env.VERCEL_ENV!=='production'||!env.MOLONI_CLIENT_ID||!env.MOLONI_CLIENT_SECRET||!env.SUPABASE_SERVICE_ROLE_KEY)throw new HttpError(503,'Falta configurar a ligação na Vercel.');
   if(req.body?.action==='catalog.sync')return response(res,200,await syncCatalog(db,refresh));
   if(req.body?.action==='catalog.read')return response(res,200,(await db('moloni_catalog?select=data,synced'))[0]);
   const redirect_uri=appOrigins()[0]+'/moloni.html',client_id=env.MOLONI_CLIENT_ID.trim();
   // Check storage before consuming a single-use code.
   let stored;
   try{stored=await db('moloni_auth?select=singleton&limit=1');}
   catch{throw new HttpError(503,'Não foi possível aceder ao Supabase. Verifica a chave de servidor e as permissões da tabela de autorizações. O código não foi enviado à Moloni.');}
   if(req.body?.action==='authorize'){
    const q=new URLSearchParams({response_type:'code',client_id,redirect_uri});
    return response(res,200,{stored:stored.length>0,url:'https://www.moloni.pt/ac/root/oauth/?'+q});
   }
   const code=req.body?.code;
   if(req.body?.action!=='connect'||typeof code!=='string'||!code.trim()||code.length>1024)throw new HttpError(400,'Código inválido.');
   if(env.MOLONI_MODE==='draft')throw new HttpError(409,'Desliga o agendamento antes de mudar de conta.');
   const refresh_token=await exchangeCode({grant_type:'authorization_code',client_id,client_secret:env.MOLONI_CLIENT_SECRET.trim(),redirect_uri,code:code.trim()});
   try{
    const rows=await db('moloni_auth','POST',{singleton:true,refresh_token});
    if(rows?.[0]?.singleton!==true)throw Error();
   }catch{throw new HttpError(503,'A Moloni aceitou o código, mas não foi possível confirmar a gravação no Supabase. Verifica a ligação antes de pedir outro código.');}
   return response(res,200,{connected:true});
  }
  if(req.method!=='GET')throw new HttpError(405,'Método não permitido.');
  const enabled=false && Boolean(env.VERCEL_ENV==='production'&&env.MOLONI_MODE==='draft'&&env.CRON_SECRET&&env.SUPABASE_SERVICE_ROLE_KEY&&env.MOLONI_CLIENT_ID&&env.MOLONI_CLIENT_SECRET&&env.MOLONI_CONFIG);
  if(!env.CRON_SECRET||req.headers.authorization!=='Bearer '+env.CRON_SECRET){
   if(!fullAdmin((await identify(req)).memberships))throw new HttpError(403,'Acesso reservado.');
   const period=req.query?.period;
   if(typeof period!=='string'||!/^\d{4}-(0[1-9]|1[012])$/.test(period))throw new HttpError(400,'Mês inválido.');
   const [y,m]=period.split('-').map(Number);
   const months=[-1,0,1].map(offset=>new Date(Date.UTC(y,m-1+offset,1)).toISOString().slice(0,7));
   const rows=env.SUPABASE_SERVICE_ROLE_KEY?await db('moloni_drafts?select=account,period,document_id&period=in.('+months.join(',')+')'):[];
   return response(res,200,{enabled,rows});
  }
  if(!enabled)return response(res,200,{enabled:false});
  const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon'}).format(new Date());
  const config=JSON.parse(env.MOLONI_CONFIG);
  if(!await db('moloni_runs','POST',{run_day:day},true))return response(res,200,{alreadyRun:true});
  const token=await refresh();
  const [row]=await db('workspace_states?scope=eq.Blendd&select=payload->finance');
  const result=await processDrafts(row.finance,day,config,{
   reserve:key=>db('moloni_drafts','POST',key,true),
   finish:async(key,document_id)=>{
    const filter=new URLSearchParams({account:'eq.'+JSON.stringify(key.account),period:'eq.'+key.period});
    const rows=await db('moloni_drafts?'+filter,'PATCH',{document_id});
    if(rows.length!==1)throw Error();
   }
  },payload=>request('https://api.moloni.pt/v1/invoices/insert/?json=true&access_token='+encodeURIComponent(token),
   {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}));
  return response(res,result.review?502:200,result);
 }catch(e){failure(res,e instanceof HttpError?e:new HttpError(503,'Verificar a configuração e os rascunhos do Moloni.'))}
}

