(()=>{
'use strict';
const $=q=>document.querySelector(q),app=$('#app'),modal=$('dialog'),hash=new URLSearchParams(location.hash.slice(1)),admin=hash.has('gestao');
let code=hash.get('convite'),account,docs=[],accounts=[],tab='finance',filter='Todas',selected=new Set(),ready=false,today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon'}).format(new Date()),timer;
if(code)history.replaceState(null,'',location.pathname);
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const money=n=>new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'}).format(n/100);
const date=d=>d.slice(0,10).split('-').reverse().join('/');
const logo='<img src="/brand/blendd-logo.png" alt="Blendd">';
const button=(k,label,cls='ghost')=>`<button type="button" class="${cls}" data-action="${k}">${label}</button>`;
function notify(msg){
 if(modal.open){modal.querySelector('.error').textContent=msg;return}
 const el=$('[role=status]');el.textContent=msg;el.hidden=false;clearTimeout(timer);timer=setTimeout(()=>el.hidden=true,6500)
}
async function call(action,data={}){
 const r=await fetch('/api/billing?portal=1',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,action}),signal:AbortSignal.timeout(25000)});
 if(r.ok&&r.headers.get('content-type')?.includes('application/pdf'))return r.blob();
 const result=await r.json();if(!r.ok){if(r.status===401&&!admin&&!code){modal.close();login()}throw Error(result.error||'Operação indisponível.')}return result;
}
const field=(key,label,value='',type='text',attrs='')=>`<label>${label}<input required type="${type}" name="${key}" value="${esc(value)}" maxlength="150" ${attrs}></label>`;
function profile(p={}){
 return `<div class="grid">${[['contact','Pessoa de contacto'],['company','Nome da empresa'],['nif','NIF fictício'],['address','Morada'],['postal','Código postal'],['city','Localidade'],['country','País']].map(([k,l])=>field(k,l,p[k])).join('')}<label>Idioma dos emails<select name="language"><option value="pt">Português</option><option value="en" ${p.language==='en'?'selected':''}>English</option></select></label></div>`;
}
const note='<span class="tag">Ambiente de teste · Sem valor fiscal</span>';
function gate(title,body,small=false){app.innerHTML=`<main class="gate ${small?'login':''}"><header>${logo}</header><div class="panel">${note}<h1>${title}</h1>${body}</div></main>`}
function login(){gate('Área de cliente',`<form id="login">${field('email','Email','','email','autocomplete="username"')}${field('password','Palavra-passe','','password','autocomplete="current-password" maxlength="128"')}<button>Entrar</button></form>`,true)}
function join(email){
 gate('Criar conta',`<p>Preenche a ficha com dados fictícios. Usa uma palavra-passe exclusiva para este teste.</p><form id="activate">${field('email','Email do convite',email,'email','readonly autocomplete="username"')}${profile()}<div class="grid">${field('password','Palavra-passe · mínimo 12 caracteres','','password','minlength="12" autocomplete="new-password"')}${field('repeat','Confirmar palavra-passe','','password','minlength="12" autocomplete="new-password"')}</div><button>Criar conta e consultar faturas</button></form>`)
}
function dialog(title,html){modal.setAttribute('aria-label',title);modal.innerHTML=`<div class="row"><h2>${esc(title)}</h2>${button('close','Fechar ×')}</div>${html}<div role="alert" class="error"></div>`;if(!modal.open)modal.showModal()}
const state=d=>d.total===d.paid?'Paga':d.due<today?'Vencida':'Em aberto';
const sum=rows=>rows.reduce((s,d)=>s+d.total-d.paid,0);
const active=()=>docs.filter(d=>filter==='Todas'||state(d)===filter);
function finance(){
 const picked=docs.filter(d=>selected.has(d.id));
 return `<div class="cards">${[['Total por pagar',docs],['Dentro do prazo',docs.filter(d=>state(d)==='Em aberto')],['Vencido',docs.filter(d=>state(d)==='Vencida')]].map(([l,rows])=>`<div class="card"><small>${l}</small><b>${money(sum(rows))}</b></div>`).join('')}</div>
 <div class="panel"><div class="row"><h2>Faturas</h2><select class="compact" id="filter" aria-label="Filtrar faturas">${['Todas','Em aberto','Vencida','Paga'].map(s=>`<option ${s===filter?'selected':''}>${s}</option>`).join('')}</select></div>
 ${!docs.length?'<p class="line">Ainda não há faturas. Os documentos de teste ficarão disponíveis aqui assim que forem criados.</p>':`
 <div class="pick row"><b aria-live="polite" class="selection-count">${picked.length?(picked.length===1?'1 selecionada':picked.length+' selecionadas')+' · '+money(sum(picked)):'Nenhuma fatura selecionada'}</b><div class="actions">${button('select','Selecionar pendentes','link')}${picked.length?button('clear','Limpar','link'):''}${picked.length?button('review','Rever seleção',''):''}</div></div>
 <table class="docs"><thead><tr><th>Documento</th><th>Vencimento</th><th>Total</th><th>Por pagar</th><th>Estado</th><th></th></tr></thead><tbody>${active().map(d=>`<tr><td><input type="checkbox" aria-label="Selecionar ${esc(d.number)}" data-id="${d.id}" ${selected.has(d.id)?'checked':''} ${state(d)==='Paga'?'disabled':''}> <b>${esc(d.number)}</b><small>${date(d.issued)} · ${esc(d.service)}</small></td><td data-label="Vencimento">${date(d.due)}</td><td data-label="Total">${money(d.total)}</td><td data-label="Por pagar"><b>${money(d.total-d.paid)}</b></td><td><span class="pill ${state(d)==='Paga'?'ok':state(d)==='Vencida'?'late':''}">${state(d)}</span></td><td>${button('detail:'+d.id,'Detalhe','link')} &nbsp; ${button('pdf:'+d.id,'PDF ↓','link')}</td></tr>`).join('')}</tbody></table>${!active().length?'<p>Sem documentos para este filtro. '+button('reset','Limpar filtro','link')+'</p>':''}`}</div>`;
}
function dashboard(){
 const p=account.profile;
 const tabs={finance:'Faturas e pagamentos',ledger:'Conta corrente',profile:'Dados de faturação'};
 let body=finance();
 if(tab==='ledger'){
  let balance=0;
  body='<div class="panel"><h2>Movimentos</h2>'+[...docs].reverse().map(d=>{balance+=d.total-d.paid;return `<div class="row line"><div><b>${esc(d.number)}</b><small>${date(d.issued)} · ${esc(d.service)}</small></div><div>${money(d.total)}<small>Pago · ${money(d.paid)} | Saldo · ${money(balance)}</small></div></div>`}).join('')+'<div class="row line">Saldo atual<b>'+money(balance)+'</b></div></div>';
 }
 if(tab==='profile')body=`<div class="panel"><p>As alterações aplicam-se aos próximos documentos.</p><form id="profile">${profile(p)}<button>Guardar dados</button></form></div>`;
 app.innerHTML=`<div class="page"><div class="mobile">${logo}${button('menu','☰ Menu','')}</div><aside id="portal-menu" aria-label="Menu de cliente"><div class="mobile">${button('menu','Fechar ×','')}</div>${logo}<section><b>${esc(p.company)}</b><small>${esc(p.contact)}</small></section><nav aria-label="Área de cliente">${Object.entries(tabs).map(([k,v])=>button(k,v,tab===k?'active':'')).join('')}</nav><footer><small>${esc(account.email)}</small>${button('logout','Terminar sessão','')}</footer></aside><main class="wrap">${note}<div class="row"><h1>${tabs[tab]}</h1>${button('reload','Atualizar')}</div>${body}<p class="line muted">Simulação interna da Blendd. Não efetuar pagamentos.</p></main></div>`;
 $('main h1').tabIndex=-1;
 $('aside nav .active')?.setAttribute('aria-current','page');
 const b=$('.page>.mobile button');b.setAttribute('aria-expanded','false');b.setAttribute('aria-controls','portal-menu');
}
function setMenu(open){
 const panel=$('#portal-menu');if(!panel)return;
 const header=$('.page>.mobile'),button=header.querySelector('button');
 button.setAttribute('aria-expanded',String(open));panel.classList.toggle('open',open);
 $('main').inert=header.inert=open;
 if(open){panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.querySelector('button').focus()}
 else{panel.removeAttribute('role');panel.removeAttribute('aria-modal');button.focus()}
}
matchMedia('(max-width:900px)').addEventListener('change',()=>{if($('#portal-menu.open'))setMenu(false)});
document.addEventListener('keydown',e=>{
 const panel=$('#portal-menu.open');if(!panel)return;
 if(e.key==='Escape')setMenu(false);
 if(e.key==='Tab'){
  const items=panel.querySelectorAll('button');
  if(e.shiftKey&&document.activeElement===items[0]){e.preventDefault();items[items.length-1].focus()}
  else if(!e.shiftKey&&document.activeElement===items[items.length-1]){e.preventDefault();items[0].focus()}
 }
});
document.addEventListener('pointerdown',e=>{const panel=$('#portal-menu.open');if(panel&&!panel.contains(e.target)){e.preventDefault();setMenu(false)}});
function manage(){
 const p=account?.profile;
 app.innerHTML=`<main class="wrap">${note}<div class="row"><h1>Clientes e faturas</h1><div class="actions"><a href="/workspace/">Voltar à gestão</a>${button('reload','Atualizar')}</div></div>
 <div class="panel"><label>Conta de cliente<select id="account"><option value="">Selecionar conta</option>${accounts.map(a=>`<option value="${a.id}" ${a.id===account?.id?'selected':''}>${esc(a.email)} · ${a.revoked?'Revogada':a.activated_at?'Ativa':'Convite pendente'}</option>`).join('')}</select></label>
 ${account&&!account.revoked?`<div class="line row"><div><b>${esc(p.company||'A aguardar o preenchimento da ficha')}</b><small>${account.activated_at?esc(p.contact)+' · '+esc(p.nif)+' · '+esc(p.language.toUpperCase()):'Convite válido até '+date(account.invite_until)}</small></div>${button('revoke','Revogar acesso','link')}</div>`:''}</div>
 ${account?.activated_at&&!account.revoked?`<div class="panel"><div class="row"><h2>Documentos de teste</h2></div><p class="muted line">Modo interno. Novos convites, publicação e envios bloqueados.</p>
 ${docs.map(d=>`<div class="line row"><div><b>${esc(d.number)} · ${money(d.total)}</b><small>${esc(d.service)} · Vence em ${date(d.due)}</small><small>${d.sent_at?'Aceite pelo Resend':d.sending_at?'Envio por confirmar':'Sem envio'}</small></div><div class="actions">${button('pdf:'+d.id,'PDF')}${button('preview:'+d.id,'Ver email','')}</div></div>`).join('')}${docs.some(d=>state(d)==='Vencida')?button('reminder','Prévia de saldo vencido'):''}</div>`:''}</main>`;
}
async function refresh(id=account?.id){
 if(admin){
  const r=await call('admin.list');accounts=r.accounts;ready=r.mailReady;today=r.today;account=accounts.find(a=>a.id===id)||(!id&&accounts.length===1?accounts[0]:null);
  docs=account?.activated_at&&!account.revoked?(await call('admin.docs',{account:account.id})).docs:[];manage();
 }else enter(await call('me'));
}
function enter(r){account=r.account;docs=r.docs;if(hash.has('doc'))selected=new Set(docs.filter(d=>d.id===hash.get('doc')&&state(d)!=='Paga').map(d=>d.id));if(hash.has('vencidas')){filter='Vencida';selected=new Set(active().map(d=>d.id))}dashboard()}
document.addEventListener('change',e=>{
 const t=e.target;if(t.id==='account')refresh(t.value).catch(err=>notify(err.message));
 if(t.id==='filter'){filter=t.value;selected.clear();dashboard();$('#filter').focus({preventScroll:true})}
 if(t.dataset.id){if(t.checked)selected.add(t.dataset.id);else selected.delete(t.dataset.id);dashboard();document.querySelector('[data-id="'+CSS.escape(t.dataset.id)+'"]')?.focus({preventScroll:true})}
});
document.addEventListener('submit',async e=>{
 e.preventDefault();const f=e.target,v=Object.fromEntries(new FormData(f)),submit=f.querySelector('button'),label=submit.textContent;if(submit.disabled)return;submit.disabled=true;submit.textContent=f.id==='login'?'A entrar…':f.id==='activate'?'A criar conta…':'A guardar…';f.querySelector('.form-error')?.remove();
 try{
  if(f.id==='login'||f.id==='activate'){
   if(code&&v.password!==v.repeat)throw Error('As palavras-passe não coincidem.');
   const {password,repeat,email,...profile}=v;
   const result=await call(f.id,{code,email,password,profile});code=null;enter(result);
  }else if(f.id==='profile'){account=(await call('profile',{profile:v})).account;dashboard();notify('Dados guardados.')}
  else if(f.id==='create'){
   const d=await call('admin.create',{account:account.id,net:Math.round(Number(v.net)*100),service:v.service,tax:Number(v.tax),due:v.due});
   modal.close();await refresh();await preview(d.id);
  }else if(f.id==='invite'){
   const r=await call('admin.invite',{email:v.email});await refresh(r.id);
   dialog('Convite criado','<p>Válido durante 72 horas. Partilha apenas com '+esc(v.email)+'. O email não foi enviado.</p><textarea readonly aria-label="Link de convite">'+esc(r.url)+'</textarea>'+button('copy','Copiar link'));
  }
 }catch(err){
 const message=document.createElement('p');message.className='form-error error';message.setAttribute('role','alert');message.textContent=err.message;submit.before(message);
 if(f.elements.repeat&&v.password!==v.repeat)f.elements.repeat.focus();
 }finally{submit.disabled=false;submit.textContent=label}
});
async function preview(id){
 const m=await call(id?'admin.preview':'admin.reminder',{id,account:account.id});
 const d=docs.find(doc=>doc.id===id);
 dialog('Prévia do email',`<p>Para <b>${esc(account.email)}</b></p><p>${esc(m.subject)}</p>${m.html.replaceAll('src="https://blendd-command-center.vercel.app/brand/','src="/brand/').replace('href="#financial"','href="/cliente.html"')}<br>${d?button('draft:'+id,'Descarregar email com PDF (.eml)'):''} ${d&&!d.sending_at&&!d.sent_at&&ready?button('send:'+id,'Enviar teste para '+esc(account.email),''):''}`);
}
document.addEventListener('click',async e=>{
 const el=e.target.closest('button[data-action]');if(!el)return;const [k,id]=el.dataset.action.split(':'),d=docs.find(v=>v.id===id);el.disabled=true;
 try{
 if(k==='menu'){el.disabled=false;setMenu(!$('aside').classList.contains('open'))}
 if(k==='reset'){filter='Todas';selected.clear();dashboard();$('#filter').focus()}
 if(k==='close')modal.close();
 if(k==='reload'){el.textContent='A atualizar…';try{await refresh();notify('Dados atualizados.')}finally{el.textContent='Atualizar'}}
 if(k==='logout'){await call('logout');location.replace('/cliente.html')}
 if(['finance','ledger','profile'].includes(k)){tab=k;dashboard();$('main h1').focus();window.scrollTo(0,0)}
 if(k==='clear'||k==='select'){selected=new Set(k==='clear'?[]:active().filter(d=>state(d)!=='Paga').map(d=>d.id));dashboard()}
 if(k==='review'){const rows=docs.filter(d=>selected.has(d.id));dialog('Resumo da seleção',rows.map(d=>`<div class="line row">${esc(d.number)} ${button('pdf:'+d.id,'PDF ↓')}</div>`).join('')+'<h2>Total simulado · '+money(sum(rows))+'</h2>Sem cobrança.')}
 if(k==='detail')dialog(d.number,`<b>${esc(d.service)}</b>${[['Emissão',date(d.issued)],['Vencimento',date(d.due)],['Base',money(d.net)],['IVA '+d.tax+'%',money(d.total-d.net)],['Total simulado',money(d.total)]].map(([l,v])=>`<div class="line row">${l}<b>${v}</b></div>`).join('')}${button('pdf:'+id,'Descarregar PDF','')}`);
 if(k==='pdf'||k==='draft'){const blob=k==='draft'?new Blob([(await call('admin.draft',{account:account.id,id})).eml],{type:'message/rfc822'}):await call(admin?'admin.pdf':'pdf',{account:account.id,id});const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=d.number.replace('/','-')+(k==='draft'?'.eml':'.pdf');link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000)}
 if(k==='invite')dialog('Novo cliente de teste',`<form id="invite">${field('email','Email do destinatário','','email')}<button>Gerar link de ativação</button></form>`);
 if(k==='copy'){await navigator.clipboard.writeText(modal.querySelector('textarea').value);el.textContent='Copiado'}
 if(k==='revoke'&&confirm('Revogar o acesso de '+account.email+'?')){await call('admin.revoke',{account:account.id});await refresh()}
 if(k==='new'){
 const due=new Date(Date.parse(today)+30*86400000).toISOString().slice(0,10);
 dialog('Nova fatura de teste',`<p>${esc(account.profile.company)} · ${esc(account.email)}</p><form id="create">${field('service','Descrição','serviços de gestão de campanhas','text','maxlength="120"')}<div class="grid">${field('net','Base sem IVA (€)','100','number','min="0.01" step="0.01" max="1000000"')}<label>IVA simulado<select name="tax"><option>23</option><option>13</option><option>6</option><option>0</option></select></label></div>${field('due','Vencimento',due,'date','min="'+today+'"')}<b id="total"></b><small>Sem emissão na Moloni. O cliente poderá consultar este PDF no portal.</small><button>Criar PDF e pré-visualizar email</button></form>`);
 const f=$('#create');f.oninput=()=>{$('#total').textContent='Total simulado · '+money(Math.round(Math.round(Number(f.elements.net.value)*100)*(100+Number(f.elements.tax.value))/100))};f.oninput();
 }
 if(k==='preview'||k==='reminder')await preview(id);
 if(k==='send'&&confirm('Enviar '+d.number+' para '+account.email+' com o PDF de teste?')){await call('admin.send',{account:account.id,id,confirm:d.number});modal.close();await refresh();notify('Email aceite pelo Resend.')}
 }catch(err){notify(err.message)}finally{el.disabled=false}
});
(async()=>{try{if(admin)await CCSession.ensure();if(code)join((await call('check',{code})).email);else await refresh()}
 catch(err){if(admin)gate('Gestão financeira','<p>'+esc(err.message)+'</p><a href="/workspace/">Entrar no Command Center</a>');else if(code){code=null;login();notify(err.message)}else if(err.message.includes('sessão')||$('#login'))login();else{gate('Área de cliente','<p role="alert">'+esc(err.message)+'</p>'+button('retry','Tentar novamente',''));$('[data-action=retry]').onclick=()=>location.reload()}}})();
})();
