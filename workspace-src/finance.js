/* Finance records are the single source for forecasts and billing configuration. */
const FIN_KINDS={retainers:{label:'Avenças',singular:'avença',side:'Receita',icon:'↻',hint:'Relações contínuas, faturação mensal'},oneoffs:{label:'One shots',singular:'one shot',side:'Receita',icon:'↗',hint:'Projetos e receitas pontuais'},fixed:{label:'Despesas fixas',singular:'despesa fixa',side:'Despesa',icon:'▤',hint:'Compromissos regulares da empresa'},variable:{label:'Despesas variáveis',singular:'despesa variável',side:'Despesa',icon:'≋',hint:'Custos pontuais e valores variáveis'}};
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
function finMissing(a){return billingPlan(a,month).issues}
function finBillingLabel(a){const p=billingPlan(a,month);return p.excluded||(p.ready?'Pronto para revisão':p.issues.join(', '))}

function finMonthLabel(m=month){return new Date(m+'-15').toLocaleDateString('pt-PT',{month:'long',year:'numeric'})}
function finTabs(){return `<div class="fin-tabs" role="tablist" aria-label="Áreas financeiras">${[['summary','Resumo geral'],...Object.entries(FIN_KINDS).map(([k,v])=>[k,v.label])].map(([k,label])=>`<button role="tab" aria-selected="${k===financeTab}" class="${k===financeTab?'selected':''}" data-fin-tab="${k}">${label}${k!=='summary'?`<span>${finAll().filter(a=>a.kind===k).length}</span>`:''}</button>`).join('')}</div>`}
function financeView(){if(company==='Todas'){financeTab='summary';return financeGlobalSummary()}return `${finTabs()}${financeTab==='summary'?financeSummary():financeList()}<div class="fin-source"><span>Contas J+D · importação de 03/11/2026 · alterações guardadas no servidor</span><button data-fin-source>Consultar folha original ↗</button></div>`}
function financeSummary(){
 const retained=finTotal('retainers'),ones=finTotal('oneoffs'),fixed=finTotal('fixed'),variable=finTotal('variable'),t=totals();
 const pending=finAll().filter(a=>!a.confirmed).length;
 return `<div class="fin-overline">${company==='Todas'?'TODAS AS EMPRESAS':esc(company.toUpperCase())}<span>PREVISÃO DE ${finMonthLabel().toUpperCase()}</span></div><div class="fin-metrics"><div><label>Receitas previstas <span>↗</span></label><strong>${fmt(t.income)}</strong><small>Avenças + one shots</small></div><div><label>Despesas previstas <span>↘</span></label><strong>${fmt(t.expenses)}</strong><small>Fixas + variáveis${t.staff?' + equipa':''}</small></div><div class="net"><label>Resultado previsto <span>◷</span></label><strong class="${t.balance<0?'negative':''}">${fmt(t.balance)}</strong><small>Antes dos custos de trabalhadores pendentes</small></div></div>
 <div class="fin-section-title"><h2>As quatro áreas da operação</h2><span>Entrar, ajustar, voltar ao essencial.</span></div>
 <div class="fin-areas">${Object.entries(FIN_KINDS).map(([k,v])=>{let amount=finTotal(k),count=finAll().filter(a=>a.kind===k).length;return `<button class="fin-area ${v.side==='Despesa'?'expense':''}" data-fin-tab="${k}"><div class="fin-area-top"><span class="fin-glyph">${v.icon}</span><span>${v.side==='Receita'?'A RECEBER':'A PAGAR'}</span><b>↗</b></div><h3>${v.label}</h3><strong>${fmt(amount)}</strong><p>${count} registos · ${v.hint}</p><div class="fin-area-bottom">Gerir ${v.label.toLowerCase()} <span>→</span></div></button>`}).join('')}</div>
 <div class="fin-bottom-grid"><section class="card">${head('Composição do mês','Onde entram e saem os valores')}<div class="fin-composition"><div><div class="fin-line"><b>Receitas</b><span>${fmt(retained+ones)}</span></div><div class="fin-stack"><i style="width:${retained+ones?retained/(retained+ones)*100:0}%"></i><i style="width:${retained+ones?ones/(retained+ones)*100:0}%"></i></div><div class="fin-legend"><span>● Avenças <b>${fmt(retained)}</b></span><span>● One shots <b>${fmt(ones)}</b></span></div></div><div><div class="fin-line"><b>Despesas</b><span>${fmt(fixed+variable)}</span></div><div class="fin-stack costs"><i style="width:${fixed+variable?fixed/(fixed+variable)*100:0}%"></i><i style="width:${fixed+variable?variable/(fixed+variable)*100:0}%"></i></div><div class="fin-legend"><span>● Fixas <b>${fmt(fixed)}</b></span><span>● Variáveis <b>${fmt(variable)}</b></span></div></div></div></section>
 <section class="card fin-next">${head('Preparar a faturação mensal','Tudo começa na ficha da avença')}<p>Cliente, serviço, valor ou horas, dia de emissão e envio. Uma única ficha para a previsão e a futura faturação.</p><div class="fin-status-line"><span class="status-dot"></span>Moloni ainda não ligado</div><button class="fin-outline" data-fin-tab="retainers">Configurar avenças <span>→</span></button></section></div>
 <div class="fin-footnote">${pending?`<b>${pending} classificações sugeridas.</b> As receitas da área “A receber” estão em avenças; os extras estão em one shots. Revê a classificação na ficha de cada registo. `:''}Os montantes importados foram preservados. O resultado não é o saldo bancário.</div>`;
}
function financeList(){const info=FIN_KINDS[financeTab],rows=finVisible(),total=finTotal(financeTab);return `<section class="card fin-list"><div class="fin-list-heading"><div><div class="eyebrow">${info.side==='Receita'?'RECEITAS':'DESPESAS'}</div><h2>${info.label}</h2><p>${info.hint}. ${financeTab==='retainers'?'A ficha também define a futura faturação.':'Edita os valores e acompanha cada registo.'}</p></div><div class="fin-list-total"><small>PREVISTO NESTE MÊS</small><strong>${fmt(total)}</strong></div></div><div class="fin-list-tools"><div class="fin-search"><span>⌕</span><input id="finSearch" placeholder="Pesquisar ${info.label.toLowerCase()}…" aria-label="Pesquisar registos financeiros" value="${esc(financeQuery)}"></div><select id="finFilter" aria-label="Filtrar registos financeiros">${['Todos','Com valor','Por confirmar','Suspensos'].map(x=>`<option ${financeFilter===x?'selected':''}>${x}</option>`).join('')}</select><button data-fin-export>↓ CSV</button><button class="primary" data-fin-new="${financeTab}">+ ${info.singular[0].toUpperCase()+info.singular.slice(1)}</button></div>
 ${table([financeTab==='retainers'?'CLIENTE / SERVIÇO':'DESCRIÇÃO','VALOR DO MÊS',financeTab==='retainers'?'FATURAÇÃO MENSAL':'ESTADO','CLASSIFICAÇÃO',''],rows.map(a=>{let e=finEntry(a,month);return `<tr class="${e?.status==='Suspenso'?'fin-suspended':''}"><td><button class="fin-record" data-fin-edit="${a.id}"><span class="fin-avatar">${esc(a.name.slice(0,2).toUpperCase())}</span><span><strong>${esc(a.name)}</strong><small>${esc(a.company)}${a.billing.description?' · '+esc(a.billing.description):a.sourceRow?' · Importado da folha':''}</small></span></button></td><td><b class="fin-money">${e?fmt(e.amount):'—'}</b><small>${e?.status==='Suspenso'?'Suspenso · excluído do total':e?.mode==='Horas'?`${e.hours||0} h × ${fmt(e.rate||0)}`:e?'Valor de '+finMonthLabel():'Sem valor neste mês'}</small></td><td>${financeTab==='retainers'?`<span class="fin-bill-state">${esc(finBillingLabel(a))}</span><small>${a.billing.day?finDayLabel(a):'Dia por definir'}</small>`:badge(e?.status||'Sem valor')}</td><td>${a.confirmed?'<span class="fin-confirmed">Confirmada</span>':'<span class="fin-suggested">Por confirmar</span>'}</td><td><div class="actions"><button data-fin-edit="${a.id}">${financeTab==='retainers'?'Abrir ficha':'Editar'}</button>${finSettlementButton(a,e)}<button data-fin-pause="${a.id}">${finState(a,month)==='Suspenso'?'Retomar':'Suspender'}</button><button data-fin-remove="${a.id}" aria-label="Retirar ${esc(a.name)}">×</button></div></td></tr>`}))}
 <div class="fin-table-foot"><span>${rows.length} registos nesta seleção</span><span>Alterações aos valores refletem-se no resumo.</span></div></section>${financeTab==='retainers'?'<div class="fin-footnote">Configurar a faturação não ativa envios. A ligação ao Moloni será feita depois. Os meses importados não são repetidos automaticamente para além do período existente.</div>':'<div class="fin-footnote">As despesas fixas são compromissos recorrentes; o montante pode variar de mês para mês. Podes corrigir a classificação na ficha.</div>'}`;}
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
 if(area==='UP')return '';
 const list=db.finance.filter(a=>a.company==='Blendd'&&!a.archived&&a.kind==='retainers'&&a.billing?.requiresPO).filter(a=>{
  const p=billingPlan(a,month);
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
 const p=billingPlan(a,month);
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
function financeBillingView(){
 const plans=finAll().filter(a=>['retainers','oneoffs'].includes(a.kind)).map(a=>[a,billingPlan(a,month)]).filter(([a,p])=>a.kind==='retainers'||p.excluded!=='Sem movimento');
 const ready=plans.filter(([a,p])=>p.ready);
 const sum=k=>fmt(ready.reduce((v,[a,p])=>v+p[k],0)/100);
 const date=s=>s?s.split('-').reverse().join('/'):'—';
 return `<div class="fin-billing-banner"><div><span class="eyebrow">FATURAÇÃO · ${esc(finMonthLabel())}</span><h2>${ready.length} de ${plans.length} serviços prontos para revisão</h2><p>Base ${sum('net')} · IVA ${sum('vat')} · Total previsto ${sum('total')}</p></div><button class="primary" data-fin-tab="retainers">Gerir avenças →</button></div>
 <div class="notice">O mês selecionado é o da emissão. O período do serviço é definido na ficha do cliente. Os valores introduzidos são considerados sem IVA. A emissão e o envio estão desligados. <button data-cycle-check="1">Consultar registos</button> ${company==='Blendd'?'<button data-cycle-connect="1">Ligar Moloni</button> <a class="button" href="/cliente.html#gestao" target="_blank" rel="noopener">Clientes e faturas de teste ↗</a> <button type="button" data-show-client-demo>Prévia de emails e área de cliente</button>':''}<span role="status" id="cycleStatus"></span></div>
 <section class="card">${head('Revisão por serviço','Abre a ficha para corrigir os dados ou incluir o serviço no ciclo.')}
 ${table(['CLIENTE / PERÍODO DE SERVIÇO','BASE / TOTAL','EMISSÃO / VENCIMENTO','ESTADO E PENDÊNCIAS',''],plans.map(([a,p])=>`<tr><td><strong>${esc(a.name)}</strong><br>${esc(finMonthLabel(p.period))}<br>${esc(p.service||FIN_KINDS[a.kind].singular)}${p.hours!=null?'<br>'+esc(String(p.hours))+' h × '+fmt(p.rate):''}</td><td>${fmt(p.net/100)}<br>${p.issues.length?'—':fmt(p.total/100)}</td><td>${date(p.date)}<br>${date(p.expiration)}</td><td><strong>${p.excluded||(p.ready?'Pronto para revisão':'Por completar')}</strong><br>${esc(p.issues.join(', '))}<span data-draft-period="${esc(p.period)}" data-draft-id="${esc(a.id)}"></span></td><td><button data-fin-edit="${esc(a.id)}">Editar</button>${p.manual?'<button data-order-for="'+esc(a.id)+'">'+(p.po?esc(p.po):'Adicionar nota')+'</button>':''}<button data-mail-for="${esc(a.id)}">Ver email</button></td></tr>`))}</section>`;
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
 <div class="fin-form-section" id="finBillingFields"><h3>03 <span>Faturação automática mensal</span></h3><div class="fin-form-help">O valor é a base sem IVA. O mês selecionado identifica o período de serviço. Os dados fiscais são partilhados com os restantes serviços do cliente.</div><div class="fin-form-grid">${finInput('Serviço / descrição na fatura','description',b.description,'text','maxlength="500"')}${finInput('Nome legal da empresa','legalName',b.legalName||'','text','maxlength="250" autocomplete="organization"').replace('<label>','<label class="fin-wide">')}${finInput('Número de encomenda / Purchase order (opcional)','purchaseOrder',b.purchaseOrder)}${finInput('NIF do cliente','nif',b.nif)}${finInput('Email para envio','email',b.email,'email')}${finSelect('Dia de emissão','day',b.day,[['','Por definir'],['last','Último dia do mês'],['1','Dia 1'],['custom','Outro dia']])}${finInput('Outro dia (1–31)','customDay',b.customDay||15,'number','min="1" max="31" step="1"')}${finInput('Prazo de pagamento (dias)','due',b.due??30,'number','min="0" max="365" step="1"')}${finSelect('IVA a aplicar','tax',b.tax,[['','Por definir'],['23','23%'],['13','13%'],['6','6%'],['0','Isento / 0%']])}${finInput('Motivo de isenção (se aplicável)','taxReason',b.taxReason||'')}<label class="fin-check fin-wide"><input name="include" type="checkbox" ${b.include?'checked':''}> Incluir no ciclo de rascunhos automáticos</label></div><div class="fin-form-help">O IVA é uma regra para a futura fatura. Não altera os valores importados nem os totais do resumo.</div></div></div><div class="fin-drawer-footer"><span id="finFormError" role="alert"></span><div><button type="button" data-fin-close>Cancelar</button><button type="submit" class="primary">Guardar alterações</button></div></div></form>`;
 modal.showModal();finUpdateForm();$('#finForm').onsubmit=ev=>finSubmit(ev,month);if(b.requiresPO){fManualFields()}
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

function financeGlobalSummary(){const t=totals();return `<div class="fin-overline">RESUMO GERAL<span>${finMonthLabel().toUpperCase()}</span></div><div class="fin-metrics"><div><label>Receitas previstas</label><strong>${fmt(t.income)}</strong><small>Todas as empresas com valores registados</small></div><div><label>Despesas previstas</label><strong>${fmt(t.expenses)}</strong><small>Custos registados</small></div><div class="net"><label>Resultado previsto</label><strong>${fmt(t.balance)}</strong><small>Custos adicionais de trabalhadores pendentes</small></div></div><div class="fin-section-title"><h2>Resumo por empresa</h2><span>Seleciona uma empresa para gerir as suas áreas.</span></div><div class="company-cards">${['Blendd','UP'].map(c=>{const v=totals(c),has=db.finance.some(a=>!a.archived&&a.company===c);return `<button class="card company" data-company="${c}"><div class="company-top"><div class="logo ${c==='UP'?'up':''}">${c==='UP'?'up.':'b.'}</div><h2>${c==='UP'?'Urgent Plumber':'Blendd'}</h2><span style="margin-left:auto">↗</span></div>${has?`<div class="company-numbers"><div><small>RECEITAS</small><strong>${fmt(v.income)}</strong></div><div><small>DESPESAS</small><strong>${fmt(v.expenses)}</strong></div><div><small>RESULTADO</small><strong>${fmt(v.balance)}</strong></div></div>`:'<p>Valores ainda por registar.</p>'}<p style="margin-top:22px;font-size:11px">Abrir áreas de ${c} →</p></button>`}).join('')}</div><div class="fin-footnote">As avenças, one shots e despesas estão dentro de cada empresa. As dívidas têm uma área própria no menu.</div>`}

function finSettlementButton(account,entry){
 if(!entry || entry.amount<=0 || entry.status==='Suspenso')return '';
 const label=['Pago','Recebido'].includes(entry.status)?entry.status+' · desfazer':FIN_KINDS[account.kind].side==='Receita'?'Marcar recebido':'Marcar pago';
 return '<button data-fin-settle="'+esc(account.id)+'">'+label+'</button>';
}


