import {createHash,randomBytes} from 'node:crypto';
import {appOrigins,backendConfig} from './config.mjs';
import {cookies,identify,response,failure,sb} from './supabase.mjs';
import {HttpError,sameOrigin,uuid} from './validation.mjs';
import {fullAdmin} from './workspace-model.mjs';
import {draftMessage,profileOf,testInvoice,testPdf,mailFor,reminderFor,today,publicDoc} from './portal-finance.mjs';
const hash=v=>createHash('sha256').update(v).digest('hex');
const cookie='__Host-cc-client';
const setSession=(res,v)=>res.setHeader('Set-Cookie',cookie+'='+v+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age='+(v?3300:0));
function deny(status,message){throw new HttpError(status,message)}
async function service(path,method='GET',body){
 const key=process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
 if(!key)deny(503,'Serviço indisponível.');
 const r=await fetch(backendConfig().url+(path.startsWith('/')?path:'/rest/v1/'+path),{method,headers:{apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+key}),Prefer:'return=representation','Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(10000)});
 if(r.status===409)deny(409,'Já existe um registo com estes dados. Atualiza a lista antes de repetir.');
 if(!r.ok)deny(503,'Não foi possível guardar ou consultar o registo.');
 return r.json();
}
const accounts='cc_portal_accounts',docs='cc_portal_invoices';
const cols='id,email,profile,activated_at,revoked,invite_until';
async function limit(req){
 const ip=String(req.headers['x-vercel-forwarded-for']||req.socket?.remoteAddress||'unknown').split(',')[0];
 if(!await service('rpc/cc_portal_limit','POST',{k:hash(ip)}))deny(429,'Demasiadas tentativas. Tenta novamente mais tarde.');
}
async function owner(req){
 const token=cookies(req)[cookie];if(!token)deny(401,'Inicia sessão na área de cliente.');
 const user=await sb('/auth/v1/user',{token});
 if(!user?.id||!user.email_confirmed_at)deny(403,'Acesso indisponível.');
 return accountFor(user);
}
async function accountFor(user){
 const [a]=await service(accounts+'?user_id=eq.'+uuid(user.id)+'&revoked=eq.false&select='+cols);
 if(!a||a.email!==user.email?.toLowerCase())deny(403,'Esta conta não tem acesso à área de cliente.');
 return a;
}
async function documents(a){return service(docs+'?account_id=eq.'+uuid(a.id)+'&order=created_at.desc')}
async function getAccount(id){
 const [a]=await service(accounts+'?id=eq.'+uuid(id)+'&revoked=eq.false');
 if(!a||!a.test_only)deny(404,'Conta indisponível.');return a;
}
async function deliver(email,mail,key,doc){
 const secret=process.env.RESEND_API_KEY?.trim();
 if(!secret)deny(503,'Configura RESEND_API_KEY em produção para ativar o envio.');
 const attachments=doc?[{filename:doc.number.replace('/','-')+'.pdf',content:(await testPdf(doc)).toString('base64')}]:[];
 const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json','Idempotency-Key':key},
 body:JSON.stringify({from:'Blendd | Faturação <faturacao@blendd.pt>',to:[email],reply_to:'joaosousa@blendd.pt',...mail,attachments}),redirect:'error',signal:AbortSignal.timeout(12000)});
 const data=await r.json().catch(()=>({}));
 if(!r.ok||!data.id)deny(502,'O envio não foi confirmado pelo Resend. Consulta o histórico antes de repetir.');return data.id;
}
async function invite(email,origin){
 if(typeof email!=='string'||email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email))deny(400,'Email inválido.');
 const code=randomBytes(32).toString('hex');
 const [a]=await service(accounts,'POST',{email:email.toLowerCase(),invite_hash:hash(code),invite_until:new Date(Date.now()+72*3600000).toISOString()});
 return {id:a.id,url:origin+'/cliente.html#convite='+code};
}
function previewMail(mail){return {subject:mail.subject,html:mail.html}}
export default async function portal(req,res){
 try{
 if(process.env.VERCEL_ENV!=='production')deny(403,'Utilize a versão de produção.');
 if(req.method!=='POST')deny(405,'Método inválido.');
 sameOrigin(req,appOrigins());const origin=appOrigins()[0];
 const b=req.body||{},action=b.action;
 if(['admin.invite','admin.send','admin.create'].includes(action))deny(403,'Modo interno. Convites, publicação e envios estão bloqueados.');
 const ok=data=>response(res,200,data);
 if(action==='logout'){setSession(res,'');return ok({ok:true})}
 if(['activate','login','check'].includes(action)){
  await limit(req);
  if(action!=='check'&&(typeof b.password!=='string'||b.password.length<12||b.password.length>128))deny(400,'Utiliza uma palavra-passe entre 12 e 128 caracteres.');
  let email=b.email;
  if(action!=='login'){
   if(!/^[a-f0-9]{64}$/.test(b.code||''))deny(400,'Convite inválido.');
   const where='?invite_hash=eq.'+hash(b.code)+'&user_id=is.null&revoked=eq.false&invite_until=gt.'+encodeURIComponent(new Date().toISOString());
   const [a]=await service(accounts+where+'&select=id,email');
   if(!a)deny(410,'Convite expirado ou já utilizado. Se já ativaste a conta, entra com a tua palavra-passe.');
   if(action==='check')return ok({email:a.email});
   const profile=profileOf(b.profile);email=a.email;
   const user=await service('/auth/v1/admin/users','POST',{email,password:b.password,email_confirm:true});
   const [saved]=await service(accounts+where,'PATCH',{user_id:uuid(user.id),profile,activated_at:new Date().toISOString(),invite_hash:null,invite_until:null});
   if(!saved)deny(409,'Convite indisponível.');
  }
  if(typeof email!=='string'||email.length>254)deny(400,'Email inválido.');
  const auth=await sb('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password:b.password}}).catch(()=>deny(401,'Confirma o email e a palavra-passe.'));
  const a=await accountFor(auth.user);setSession(res,auth.access_token);
  return ok({account:a,docs:(await documents(a)).map(publicDoc)});
 }
 const admin=typeof action==='string'&&action.startsWith('admin.');
 if(admin){
  if(!fullAdmin((await identify(req)).memberships))deny(403,'Acesso reservado.');
  if(action==='admin.list')return ok({accounts:await service(accounts+'?select='+cols+'&order=created_at.desc'),mailReady:false,today:today()});
  if(action==='admin.invite')return ok(await invite(b.email,origin));
 }
 const a=admin?await getAccount(b.account):await owner(req);
 if(action==='me'||action==='admin.docs')return ok({account:admin?undefined:a,docs:(await documents(a)).map(publicDoc)});
 if(action==='profile'){
  const [saved]=await service(accounts+'?id=eq.'+a.id+'&revoked=eq.false&select='+cols,'PATCH',{profile:profileOf(b.profile)});
  return ok({account:saved});
 }
 if(action==='admin.revoke'){
  await service(accounts+'?id=eq.'+a.id,'PATCH',{revoked:true,invite_hash:null});return ok({ok:true});
 }
 if(action==='admin.create'){
  const [d]=await service(docs,'POST',testInvoice(a,b));return ok(publicDoc(d));
 }
 const list=await documents(a);
 const reminder=action==='admin.reminder';
 if(reminder)return ok(previewMail(reminderFor(list,a,origin)));
 const d=list.find(x=>x.id===b.id);
 if(!d)deny(404,'Documento indisponível.');
 if(action==='admin.pdf'||action==='pdf'){
  res.setHeader('Content-Type','application/pdf');res.setHeader('Content-Disposition','attachment; filename="'+d.number.replace(/[^A-Z0-9]/g,'-')+'.pdf"');return res.status(200).send(await testPdf(d));
 }
 if(action==='admin.draft')return ok({eml:await draftMessage(d,origin,a.email)});
 if(action==='admin.preview')return ok(previewMail(mailFor(d,origin)));
 if(action==='admin.send'){
  if(!process.env.RESEND_API_KEY)deny(503,'Configura o Resend antes do envio.');
  if(b.confirm!==d.number||!a.activated_at||d.sent_at||d.sending_at)deny(409,'Envio bloqueado. Verifica a ficha e o estado do envio.');
  const [claim]=await service(docs+'?id=eq.'+d.id+'&sending_at=is.null&sent_at=is.null','PATCH',{sending_at:new Date().toISOString()});
  if(!claim)deny(409,'Já existe um envio para este documento.');
  const id=await deliver(a.email,mailFor(d,origin),'cc-test-'+d.id,d);
  await service(docs+'?id=eq.'+d.id,'PATCH',{sent_at:new Date().toISOString(),provider_id:id});
  return ok({sent:true});
 }
 deny(400,'Pedido inválido.');
 }catch(e){failure(res,e)}
}
