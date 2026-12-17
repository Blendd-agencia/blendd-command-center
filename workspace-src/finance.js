/* Finance records are the single source for forecasts and billing configuration. */
const FIN_KINDS={retainers:{label:'Avenças',singular:'avença',side:'Receita',icon:'↻',hint:'Relações contínuas, faturação mensal'},oneoffs:{label:'Serviços pontuais',singular:'one shot',side:'Receita',icon:'↗',hint:'Projetos e receitas pontuais'},fixed:{label:'Despesas fixas',singular:'despesa fixa',side:'Despesa',icon:'▤',hint:'Compromissos regulares da empresa'},variable:{label:'Despesas variáveis',singular:'despesa variável',side:'Despesa',icon:'≋',hint:'Custos pontuais e valores variáveis'}};
let financeTab='summary',financeQuery='',financeFilter='Todos',financeEditing=null,financeUndo=null;
function financeInit(){
 if(db.financeVersion===1)return;
 const groups=new Map();
 for(const t of db.transactions){
  const grouped=t.sourceRow?`${t.company}-${t.sourceRow}`:`manual-${t.id}`;
  if(!groups.has(grouped)){
   const kind=t.type==='Receita'?(['Extra','Projetos','Serviços'].includes(t.category)&&!t.recurring?'oneoffs':'retainers'):((t.category==='Variável'||[17,21,34].includes(t.sourceRow))?'variable':'fixed');
   groups.set(grouped,{id:'f-'+grouped,name:t.name,company:t.company,kind,confirmed:!t.sourceRow,sourceRow:t.sourceRow||null,months:{},terms:[],states:[],adjustments:{},start:t.date.slice(0,7),end:'',notes:'',billing:{mode:'Fixo',rate:0,day:'',customDay:15,email:'',nif:'',description:'',tax:'',due:30,include:false},archived:false});
  }
  const a=groups.get(grouped),m=t.date.slice(0,7);a.start=a.start<m?a.start:m;
  a.months[m]={amount:t.amount,status:t.status,date:t.date,periodOnly:t.periodOnly!==false,sourceId:t.id};
  if(t.recurring&&!t.sourceRow)a.terms.push({from:m,amount:t.amount,mode:'Fixo',rate:0});
 }
 db.finance=[...groups.values()];
 // Preserve any manually configured billing drafts without adding duplicate revenue.
 db.financeLegacyBilling=structuredClone(db.billing||[]);
 for(const b of db.financeLegacyBilling){
  let a=db.finance.find(a=>a.kind==='retainers'&&a.company===(b.company||'Blendd')&&a.name===b.name);
  if(a)a.billing={...a.billing,email:b.email||'',mode:b.mode||'Fixo',rate:b.mode==='Horas'?b.amount:0,day:b.day==='Último dia'?'last':b.day==='Dia 1'?'1':'',include:false};
 }
 db.financeVersion=1;
 Cloud.schedule();
}
function finAll(){return db.finance.filter(a=>!a.archived&&(!a.inactiveFrom||month<a.inactiveFrom)&&(company==='Todas'||a.company===company))}
function finTransactions(){return finAll().flatMap(a=>{let e=finEntry(a,month);return e&&e.status!=='Suspenso'?[{...e,id:a.id,name:a.name,company:a.company,type:FIN_KINDS[a.kind].side,category:FIN_KINDS[a.kind].label}]:[]})}
function finAmount(a){const e=finEntry(a,month);return e&&e.status!=='Suspenso'?e.amount:0}
function finTotal(kind){return finAll().filter(a=>a.kind===kind).reduce((v,a)=>v+finAmount(a),0)}
function finVisible(kind=financeTab){return finAll().filter(a=>a.kind===kind&&a.name.toLocaleLowerCase('pt').includes(financeQuery.toLocaleLowerCase('pt'))).filter(a=>{const e=finEntry(a,month);return financeFilter==='Todos'||financeFilter==='Por confirmar'&&!a.confirmed||financeFilter==='Suspensos'&&e?.status==='Suspenso'||financeFilter==='Com valor'&&e?.amount>0&&e.status!=='Suspenso'});}
function finLanguage(a){
 const id=a?.clientId||(!a?serviceClient:null);
 return db.clients.find(c=>c.id===id&&(!a||c.company===a.company))?.communicationLanguage==='en'?'en':'pt';
}
function finPlan(a,cycle){return billingPlan({...a,communicationLanguage:finLanguage(a)},cycle)}
function finDescriptionField(a,value){
 const lang=finLanguage(a),cycle=selectedCycle();
 return `<div class="fin-wide invoice-template" data-cycle="${esc(cycle)}" data-lang="${lang}" data-period="${esc(servicePeriod(a||{},cycle))}">
 ${finInput('Descrição do serviço na fatura','description',value,'text','maxlength="500"')}
 <div class="invoice-insert"><span>Inserir</span><button type="button" data-insert-period="atual">Mês atual</button><button type="button" data-insert-period="anterior">Mês anterior</button></div>
 <div class="invoice-sample"><small>Prévia na Moloni · ${lang==='en'?'Inglês':'Português'} · emissão em ${esc(finMonthLabel(cycle))}</small><strong aria-live="polite"></strong><small class="invoice-warning"></small></div>
 </div>`;
}
function refreshDescription(node){
 const box=node?.closest('.invoice-template');if(!box)return;
 const input=box.querySelector('input'),sample=invoiceDescription(input.value,box.dataset.cycle,box.dataset.lang);
 input.setCustomValidity(sample.error);
 box.querySelector('strong').textContent=sample.error?'Corrige a descrição antes de guardar.':sample.service||'Escreve o serviço e insere o mês onde o queres mostrar.';
 box.querySelector('.invoice-warning').textContent=sample.error||(sample.periods.length&&!sample.periods.includes(box.dataset.period)?'O mês indicado difere do período configurado para o serviço ('+finMonthLabel(box.dataset.period)+').':'');
}
document.addEventListener('input',e=>{if(e.target.matches('.invoice-template input'))refreshDescription(e.target)});
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-insert-period]');if(!button)return;
 const input=button.closest('.invoice-template').querySelector('input');if(input.disabled)return;
 const start=input.selectionStart,end=input.selectionEnd;
 const left=input.value.slice(0,start),right=input.value.slice(end);
 const token=(left&&!/\s$/.test(left)?' ':'')+'[mês '+button.dataset.insertPeriod+']'+(right&&/^[\p{L}\p{N}]/u.test(right)?' ':'');
 if(left.length+token.length+right.length>input.maxLength){button.closest('.invoice-template').querySelector('.invoice-warning').textContent='Encurta a descrição para inserir o mês.';return}
 input.setRangeText(token,start,end,'end');input.focus();input.dispatchEvent(new Event('input',{bubbles:true}));
});
function finMissing(a){return finPlan(a,month).issues}
function finBillingLabel(a){const p=finPlan(a,month);return p.excluded||(p.ready?'Pronto para revisão':p.issues.join(', '))}

function finMonthLabel(m=month){return new Date(m+'-15').toLocaleDateString('pt-PT',{month:'long',year:'numeric'})}
function finTabs(){return `<div class="fin-tabs" role="tablist" aria-label="Áreas financeiras">${[['summary','Resumo geral'],...Object.entries(FIN_KINDS).map(([k,v])=>[k,v.label])].map(([k,label])=>`<button role="tab" aria-selected="${k===financeTab}" class="${k===financeTab?'selected':''}" data-fin-tab="${k}">${label}${k!=='summary'?`<span>${finAll().filter(a=>a.kind===k).length}</span>`:''}</button>`).join('')}</div>`}
function financeView(){if(company==='Todas'){financeTab='summary';return financeGlobalSummary()}return `${finTabs()}${financeTab==='summary'?financeSummary():financeList()}<div class="fin-source"><span>Contas J+D · importação de 03/11/2026 · alterações guardadas no servidor</span><button data-fin-source>Consultar folha original ↗</button></div>`}
function financeSummary(){
 const retained=finTotal('retainers'),ones=finTotal('oneoffs'),fixed=finTotal('fixed'),variable=finTotal('variable'),t=totals();
 const pending=finAll().filter(a=>!a.confirmed).length;
 return `<div class="fin-overline">${company==='Todas'?'TODAS AS EMPRESAS':esc(company.toUpperCase())}<span>PREVISÃO DE ${finMonthLabel().toUpperCase()}</span></div><div class="fin-metrics"><div><label>Receitas previstas <span>↗</span></label><strong>${fmt(t.income)}</strong><small>Avenças + serviços pontuais</small></div><div><label>Despesas previstas <span>↘</span></label><strong>${fmt(t.expenses)}</strong><small>Fixas + variáveis${t.staff?' + equipa':''}</small></div><div class="net"><label>Resultado previsto <span>◷</span></label><strong class="${t.balance<0?'negative':''}">${fmt(t.balance)}</strong><small>Antes dos custos de trabalhadores pendentes</small></div></div>
 <div class="fin-section-title"><h2>Receitas e despesas por categoria</h2></div>
 <div class="fin-areas">${Object.entries(FIN_KINDS).map(([k,v])=>{let amount=finTotal(k),count=finAll().filter(a=>a.kind===k).length;return `<button class="fin-area ${v.side==='Despesa'?'expense':''}" data-fin-tab="${k}"><div class="fin-area-top"><span class="fin-glyph">${v.icon}</span><span>${v.side==='Receita'?'A RECEBER':'A PAGAR'}</span><b>↗</b></div><h3>${v.label}</h3><strong>${fmt(amount)}</strong><p>${count===1?'1 registo':count+' registos'} · ${v.hint}</p><div class="fin-area-bottom">Gerir ${v.label.toLowerCase()} <span>→</span></div></button>`}).join('')}</div>
 <div class="fin-bottom-grid"><section class="card">${head('Composição do mês','Onde entram e saem os valores')}<div class="fin-composition"><div><div class="fin-line"><b>Receitas</b><span>${fmt(retained+ones)}</span></div><div class="fin-stack"><i style="width:${retained+ones?retained/(retained+ones)*100:0}%"></i><i style="width:${retained+ones?ones/(retained+ones)*100:0}%"></i></div><div class="fin-legend"><span>● Avenças <b>${fmt(retained)}</b></span><span>● Serviços pontuais <b>${fmt(ones)}</b></span></div></div><div><div class="fin-line"><b>Despesas</b><span>${fmt(fixed+variable)}</span></div><div class="fin-stack costs"><i style="width:${fixed+variable?fixed/(fixed+variable)*100:0}%"></i><i style="width:${fixed+variable?variable/(fixed+variable)*100:0}%"></i></div><div class="fin-legend"><span>● Fixas <b>${fmt(fixed)}</b></span><span>● Variáveis <b>${fmt(variable)}</b></span></div></div></div></section>
 <section class="card fin-next">${head('Preparar a faturação mensal','Tudo começa na ficha da avença')}<p>Cliente, serviço, valor ou horas, dia de emissão e envio. Uma única ficha para a previsão e a futura faturação.</p><div class="fin-status-line"><span class="status-dot"></span>Envios bloqueados</div><button class="fin-outline" data-fin-tab="retainers">Configurar avenças <span>→</span></button></section></div>
 <div class="fin-footnote">${pending?`<b>${pending} classificações sugeridas.</b> As receitas da área “A receber” estão em avenças; os extras estão em serviços pontuais. Revê a classificação na ficha de cada registo. `:''}Os montantes importados foram preservados. O resultado não é o saldo bancário.</div>`;
}
function financeList(){const info=FIN_KINDS[financeTab],rows=finVisible(),total=finTotal(financeTab);return `<section class="card fin-list"><div class="fin-list-heading"><div><div class="eyebrow">${info.side==='Receita'?'RECEITAS':'DESPESAS'}</div><h2>${info.label}</h2><p>${info.hint}. ${financeTab==='retainers'?'A ficha também define a futura faturação.':'Edita os valores e acompanha cada registo.'}</p></div><div class="fin-list-total"><small>PREVISTO NESTE MÊS</small><strong>${fmt(total)}</strong></div></div><div class="fin-list-tools"><div class="fin-search"><span>⌕</span><input id="finSearch" placeholder="Pesquisar ${info.label.toLowerCase()}…" aria-label="Pesquisar registos financeiros" value="${esc(financeQuery)}"></div><select id="finFilter" aria-label="Filtrar registos financeiros">${['Todos','Com valor','Por confirmar','Suspensos'].map(x=>`<option ${financeFilter===x?'selected':''}>${x}</option>`).join('')}</select><button data-fin-export>↓ CSV</button><button class="primary" data-fin-new="${financeTab}">+ ${info.singular[0].toUpperCase()+info.singular.slice(1)}</button></div>
 ${table([financeTab==='retainers'?'CLIENTE / SERVIÇO':'DESCRIÇÃO','VALOR DO MÊS',financeTab==='retainers'?'FATURAÇÃO MENSAL':'ESTADO','CLASSIFICAÇÃO',''],rows.map(a=>{let e=finEntry(a,month);return `<tr class="${e?.status==='Suspenso'?'fin-suspended':''}"><td><button class="fin-record" data-fin-edit="${a.id}"><span class="fin-avatar">${esc(a.name.slice(0,2).toUpperCase())}</span><span><strong>${esc(a.name)}</strong><small>${esc(a.company)}${a.billing.description?' · '+esc(finPlan(a,month).service):a.sourceRow?' · Importado da folha':''}</small></span></button></td><td><b class="fin-money">${e?fmt(e.amount):'—'}</b><small>${e?.status==='Suspenso'?'Suspenso · excluído do total':e?.mode==='Horas'?`${e.hours||0} h × ${fmt(e.rate||0)}`:e?'Valor de '+finMonthLabel():'Sem valor neste mês'}</small></td><td>${financeTab==='retainers'?`<span class="fin-bill-state">${esc(finBillingLabel(a))}</span><small>${a.billing.day?finDayLabel(a):'Dia por definir'}</small>`:badge(e?.status||'Sem valor')}</td><td>${a.confirmed?'<span class="fin-confirmed">Confirmada</span>':'<span class="fin-suggested">Por confirmar</span>'}</td><td><div class="actions"><button data-fin-edit="${a.id}">${financeTab==='retainers'?'Abrir ficha':'Editar'}</button>${finSettlementButton(a,e)}<button data-fin-pause="${a.id}">${finState(a,month)==='Suspenso'?'Retomar':'Suspender'}</button><button data-fin-remove="${a.id}" aria-label="Retirar ${esc(a.name)}">×</button></div></td></tr>`}))}
 <div class="fin-table-foot"><span>${rows.length===1?'1 registo':rows.length+' registos'} nesta seleção</span>${!rows.length&&(financeQuery||financeFilter!=='Todos')?'<button data-reset-fin>Limpar filtros</button>':''}<span>Alterações aos valores refletem-se no resumo.</span></div></section>${financeTab==='retainers'?'<div class="fin-footnote">Configurar a faturação não ativa envios. Consulta a importação em Faturação. Os meses importados não são repetidos automaticamente para além do período existente.</div>':'<div class="fin-footnote">As despesas fixas são compromissos recorrentes; o montante pode variar de mês para mês. Podes corrigir a classificação na ficha.</div>'}`;}
function finDayLabel(a){return a.billing.day==='last'?'Último dia do mês':a.billing.day==='1'?'Dia 1':`Dia ${a.billing.customDay} (ou último dia)`}
function finInvoiceDate(a){if(!a.billing.day)return 'Por definir';let [y,m]=month.split('-').map(Number),last=new Date(y,m,0).getDate(),day=a.billing.day==='last'?last:a.billing.day==='1'?1:Math.min(last,Number(a.billing.customDay));return new Date(y,m-1,day).toLocaleDateString('pt-PT')}
document.addEventListener('click',async ev=>{
 const btn=ev.target.closest('[data-cycle-connect]');
 if(!btn)return;
 btn.disabled=true;
 try{
  const request=data=>Cloud.request('/api/billing',{method:'POST',body:JSON.stringify(data)});
  const {url,stored}=await request({action:'authorize'});
  if(!url.startsWith('https://www.moloni.pt/ac/root/oauth/?'))throw Error('Endereço inválido.');
  wModal('Autorizar o Moloni',`<p class="fin-wide">${stored?'Já existe uma autorização guardada. Continua apenas se a quiseres substituir.':'Ainda não há uma autorização guardada.'}</p>
   <p class="fin-wide">Autoriza a conta da Blendd na Moloni neste separador. No regresso, confirma a ligação se te for pedido. Não precisas de copiar códigos.</p>`,async()=>{
   await Cloud.settled();
   const target=new URL(url),state=crypto.randomUUID();
   target.searchParams.set('state',state);
   sessionStorage.setItem('cc-moloni-pending',JSON.stringify({state,email:window.workspaceBootData.user.email,until:Date.now()+15*60*1000}));
   location.assign(target.href);
   return false;
  },'Continuar para a Moloni');
 }catch(e){$('#cycleStatus').textContent=' '+e.message}finally{btn.disabled=false}
});
function billingAlerts(){
 if(area==='UP'||month<'2027-01')return '';
 const list=db.finance.filter(a=>a.company==='Blendd'&&!a.archived&&a.kind==='retainers'&&a.billing?.requiresPO).filter(a=>{
  const p=finPlan(a,month);
  return p.manual&&!p.po&&p.excluded==='Emissão manual';
 });
 return list.length?`<div class="notice">Falta a nota de encomenda de ${list.map(a=>esc(a.name)).join(', ')} para a faturação de ${esc(finMonthLabel())}. <button data-cycle-go="1">Abrir faturação</button></div>`:'';
}
document.addEventListener('click',ev=>{
 const btn=ev.target.closest('button');
 if(!btn)return;
 if(btn.dataset.cycleGo){jump('billing','Blendd');return}
 if(!btn.dataset.orderFor&&!btn.dataset.mailFor)return;
 const a=finAll().find(x=>x.id===(btn.dataset.orderFor||btn.dataset.mailFor));
 if(!a)return;
 const p=finPlan(a,month);
 if(btn.dataset.orderFor){
  wModal('Nota de encomenda · '+a.name,`<p class="fin-wide">Serviço de ${esc(finMonthLabel(p.period))}. A emissão mantém-se manual. Esta nota não será reutilizada noutro mês.</p>`+finInput('Número de encomenda','po',p.po,'text','maxlength="100"'),v=>{
   a.orders??={};a.orders[p.period]=v.po.trim();save();notifyAction('Nota de encomenda atualizada');
  });
 }else{
  const c=db.clients.find(x=>x.id===a.clientId);
  const msg=invoiceMessage(p,c?.contact,c?.communicationLanguage);
  managementDialog('workModal',`<div class="modal-head"><h2>Pré-visualização do email</h2><button data-close-dialog>Fechar</button></div><p>Para: ${esc(p.email||'Email por preencher')}</p><strong>${esc(msg.subject)}</strong>${msg.html.replaceAll('src="https://blendd-command-center.vercel.app/brand/','src="/brand/')}<small>Simulação sem envio. O número e o PDF dependem da emissão no Moloni.</small>`);
 }
});

document.addEventListener('click',ev=>{
 if(!ev.target.closest('[data-show-client-demo]'))return;
 const d=document.createElement('dialog');
 d.style.cssText='width:1200px;max-width:96vw;height:92vh;max-height:92vh;margin:auto;padding:0;border:0;border-radius:16px;overflow:auto;background:white';
 d.setAttribute('aria-label','Prévia de emails e área de cliente');
 const close=document.createElement('button');close.type='button';close.textContent='Fechar prévia ×';close.style.cssText='display:block;margin:10px 18px 10px auto';close.onclick=()=>d.close();
 const host=document.createElement('div');d.append(close,host);document.body.append(d);
 d.addEventListener('close',()=>d.remove(),{once:true});
 blenddDemo(host.attachShadow({mode:'open'}));d.showModal();
});
function billingBacklog(){
 if(company!=='Blendd'||month<'2027-01')return '';
 const items=finAll().flatMap(a=>(a.pendingPeriods||[]).map((item,i)=>({a,item,i})));
 if(!items.length)return '';
 const remaining=items.filter(x=>!x.item.done);
 const total=remaining.reduce((v,{a,item})=>v+(finEntry(a,item.period)?.amount||0),0);
 return `<details class="card bill-services" ${remaining.length?'open':''}><summary>Por faturar de meses anteriores · ${remaining.length} · ${fmt(total)} sem IVA</summary>
 <p>Estes valores já constam da previsão original. Ficam fora do ciclo mensal. Marca cada período após confirmares a emissão na Moloni.</p>
 ${items.map(({a,item,i})=>`<p><label><input type="checkbox" data-backlog="${esc(a.id)}" data-index="${i}" ${item.done?'checked':''}> Regularizado | ${esc(a.name)} | ${esc(finMonthLabel(item.period))} | ${fmt(finEntry(a,item.period)?.amount||0)}</label></p>`).join('')}</details>`;
}
document.addEventListener('change',ev=>{
 const el=ev.target.closest('[data-backlog]');
 if(!el)return;
 const item=db.finance.find(a=>a.company==='Blendd'&&a.id===el.dataset.backlog)?.pendingPeriods?.[Number(el.dataset.index)];
 if(item){item.done=el.checked;finPersist()}
});
function financeBillingView(){
 const plans=finAll().filter(a=>['retainers','oneoffs'].includes(a.kind)).map(a=>[a,finPlan(a,month)]).filter(([a,p])=>a.kind==='retainers'?a.start<=month&&(!a.end||a.end>=p.period):p.excluded!=='Sem movimento');
 const ready=plans.filter(([a,p])=>p.ready);
 const sum=k=>fmt(ready.reduce((v,[a,p])=>v+p[k],0)/100);
 const date=s=>s?s.split('-').reverse().join('/'):'—';
 return `<section class="bill-summary"><div><span class="mode-label">${company==='Blendd'?'Primeiro envio previsto para 01/01/2027 · ':''}Emissão e envio bloqueados</span>
 <h2>${ready.length} de ${plans.length} ${plans.length===1?'serviço pronto':'serviços prontos'} para revisão</h2>
 <p>Base ${sum('net')} <span>IVA ${sum('vat')}</span> <b>Total ${sum('total')}</b></p></div>
 <div class="bill-tools">${company==='Blendd'?'<button class="primary" data-mol-op="matches">Rever correspondências</button><button data-mol-op="read">Faturas da Moloni</button>':'<button class="primary" data-fin-tab="retainers">Gerir avenças</button>'}</div></section>
 <div class="bill-more"><span>Mês de emissão · valores base sem IVA</span>
 <details><summary>Mais opções</summary><div>
 <button data-fin-tab="retainers">Gerir avenças</button><button data-cycle-check="1">Consultar rascunhos</button>
 ${company==='Blendd'?'<button data-mol-op="sync">Atualizar importação</button><button data-cycle-connect="1">Gerir ligação à Moloni</button><a href="/cliente.html#gestao" target="_blank" rel="noopener">Clientes e faturas de teste ↗</a><button type="button" data-show-client-demo>Prévia dos emails e do portal</button>':''}</div></details></div>
 ${billingBacklog()}
 <div id="cycleStatus" role="status"></div>
 <section class="card bill-services">${head('Revisão por serviço','Abre a ficha para corrigir os dados ou incluir o serviço no ciclo.')}
 ${table(['CLIENTE / PERÍODO DE SERVIÇO','BASE / TOTAL','EMISSÃO / VENCIMENTO','ESTADO E PENDÊNCIAS',''],plans.map(([a,p])=>`<tr><td data-label="Serviço"><strong>${esc(a.name)}</strong><br>${a.billing.serviceMonth==='pending'?'Período por confirmar':esc(finMonthLabel(p.period))}<br>${esc(p.service||FIN_KINDS[a.kind].singular)}${a.januarySource?'<br><small>Referência M/'+esc(a.januarySource.number)+' · '+fmt(a.januarySource.price)+(a.billing.mode==='Horas'&&a.billing.rate?' por hora':' por unidade')+'</small>':''}${p.hours!=null?'<br>'+esc(String(p.hours))+' h × '+fmt(p.rate):''}</td><td data-label="Base / total">${fmt(p.net/100)}<br>${p.issues.length?'—':fmt(p.total/100)}</td><td data-label="Emissão / vencimento">${date(p.date)}<br>${date(p.expiration)}</td><td data-label="Estado"><strong>${p.excluded||(p.ready?'Pronto para revisão':'Por completar')}</strong><br>${esc(p.issues.join(', '))}<span data-draft-period="${esc(p.period)}" data-draft-id="${esc(a.id)}"></span></td><td class="bill-actions"><button data-fin-edit="${esc(a.id)}" aria-label="Editar ${esc(a.name)}">Editar</button>${p.manual?'<button data-order-for="'+esc(a.id)+'">'+(p.po?esc(p.po):'Adicionar nota')+'</button>':''}${company==='Blendd'?'<button data-mol-op="link" data-mol-id="'+esc(a.id)+'">'+(a.moloni?'Rever associação':'Associar à Moloni')+'</button> '+(a.moloni?'<button data-mol-op="review" data-mol-id="'+esc(a.id)+'">Validar rascunho</button>':'')+'':''}<button data-mail-for="${esc(a.id)}">Ver email</button></td></tr>`))}</section>`;
}
document.addEventListener('click',async ev=>{
 if(!ev.target.closest('[data-cycle-check]'))return;
 const target=$('#cycleStatus');
 target.textContent=' A consultar…';
 try{
  const result=await Cloud.request('/api/billing?period='+encodeURIComponent(month));
  target.textContent=result.enabled?' Automação de rascunhos configurada para a Blendd.':' Automação de rascunhos desligada.';
  if(company==='Blendd')document.querySelectorAll('[data-draft-id]').forEach(el=>{
   const row=result.rows.find(x=>x.account===el.dataset.draftId&&x.period===el.dataset.draftPeriod);
   el.textContent=row?(row.document_id?' · Rascunho Moloni #'+row.document_id:' · Verificar no Moloni antes de repetir'):'';
  });
 }catch{target.textContent=' Não foi possível consultar os registos de rascunhos.'}
});
function finInput(label,name,value,type='text',extra=''){return `<label>${label}<input name="${name}" type="${type}" value="${esc(value??'')}" ${extra}></label>`}
function finSelect(label,name,value,options){return `<label>${label}<select name="${name}">${options.map(o=>{let [k,l]=Array.isArray(o)?o:[o,o];return `<option value="${esc(k)}" ${String(value)===String(k)?'selected':''}>${esc(l)}</option>`}).join('')}</select></label>`}
function selectedCycle(){return month}
function finOpen(id,kind='retainers',month=selectedCycle()){
 let a=id?db.finance.find(a=>a.id===id):null;financeEditing=id||null;
 const e=a?finEntry(a,month):null,b=a?.billing||{mode:'Fixo',rate:0,day:'',email:'',nif:'',description:'',tax:'',due:30,include:false};kind=a?.kind||kind;
 let modal=$('#finModal');if(!modal){modal=document.createElement('dialog');modal.id='finModal';modal.className='fin-drawer';document.body.appendChild(modal)}
 modal.innerHTML=`<form id="finForm"><div class="fin-drawer-head"><div><span class="eyebrow">${id?'EDITAR REGISTO':'NOVO REGISTO'}</span><h2>${id?esc(a.name):'Adicionar '+FIN_KINDS[kind].singular}</h2><p>${finMonthLabel(month)} · ${id?'Valores e regras no mesmo lugar':'Começa com os dados essenciais'}</p></div><button type="button" data-fin-close aria-label="Fechar ficha">×</button></div><div class="fin-drawer-body"><div class="fin-form-section"><h3>01 <span>Informação geral</span></h3><div class="fin-form-grid">${finInput('Cliente / descrição','name',a?.name||'','text','required maxlength="160"')}${finSelect('Empresa','company',a?.company||(company==='Todas'?'Blendd':company),['Blendd','UP'])}${finSelect('Área','kind',kind,Object.entries(FIN_KINDS).map(([k,v])=>[k,v.label]))}${finInput('Início','start',a?.start||month,'month','required')}${finInput('Fim (opcional)','end',a?.end||'','month')}<label class="fin-wide">Notas<textarea name="notes" rows="2" placeholder="Condições, contexto ou observações">${esc(a?.notes||'')}</textarea></label><label class="fin-check fin-wide"><input type="checkbox" name="confirmed" ${a?.confirmed?'checked':''}> Classificação confirmada</label></div></div>
 <div class="fin-form-section"><h3>02 <span>Valor e estado de ${finMonthLabel(month)}</span></h3><div class="fin-form-grid">${finSelect('Modelo de valor','mode',e?.mode||b.mode||'Fixo',['Fixo','Horas'])}${finInput('Valor previsto (€)','amount',e?.amount??'','number','min="0" step="0.01"')}${finInput('Tarifa por hora (€)','rate',e?.rate??b.rate??0,'number','min="0" step="0.01"')}${finInput('Horas deste mês','hours',e?.hours??0,'number','min="0" step="0.01"')}${finSelect('Estado do mês','status',e?.status==='Suspenso'?'Previsto':e?.status||'Previsto',['Previsto','Recebido','Pago'])}${finSelect('Aplicar o valor','scope',id?'month':(['retainers','fixed'].includes(kind)?'future':'month'),[['month','Apenas neste mês'],['future','A partir deste mês (mensal)']])}<label class="fin-check fin-wide"><input type="checkbox" name="approved" ${e?.approved?'checked':''}> Horas deste mês validadas</label><p class="fin-form-help fin-wide" id="finCalc"></p></div></div>
 <div class="fin-form-section" id="finBillingFields"><h3>03 <span>Faturação automática mensal</span></h3><div class="fin-form-help">O valor é a base sem IVA. O mês selecionado identifica o período de serviço. Os dados fiscais são partilhados com os restantes serviços do cliente.</div><div class="fin-form-grid">${finDescriptionField(a,b.description)}${finInput('Nome legal da empresa','legalName',b.legalName||'','text','maxlength="250" autocomplete="organization"').replace('<label>','<label class="fin-wide">')}${finInput('Número de encomenda / Purchase order (opcional)','purchaseOrder',b.purchaseOrder)}${finInput('NIF do cliente','nif',b.nif)}${finInput('Email para envio','email',b.email,'email')}${finSelect('Dia de emissão','day',b.day,[['','Por definir'],['last','Último dia do mês'],['1','Dia 1'],['custom','Outro dia']])}${finInput('Outro dia (1–31)','customDay',b.customDay||15,'number','min="1" max="31" step="1"')}${finInput('Prazo de pagamento (dias)','due',b.due??30,'number','min="0" max="365" step="1"')}${finSelect('IVA a aplicar','tax',b.tax,[['','Por definir'],['23','23%'],['22','22%'],['13','13%'],['6','6%'],['0','Isento / 0%']])}${finInput('Motivo de isenção (se aplicável)','taxReason',b.taxReason||'')}<label class="fin-check fin-wide"><input name="include" type="checkbox" ${b.include?'checked':''}> Incluir no ciclo de rascunhos automáticos</label></div><div class="fin-form-help">O IVA é uma regra para a futura fatura. Não altera os valores importados nem os totais do resumo.</div></div></div><div class="fin-drawer-footer"><span id="finFormError" role="alert"></span><div><button type="button" data-fin-close>Cancelar</button><button type="submit" class="primary">Guardar alterações</button></div></div></form>`;
 modal.showModal();finUpdateForm();refreshDescription(modal.querySelector('.invoice-template input'));$('#finForm').onsubmit=ev=>finSubmit(ev,month);if(b.requiresPO){fManualFields()}
}
function fManualFields(){
 const f=$('#finForm');
 f.elements.include.checked=false;f.elements.include.disabled=true;
 f.elements.include.parentElement.lastChild.textContent=' Emissão exclusivamente manual. Adiciona a nota do mês em Faturação.';
 f.elements.purchaseOrder.closest('label').hidden=true;
}
function finUpdateForm(){let f=$('#finForm');if(!f)return;let hours=f.elements.mode.value==='Horas',kind=f.elements.kind.value;f.elements.amount.disabled=hours;f.elements.amount.required=!hours;for(const key of ['rate','hours']){f.elements[key].disabled=!hours;f.elements[key].required=hours;f.elements[key].closest('label').style.display=hours?'':'none'}f.elements.approved.closest('label').style.display=hours?'':'none';$('#finCalc').textContent=hours?`${Number(f.elements.hours.value||0)} h × ${fmt(Number(f.elements.rate.value||0))} = ${fmt(Number(f.elements.hours.value||0)*Number(f.elements.rate.value||0))}. As horas são específicas deste mês.`:'Os valores dos meses anteriores são preservados. Escolhe se a alteração vale só para este mês ou também para os seguintes.';$('#finBillingFields').hidden=!['retainers','oneoffs'].includes(kind);f.elements.taxReason.closest('label').style.display=f.elements.tax.value==='0'?'':'none';f.elements.customDay.closest('label').style.display=f.elements.day.value==='custom'?'':'none';f.elements.scope.options[1].disabled=!['retainers','fixed'].includes(kind);if(f.elements.scope.options[1].disabled)f.elements.scope.value='month';}
function finApply(data,id){
 let a=id?db.finance.find(x=>x.id===id):null;const fresh=!a;
 const amount=data.mode==='Horas'?Number(data.hours)*Number(data.rate):Number(data.amount);
 if(a?.hoursRequired&&data.mode!=='Horas')throw Error('Este serviço exige horas validadas.');
 if(!Number.isFinite(amount)||amount<0)throw Error('Indica um valor válido.');
 if(data.end&&data.end<data.start)throw Error('O fim não pode ser anterior ao início.');
 if(month<data.start||(data.end&&month>data.end))throw Error('O mês selecionado tem de estar dentro do período do registo.');
 if(!a)a={id:'f-'+Date.now(),months:{},adjustments:{},states:[],terms:[],archived:false};
 if(!['retainers','fixed'].includes(data.kind))a.terms=[];
 Object.assign(a,{name:data.name.trim(),company:data.company,kind:data.kind,start:data.start,end:data.end,notes:data.notes||'',confirmed:data.confirmed==='on'});
 if(!a.name)throw Error('Indica o nome do registo.');
 const entry={amount,status:data.status,mode:data.mode,rate:Number(data.rate||0),hours:Number(data.hours||0),approved:data.approved==='on'};
 if(data.scope==='future'&&['retainers','fixed'].includes(a.kind)){
  a.terms=a.terms.filter(t=>t.from<month);a.terms.push({from:month,amount,mode:data.mode,rate:Number(data.rate||0)});
  // Explicit future changes replace future value overrides but preserve payment states.
  for(const m of Object.keys(a.adjustments)){if(m>month){const o=a.adjustments[m];a.adjustments[m]={status:o.status,hours:o.hours||0,approved:false};Object.keys(a.adjustments[m]).forEach(k=>a.adjustments[m][k]===undefined&&delete a.adjustments[m][k])}}
 }
 a.adjustments[month]=entry;
 a.billing={...(a.billing||{}),mode:data.mode,rate:Number(data.rate||0),description:data.description||'',legalName:(data.legalName||'').trim(),purchaseOrder:(data.purchaseOrder||'').trim(),email:data.email||'',nif:data.nif||'',day:data.day||'',customDay:Number(data.customDay||15),due:Number(data.due||30),tax:data.tax||'',taxReason:data.taxReason||'',include:data.include==='on'};
 if(fresh)db.finance.push(a);
 return a;
}
function finSubmit(ev,period){ev.preventDefault();try{const cycle=month;try{month=period;finApply(Object.fromEntries(new FormData(ev.target)),financeEditing)}finally{month=cycle}$('#finModal').close();save();toast('Registo atualizado. Resumo e faturação usam a mesma ficha.')}catch(e){$('#finFormError').textContent=e.message}}
function finChoose(){let modal=$('#finChooser');if(!modal){modal=document.createElement('dialog');modal.id='finChooser';document.body.appendChild(modal)}modal.innerHTML=`<div class="modal-head"><h2>O que queres acrescentar?</h2><button data-fin-chooser-close aria-label="Fechar">×</button></div><div class="fin-choice-grid">${Object.entries(FIN_KINDS).map(([k,v])=>`<button data-fin-new="${k}"><span class="fin-glyph">${v.icon}</span><b>${v.label}</b><small>${v.hint}</small></button>`).join('')}</div>`;modal.showModal()}
function finRefresh(){if(page==='transactions')$('#content').innerHTML=financeView();else render()}
function finPersist(){Cloud.schedule();render()}
function finRemove(id){const a=db.finance.find(x=>x.id===id);let modal=$('#finRemoveDialog');if(!modal){modal=document.createElement('dialog');modal.id='finRemoveDialog';document.body.appendChild(modal)}modal.innerHTML=`<h2>Retirar ${esc(a.name)}?</h2><p>O registo sai das listas, dos resumos de todos os meses e da previsão de faturação. Para interromper apenas a partir deste mês, usa “Suspender”.</p><div class="modal-actions"><button data-fin-remove-cancel>Cancelar</button><button class="primary" data-fin-remove-confirm="${id}">Retirar registo</button></div>`;modal.showModal()}
function finExport(){let rows=finVisible(),csv=[['Nome','Empresa','Área','Mês','Valor','Estado','Classificação'],...rows.map(a=>{const e=finEntry(a,month);return[a.name,a.company,FIN_KINDS[a.kind].label,month,e?.amount??'',e?.status||'Sem valor',a.confirmed?'Confirmada':'Por confirmar']})].map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(';')).join('\n');let url=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=`${financeTab}-${month}.csv`;a.click();URL.revokeObjectURL(url)}
document.addEventListener('click',ev=>{const b=ev.target.closest('button');if(!b)return;
 if(b.dataset.finTab){page='transactions';financeTab=b.dataset.finTab;financeQuery='';financeFilter='Todos';render()}
 if(b.hasAttribute('data-fin-source')){const m=document.createElement('dialog');m.className='fin-source-dialog';m.innerHTML=`<div class="modal-head"><h2>Referência da importação</h2><button data-fin-source-close>×</button></div>${sourceReference()}`;document.body.appendChild(m);m.showModal()}
 if(b.hasAttribute('data-fin-source-close')){b.closest('dialog').close();b.closest('dialog').remove()}
 if(b.dataset.finNew){$('#finChooser')?.close();finOpen(null,b.dataset.finNew)}
 if(b.dataset.finSettle){
  const account=db.finance.find(a=>a.id===b.dataset.finSettle);
  const entry=account && finEntry(account,month);
  if(entry && entry.amount>0 && entry.status!=='Suspenso'){
    const status=entry.status==='Pago'||entry.status==='Recebido'?'Previsto':FIN_KINDS[account.kind].side==='Receita'?'Recebido':'Pago';
    account.adjustments[month]={...account.adjustments[month],status};
    finPersist();
  }
 }
 if(b.dataset.finEdit){const a=db.finance.find(x=>x.id===b.dataset.finEdit);if(a)finOpen(a.id,a.kind,page==='billing'?servicePeriod(a,month):month)}
 if(b.hasAttribute('data-fin-close'))$('#finModal').close();
 if(b.hasAttribute('data-fin-chooser-close'))$('#finChooser').close();
 if(b.dataset.finPause){const a=db.finance.find(x=>x.id===b.dataset.finPause),state=finState(a,month)==='Suspenso'?'Ativo':'Suspenso';a.states=a.states.filter(s=>s.from!==month);a.states.push({from:month,status:state});finPersist();toast(`${state==='Ativo'?'Retomado':'Suspenso'} a partir de ${finMonthLabel()}.`)}
 if(b.dataset.finRemove)finRemove(b.dataset.finRemove);
 if(b.hasAttribute('data-fin-remove-cancel'))$('#finRemoveDialog').close();
 if(b.dataset.finRemoveConfirm){const a=db.finance.find(x=>x.id===b.dataset.finRemoveConfirm);a.archived=true;financeUndo=a.id;clearTimeout(window.toastTimer);$('#finRemoveDialog').close();finPersist();$('#toast').innerHTML='Registo retirado. <button data-fin-undo>Desfazer</button><button data-m-toast-close aria-label="Fechar aviso">×</button>';$('#toast').style.display='block'}
 if(b.hasAttribute('data-fin-undo')&&financeUndo){db.finance.find(x=>x.id===financeUndo).archived=false;financeUndo=null;finPersist();toast('Registo recuperado')}
 if(b.hasAttribute('data-fin-export'))finExport();
});
document.addEventListener('input',ev=>{if(ev.target.id==='finSearch'){const pos=ev.target.selectionStart;financeQuery=ev.target.value;finRefresh();$('#finSearch').focus();$('#finSearch').setSelectionRange(pos,pos)}if(ev.target.closest('#finForm'))finUpdateForm()});
document.addEventListener('change',ev=>{if(ev.target.id==='finFilter'){financeFilter=ev.target.value;finRefresh()}if(ev.target.closest('#finForm'))finUpdateForm()});

function financeGlobalSummary(){const t=totals();return `<div class="fin-overline">RESUMO GERAL<span>${finMonthLabel().toUpperCase()}</span></div><div class="fin-metrics"><div><label>Receitas previstas</label><strong>${fmt(t.income)}</strong><small>Todas as empresas com valores registados</small></div><div><label>Despesas previstas</label><strong>${fmt(t.expenses)}</strong><small>Custos registados</small></div><div class="net"><label>Resultado previsto</label><strong>${fmt(t.balance)}</strong><small>Custos adicionais de trabalhadores pendentes</small></div></div><div class="fin-section-title"><h2>Resumo por empresa</h2><span>Seleciona uma empresa para gerir as suas áreas.</span></div><div class="company-cards">${['Blendd','UP'].map(c=>{const v=totals(c),has=db.finance.some(a=>!a.archived&&a.company===c);return `<button class="card company" data-company="${c}"><div class="company-top"><div class="logo ${c==='UP'?'up':''}">${c==='UP'?'up.':'b.'}</div><h2>${c==='UP'?'Urgent Plumber':'Blendd'}</h2><span style="margin-left:auto">↗</span></div>${has?`<div class="company-numbers"><div><small>RECEITAS</small><strong>${fmt(v.income)}</strong></div><div><small>DESPESAS</small><strong>${fmt(v.expenses)}</strong></div><div><small>RESULTADO</small><strong>${fmt(v.balance)}</strong></div></div>`:'<p>Valores ainda por registar.</p>'}<p style="margin-top:22px;font-size:11px">Abrir áreas de ${c} →</p></button>`}).join('')}</div><div class="fin-footnote">As avenças, serviços pontuais e despesas estão dentro de cada empresa. As dívidas têm uma área própria no menu.</div>`}

function finSettlementButton(account,entry){
 if(!entry || entry.amount<=0 || entry.status==='Suspenso')return '';
 const label=['Pago','Recebido'].includes(entry.status)?entry.status+' · desfazer':FIN_KINDS[account.kind].side==='Receita'?'Marcar recebido':'Marcar pago';
 return '<button data-fin-settle="'+esc(account.id)+'">'+label+'</button>';
}



// Private Moloni review. No document is copied to a client-facing collection.
const moloniRequest=(action,fields={})=>Cloud.request('/api/billing',{method:'POST',body:JSON.stringify({action:'catalog.'+action,...fields}),signal:AbortSignal.timeout(115000)});
function moloniCandidates(a,client,data){
 const clean=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const key=clean(client.name.split(' (')[0]),first=clean(client.name.split(' ')[0]);
 const b=client.billing||{}, history=new Set(data.invoices.filter(d=>d.status===1).map(d=>d.customer));
 const rank=c=>c.id===b.moloniCustomer?10:b.nif&&c.nif===b.nif&&c.nif!=='999999990'?9:clean(c.name)===key?8:key.length>=4&&clean(c.name).startsWith(key)?6:first.length>=4&&clean(c.name).startsWith(first)?4:0;
 return data.customers.map(c=>({...c,score:rank(c),recent:history.has(c.id)})).sort((a,b)=>b.score-a.score||Number(b.recent)-Number(a.recent)||a.name.localeCompare(b.name));
}
function moloniLink(a,data){
 const client=db.clients.find(c=>c.id===a.clientId&&c.company==='Blendd');
 if(!client)throw Error('Associa o serviço a uma ficha de cliente primeiro.');
 const list=moloniCandidates(a,client,data),b=client.billing||{},m=a.moloni||{};
 const candidate=list[0]?.score&&(list[0].score>=9||!list[1]?.score)?list[0].id:'';
 const field=(label,key,value,rows)=>finSelect(label,key,value,[['','Selecionar'],...rows]);
 const dialog=wModal('Associar à Moloni',`<p class="fin-wide"><b>${esc(client.name)} · ${esc(a.name)}</b><br>Confirma a entidade legal. Os dados fiscais são partilhados pelos serviços deste cliente. O artigo e o IVA aplicam-se apenas a este serviço.</p>
 <div class="fin-wide">${field('Cliente Moloni','customer',b.moloniCustomer||candidate,list.map(c=>[c.id,(c.score?'∙ ':'')+c.name+' | '+(c.nif||'Sem NIF')+' | #'+c.id]))}</div>
 <div id="moloniFields" class="fin-wide"></div>`,async(v,f)=>{
  const c=list.find(c=>c.id===Number(v.customer));
  if(!c||!f.elements.agree?.checked)throw Error('Confirma a entidade selecionada.');
  if(b.moloniCustomer&&b.moloniCustomer!==c.id)throw Error('A ficha já tem outra entidade. Revê a ligação antes de alterar.');
  if(b.nif&&b.nif.trim().replace(/^PT(?=\d{9}$)/i,'')!==c.nif)throw Error('O NIF difere da ficha atual. Verifica os dados antes de associar.');
  if(db.clients.some(other=>other!==client&&other.company==='Blendd'&&other.billing?.moloniCustomer===c.id))throw Error('Esta entidade já está associada a outra ficha.');
  const product=data.products.find(p=>p.id===Number(v.product)),tax=data.taxes.find(t=>t.id===Number(v.tax));
  if(!v.profileOnly){
  if(!product||!v.tax||!v.series||!v.description.trim())throw Error('Seleciona artigo, IVA e série e confirma a descrição.');
  if(v.tax==='exempt'&&!/^M\d{2}$/.test(v.reason.trim()))throw Error('Confirma o motivo de isenção.');
  if(!tax&&v.tax!=='exempt')throw Error('Imposto inválido.');
  }
  const billing={...b,moloniCustomer:c.id,legalName:c.name,nif:c.nif,email:v.email.trim()};
  for(const k of ['address','postal','city','country'])billing[k]=b[k]||c[k]||'';
  client.billing=billing;syncClientBilling(client);
  if(!v.profileOnly){
  a.moloni={customer:c.id,product:product.id,tax:tax?.id||0,series:Number(v.series)};
  Object.assign(a.billing,{description:v.description.trim(),tax:String(tax?.value||0),taxReason:tax?'':v.reason.trim(),include:false});
  }else a.billing.include=false;
  save();await Cloud.settled();toast('Associação guardada. Serviço fora do ciclo automático.');
 },'Guardar associação');
 const f=dialog.querySelector('form');
 function show(){
  const c=list.find(c=>c.id===Number(f.elements.customer.value)),out=dialog.querySelector('#moloniFields');
  if(!c){out.textContent='Seleciona o cliente para consultar o histórico.';return}
  const docs=data.invoices.filter(d=>d.status===1&&d.customer===c.id).sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id);
  const recent=docs[0],line=recent?.lines?.length===1?recent.lines[0]:null;
  const item=data.products.find(p=>p.id===line?.product);
  const taxId=line?.taxes.length===1?line.taxes[0]:line?.reason?'exempt':'';
  out.innerHTML=`<p><b>${esc(c.name)}</b><br>${esc([c.address,c.postal,c.city,c.country].filter(Boolean).join(' · '))}</p>
   <div class="notice">${recent?'Última fatura · '+esc(recent.series+'/'+recent.number)+' · '+esc(recent.date)+' · '+fmt(recent.total)+'<br>'+esc(recent.lines?.map(l=>l.name).join(' | ')||''):'Sem faturas fechadas neste ano.'}</div>
   <div class="fin-form-grid">
   ${finInput('Email de faturação','email',b.email||c.email,'email')}
   ${field('Série','series',m.series||(data.series.length===1?data.series[0].id:''),data.series.map(s=>[s.id,s.name]))}
   <div class="fin-wide">${field('Artigo ou serviço','product',m.product||item?.id,data.products.map(p=>[p.id,p.name+' | '+(p.ref||p.id)]))}</div>
   ${finDescriptionField(a,a.billing?.description||item?.name||'')}
   ${field('IVA a confirmar','tax',m.tax===0?'exempt':m.tax||taxId,[...data.taxes.map(t=>[t.id,t.name+' · '+t.value+'%']),['exempt','Isento']])}
   ${finInput('Motivo de isenção','reason',a.billing?.taxReason||line?.reason||'')}
   <label class="fin-wide fin-check"><input type="checkbox" name="profileOnly"> Guardar apenas os dados do cliente. Manter as regras atuais do serviço.</label>
   <label class="fin-wide fin-check"><input type="checkbox" name="agree" required> Confirmo os dados a guardar. Não emitir nem enviar.</label></div>`;
  refreshDescription(f.elements.description);
  f.elements.profileOnly.onchange=()=>{
   for(const button of f.querySelectorAll('[data-insert-period]'))button.disabled=f.elements.profileOnly.checked;
   for(const name of ['product','tax','series','reason','description'])f.elements[name].disabled=f.elements.profileOnly.checked;
   f.elements.agree.checked=false;
  };
  f.elements.product.onchange=()=>{if(!a.billing?.description)f.elements.description.value=data.products.find(p=>p.id===Number(f.elements.product.value))?.name||'';refreshDescription(f.elements.description)};
  f.elements.tax.onchange=()=>{f.elements.reason.closest('label').hidden=f.elements.tax.value!=='exempt'};f.elements.tax.onchange();
 }
 f.elements.customer.onchange=show;show();
}
function moloniMatches(data){
 const rows=finAll().filter(a=>a.company==='Blendd'&&(a.kind==='retainers'||(a.kind==='oneoffs'&&finEntry(a,month)))&&a.start<=month&&(!a.end||a.end>=month));
 const dialog=managementDialog('workModal',`<div class="modal-head"><h2>Correspondências · ${esc(finMonthLabel())}</h2><button data-close-dialog>Fechar</button></div>
 <p>${rows.length} serviços · ${rows.filter(a=>a.moloni).length} com artigo associado</p>
 <p>As sugestões pelo nome são provisórias. Confirma a entidade legal antes de guardar. Só aparecem serviços pontuais com movimento no mês.</p>
 ${table(['Serviço','Cliente Moloni','Estado',''],rows.map((a,i)=>{
  const client=db.clients.find(c=>c.id===a.clientId&&c.company==='Blendd');
  const hits=client?moloniCandidates(a,client,data).filter(c=>c.score):[];
  const linked=hits.find(c=>c.id===client?.billing?.moloniCustomer);
  const label=linked?(a.moloni?'Associado':'Falta artigo'):hits.length>1?'Várias entidades':hits.length?'Por confirmar':'Sem sugestão';
  return `<tr><td>${esc(a.name)}</td><td>${(linked?[linked]:hits.slice(0,3)).map(c=>esc(c.name)).join('<br>')}</td><td>${label}</td><td><button data-assoc-index="${i}">Rever</button></td></tr>`;
 }))}`);
 dialog.querySelectorAll('[data-assoc-index]').forEach(btn=>btn.onclick=()=>{dialog.close();moloniLink(rows[Number(btn.dataset.assocIndex)],data)});
}
function moloniOverview({data,synced}){
 if(!data)throw Error('Atualiza primeiro o catálogo da Moloni.');
 const docs=[...data.invoices].sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id);
 const evidence=window.workspaceBootData.january?.history||{};
 const info=x=>x.status===1&&x.date.startsWith('2026-')?evidence[x.id]||[]:[];
 const display=s=>s?s.split('-').reverse().join('/'):'Sem confirmação';
 const years=[...new Set(docs.map(x=>x.date.slice(0,4)))];
 const d=managementDialog('workModal',`<div class="modal-head"><h2>Faturas da Moloni</h2><button data-close-dialog>Fechar</button></div>
 <p>Atualizado em ${esc(new Date(synced).toLocaleString('pt-PT'))}. Apenas consulta interna. ${esc(data.warnings.join(' '))}</p>
 <p>Envio indica a primeira mensagem encontrada no Gmail com o PDF em anexo até 17/12/2026. Pode haver envios por outros canais. O período é o indicado no documento ou no email.</p>
 <select aria-label="Ano de emissão"><option value="">Todos os anos</option>${years.map(y=>'<option>'+esc(y)+'</option>').join('')}</select>
 <input id="moloniSearch" aria-label="Pesquisar faturas" placeholder="Cliente, NIF, documento, serviço ou período"><p role="status" id="moloniMsg"></p><div id="moloniDocs"></div>`);
 const search=d.querySelector('input'),year=d.querySelector('select');
 search.oninput=year.onchange=()=>{
  const rows=docs.filter(x=>x.date.startsWith(year.value)&&[x.entity,x.nif,x.series+'/'+x.number,display(x.date),...info(x),...(x.lines||[]).flatMap(l=>[l.name,l.summary])].join(' ').toLowerCase().includes(search.value.trim().toLowerCase()));
  d.querySelector('#moloniMsg').textContent=rows.length+' documentos · '+rows.filter(x=>info(x)[1]).length+' com envio confirmado';
  d.querySelector('#moloniDocs').innerHTML=table(['Cliente e emissão','Documento','Período de serviço','Envio por Gmail','Total','Estado'],rows.map(x=>{
   const [period,sent]=info(x);
   const detail=(x.lines||[]).map(l=>esc([l.name,l.summary].filter(Boolean).join(' | '))).join('<br>');
   return `<tr><td>${esc(x.entity)}<br>${esc(display(x.date))}</td><td>${esc(x.series+'/'+x.number)}</td><td>${x.status===1?esc(period||'Sem indicação'):''}${detail?'<details><summary>Serviços</summary>'+detail+'</details>':''}</td><td>${x.status===1?esc(display(sent)):''}</td><td>${fmt(x.total)}</td><td>${x.status===1?'<button data-mol-pdf="'+x.id+'">Ver PDF</button>':x.status===0?'Rascunho':x.status===2?'Anulada':'Verificar'}</td></tr>`;
  }));
 };
 search.oninput();
}
document.addEventListener('click',async e=>{
 const btn=e.target.closest('[data-mol-op],[data-mol-pdf]');if(!btn)return;
 const op=btn.dataset.molOp,id=btn.dataset.molId,cycle=month;
 const status=btn.dataset.molPdf?$('#moloniMsg'):$('#cycleStatus');btn.disabled=true;
 try{
  if(status)status.textContent=op==='sync'?' A importar da Moloni…':' A consultar…';
  if(btn.dataset.molPdf){
   const {url}=await moloniRequest('pdf',{id:Number(btn.dataset.molPdf)});
   status.textContent='';const link=document.createElement('a');link.href=url;link.rel='noopener noreferrer';link.target='_blank';link.textContent='Abrir PDF oficial em nova janela ↗';status.append(link);status.scrollIntoView({block:'nearest'});return;
  }
  await Cloud.settled();
  if(op==='review'){
   const fields={account:id,cycle},r=await moloniRequest('review',fields);
   if(r.issues.length)throw Error('Antes do rascunho · '+r.issues.join(', '));
   wModal('Rever rascunho',`<div class="fin-wide"><b>${esc(r.customer)} | ${esc(r.p.nif)}</b><p>${esc(r.p.service)} · ${esc(r.p.period)} · Série ${esc(r.series)}</p><p>Base ${fmt(r.p.net/100)} · IVA ${fmt(r.p.vat/100)} · Total ${fmt(r.p.total/100)}</p><p>Emissão prevista ${esc(r.p.date)} · Vencimento ${esc(r.p.expiration)}</p><label class="fin-check"><input type="checkbox" required> Confirmei que o serviço ainda não foi faturado. Criar apenas rascunho na Moloni, sem emissão nem envio.</label></div>`,async()=>{const result=await moloniRequest('draft',{...fields,confirm:id,proof:r.proof});toast('Rascunho Moloni #'+result.id+' confirmado.')},'Criar só rascunho');
  }else{
   const r=await moloniRequest(op==='sync'?'sync':'read');
   if(!btn.isConnected)return;
   if(!r?.data)throw Error('Atualiza primeiro o catálogo da Moloni.');if(op==='link')moloniLink(db.finance.find(a=>a.id===id&&a.company==='Blendd'),r.data);
   else if(op==='matches')moloniMatches(r.data);else moloniOverview(r);
  }
  if(status)status.textContent='';
 }catch(err){if(status)status.textContent=' '+err.message;toast(err.message)}finally{btn.disabled=false}
});

document.addEventListener('click',e=>{if(e.target.closest('[data-reset-fin]')){financeQuery='';financeFilter='Todos';render();$('#finSearch')?.focus()}});
