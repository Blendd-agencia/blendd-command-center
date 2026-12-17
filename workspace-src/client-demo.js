// Isolated demo. No workspace records, payments or network writes.
function blenddDemo(root){
 const invoices=[
 ['FT 26/142','2026-12-01','2026-12-31',61500,61500,'Gestão de campanhas'],
 ['FT 26/128','2026-11-10','2026-12-10',49200,29200,'Design de interfaces'],
 ['FT 26/117','2026-11-01','2026-12-01',61500,61500,'Gestão de campanhas'],
 ['FT 26/104','2026-10-01','2026-10-31',61500,0,'Gestão de campanhas']
 ].map(([number,date,due,total,balance,service],i)=>({number,date,due,total,balance,service,i,state:balance?'open':'paid'}));
 const day='2026-12-17',money=n=>billingMoney(n,false),dt=d=>billingDate(d,false);
 const late=d=>d.balance>0&&d.due<day;
 const label=d=>!d.balance?'Paga':late(d)?'Vencida':'Em aberto';
 const sum=list=>list.reduce((v,d)=>v+d.balance,0);
 const posts=[['18 dez','Instagram','Uma mesa para o inverno','Fotografia de produto','A aprovar'],['21 dez','LinkedIn','Um ano em três projetos','Carrossel','Em preparação'],['23 dez','Instagram','Boas festas','Vídeo','Agendado']];
 const steps=['Briefing','Estrutura do site','Design','Desenvolvimento','Testes','Lançamento'];
 let selected=new Set(),view='new',scope='all',lang='pt',filter='Todas',stage=2,submitted=false,feedback='';
 const map={new:'Nova fatura',late:'Saldo vencido',portal:'Área de cliente'};
 const canSocial=()=>['all','social'].includes(scope),canWeb=()=>['all','web'].includes(scope);
 const btn=(k,v,active=false)=>`<button data-go="${k}" aria-pressed="${active}">${v}</button>`;
 const css=`
 :host{display:block;color-scheme:light}*{box-sizing:border-box} .demo{background:#f4f4f7;color:#181720;font:14px/1.5 Poppins,Arial,sans-serif;min-height:100vh;text-align:left}
 button,input,select,textarea{font:inherit}button,select{cursor:pointer;background:white;border:1px solid #dcdce4;border-radius:26px;padding:9px 16px;color:#292830;font-weight:600;font-size:13px}
 button:hover{border-color:#dc147d}button:disabled{opacity:.45;cursor:default}button[aria-pressed=true],.primary{background:#121116;border-color:#121116;color:white}
 .bar,.row,.actions,nav,.top,.tabs{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.bar,.row,.top{justify-content:space-between}
 .bar{background:#fff;padding:13px 4%;border-bottom:1px solid #dddde5}.bar strong,.eyebrow{font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#686673}
 .tabs{gap:4px}.tabs button{border:0}.wrap{max-width:1160px;margin:auto;padding:28px 4% 55px}.mail{max-width:620px;margin:auto}.subject{color:#565562;font-size:13px;margin:0 0 15px}
 .top{background:#000;color:white;padding:19px 5%}.top img{width:128px}.top span{color:#ccc;font-size:12px}.glow{height:3px;background:linear-gradient(90deg,#2814cf,#79298f,#f10c81,#f00f43)}
 nav{background:white;padding:0 5%;border-bottom:1px solid #e4e3e9;gap:24px}nav button,nav button[aria-pressed=true]{border:0;padding:16px 0;border-radius:0;color:#62606a;background:white;border-bottom:3px solid transparent}nav button[aria-pressed=true]{color:#111;border-color:#f10c81}
 h1,h2,h3,p{margin:0}h1{font-size:clamp(26px,4vw,36px);line-height:1.2;letter-spacing:-1.6px;margin:8px 0 20px}h1 span{color:#ee0c81}h2{font-size:18px;letter-spacing:-.4px}small,.sub{color:#64636f;font-size:12px}small{display:block}
 .cards,.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-bottom:18px}.card,.panel{background:white;border:1px solid #e6e5ec;border-radius:16px;padding:22px;min-width:0}.card b{font-size:26px;letter-spacing:-1px;display:block;margin:4px 0}.card:first-child{background:#121116;color:white}.card:first-child small{color:#cccbd6}.pink{color:#b50960}.panel+.panel{margin-top:15px}
 .line{padding:16px 0;border-bottom:1px solid #eeedf3}.line:last-child{border:0}.tools{margin-bottom:18px}
 .select{background:#fff2f8;padding:14px 16px;border-radius:10px;margin-bottom:12px;color:#90154f}.list{width:100%;border-collapse:collapse;font-size:13px}.list th{text-align:left;color:#686673;font-weight:500;font-size:12px}.list th,.list td{padding:14px 8px;border-bottom:1px solid #edecf1}.list tr:last-child td{border-bottom:0}.list .right{text-align:right}.list input{accent-color:#bd0c68;width:17px;height:17px;cursor:pointer}
 .pill{display:inline-block;font-size:11px;font-weight:600;padding:5px 10px;border-radius:16px;background:#fff2d6;color:#815009}.bad{background:#ffedf3;color:#af1449}.good{background:#dcf7ed;color:#136849}
 .link{border:0;padding:5px;color:#a60055;background:transparent}.note{margin-top:18px;font-size:12px;color:#686673}.steps{display:flex;flex-wrap:wrap;gap:8px;margin:20px 0}.step{border-top:4px solid #eee;padding:10px 0;flex:1;min-width:115px;font-size:12px}.done{border-color:#16151a}.active{border-color:#f10c81}
 dialog{max-width:min(500px,94%);width:100%;border:0;padding:26px;border-radius:18px;color:#15151b}dialog::backdrop{background:#100c20aa}textarea{width:100%;border:1px solid #ccc;padding:12px;border-radius:9px;margin:12px 0;min-height:100px}
 @media(max-width:940px){.bar{gap:8px}.bar strong{width:100%}.tabs{gap:0}.tabs button,button,select{font-size:12px;padding:8px 10px}.panel,.card{padding:15px}.cards{grid-template-columns:1fr 1fr;gap:8px}.card:first-child{grid-column:span 2}.card b{font-size:21px}.grid{grid-template-columns:1fr}.wrap{padding:20px 12px}.list,.list tbody{display:block}.list thead{display:none}.list tr{display:grid;grid-template-columns:1fr 1fr;border-top:1px solid #e5e5eb;padding:10px 0;align-items:center}.list td{display:block;border:0;padding:5px}.list td:nth-child(even){text-align:right}.list td[data-label]:before{display:block;content:attr(data-label);color:#74717e;font-size:11px}.list input{vertical-align:middle;margin-left:0}.list td:first-child{grid-column:span 2}.list td:last-child{grid-column:span 2;text-align:left}.list .right{text-align:left}.list td:nth-child(even){text-align:right}nav{gap:0 18px}nav button{padding:11px 0}.top img{width:102px}.top{gap:4px}.demo{font-size:13px}}
 .layout{display:grid;grid-template-columns:210px minmax(0,1fr);min-height:75vh}.layout nav{align-content:start;display:grid;gap:6px;grid-template-columns:1fr;padding:22px 12px;background:#09090b}.layout nav button{border:0;border-radius:9px;color:#ddd;background:none;padding:13px 10px;text-align:left}.layout nav button[aria-pressed=true]{color:white;background:#292831;box-shadow:inset 3px 0 #f10c81}.layout .wrap{width:100%;margin-top:0;min-width:0}
 @media(max-width:940px){.layout{grid-template-columns:155px minmax(0,1fr)}.layout nav{padding:10px 6px}.layout nav button{font-size:12px}.wrap{padding-inline:10px}}
 @media(max-width:760px){.layout{display:block}.layout nav{display:flex;flex-direction:column;align-items:stretch}.layout nav button{padding:8px 13px}}
 @media print{.demo>*:not(dialog){display:none}dialog{position:static;max-width:none}dialog button{display:none}}
 `;
 function email(){
 const msg=view==='new'?invoiceMessage({...invoices[0],period:'2026-12',expiration:invoices[0].due,service:'serviços de gestão de campanhas',issues:[]},'Ana',lang,true):overdueMessage(invoices,day,'Ana',lang,true);
 return `<div class="wrap"><div class="mail"><p class="subject">${msg.subject}</p>${msg.html.replaceAll('src="https://blendd-command-center.vercel.app/brand/','src="/brand/')}</div></div>`;
 }
 function finance(){
 const picked=invoices.filter(d=>selected.has(d.i)),list=invoices.filter(d=>filter==='Todas'||label(d)===filter);
 return `<div class="cards">${[['Total por pagar',invoices],['Dentro do prazo',invoices.filter(d=>d.balance&&!late(d))],['Vencido',invoices.filter(late)]].map(([title,rows],i)=>`<section class="card"><small>${title}</small><b class="${i===2?'pink':''}">${money(sum(rows))}</b><small>${rows.filter(d=>d.balance).length} ${rows.filter(d=>d.balance).length===1?'fatura':'faturas'}</small></section>`).join('')}</div>
 <section class="panel"><div class="row tools"><h2>Faturas e pagamentos</h2><select aria-label="Filtrar faturas" id="filter">${['Todas','Em aberto','Vencida','Paga'].map(k=>`<option ${k===filter?'selected':''}>${k}</option>`).join('')}</select></div>
 <div class="select row"><b>${picked.length?picked.length+' selecionada'+(picked.length>1?'s':'')+' · '+money(sum(picked)):'Selecione as faturas a consultar'}</b><div class="actions"><button class="link" data-go="clear">Limpar</button><button data-go="all">Selecionar pendentes</button><button class="primary" data-go="pay" ${picked.length?'':'disabled'}>Rever pagamento</button></div></div>
 <table class="list"><thead><tr><th>Fatura</th><th>Vencimento</th><th class="right">Total</th><th class="right">Por pagar</th><th>Estado</th><th></th></tr></thead><tbody>${list.map(d=>`<tr><td><label><input type="checkbox" aria-label="Selecionar ${d.number}" data-id="${d.i}" ${selected.has(d.i)?'checked':''} ${d.balance?'':'disabled'}> <b>${d.number}</b></label><small>${d.service}</small></td><td data-label="Vencimento">${dt(d.due)}</td><td data-label="Total" class="right">${money(d.total)}</td><td data-label="Por pagar" class="right"><b>${money(d.balance)}</b></td><td><span class="pill ${late(d)?'bad':d.balance?'':'good'}">${label(d)}</span></td><td><button class="link" data-go="doc${d.i}">Ver fatura ›</button></td></tr>`).join('')}</tbody></table></section>`;
 }
 function ledger(){
 let balance=0;
 const lines=invoices.flatMap(d=>[[d.date,d.number,d.total],...(d.total>d.balance?[[d.i===3?'2026-10-27':'2026-12-04','Pagamento | '+d.number,d.balance-d.total]]:[])]).sort((a,b)=>a[0].localeCompare(b[0]));
 return `<div class="panel"><div class="row"><h2>Movimentos</h2><b>Saldo · ${money(sum(invoices))}</b></div>${lines.map(([date,title,value])=>{balance+=value;return `<div class="line row"><div><small>${dt(date)}</small>${title}</div><div style="text-align:right"><b>${money(value)}</b><small>Saldo · ${money(balance)}</small></div></div>`}).join('')}</div>`;
 }
 function social(){return `<div class="panel"><h2>Dezembro de 2026</h2>${posts.map(([date,channel,title,type,status],i)=>`<div class="line row"><div><small>${date} · ${channel} · ${type}</small><b>${title}</b></div><div class="actions"><span class="pill ${status==='A aprovar'?'':'good'}">${status}</span>${btn('post'+i,i===0&&status==='A aprovar'?'Rever publicação':'Ver publicação')}</div></div>`).join('')}</div>`}
 function website(){return `<div class="panel"><div class="row"><h2>Website institucional</h2><span class="pill">${steps[stage]}</span></div><div class="steps">${steps.map((s,i)=>`<div class="step ${i<stage?'done':i===stage?'active':''}">${i<stage?'✓':i+1} · ${s}</div>`).join('')}</div>
 <div class="line row"><div><b>Página inicial</b><small>${stage>2?'Design aprovado':feedback?'Alterações solicitadas':'Proposta de estrutura para aprovação'}</small></div>${btn('design','Ver proposta')}</div>
 <div class="line row"><div><b>Textos para a página Sobre</b><small>${submitted?'Conteúdo entregue na simulação':'A aguardar conteúdo do cliente'}</small></div>${btn('content',submitted?'Rever':'Adicionar texto')}</div>
 <div class="line row"><div><b>Mapa do site</b><small>Estrutura aprovada</small></div>${btn('map','Consultar')}</div></div>`}
 function render(){
 const mail=['new','late'].includes(view);
 const tabs={financial:'Financeiro',ledger:'Conta corrente',...(canSocial()?{social:'Post Plan'}:{}),...(canWeb()?{web:'Website'}:{})};
 root.innerHTML=`<style>${css}</style><div class="demo"><div class="bar"><strong>Prévia · Dados fictícios</strong><div class="tabs">${Object.entries(map).map(([k,v])=>btn(k,v,k==='portal'?!mail:view===k)).join('')}</div>
 ${mail?`<div class="tabs">${btn('pt','PT',lang==='pt')}${btn('en','EN',lang==='en')}</div>`:`<select id="scope" aria-label="Serviços do cliente">${[['all','Social Media + Website'],['social','Social Media'],['web','Website'],['none','Só financeiro']].map(([k,v])=>`<option value="${k}" ${k===scope?'selected':''}>${v}</option>`).join('')}</select>`}</div>
 ${mail?email():`<div class="top"><img src="/brand/blendd-logo.png" alt="Blendd"><div style="text-align:right"><b>Casa Norte</b><br><span>Ana Martins · Cliente</span></div></div><div class="glow"></div><div class="layout"><nav>${Object.entries(tabs).map(([k,v])=>btn(k,v,k===view)).join('')}</nav>
 <div class="wrap"><div class="eyebrow">Área de cliente &nbsp; / &nbsp; 17 dez 2026</div><h1>${tabs[view]}<span>.</span></h1>${view==='financial'?finance():view==='ledger'?ledger():view==='social'?social():website()}<p class="note">Demonstração local. As alterações desaparecem ao fechar. Não são efetuados pagamentos nem envios.</p></div></div>`}
 <dialog aria-label="Detalhes"></dialog></div>`;
 }
 function modal(title,body){const d=root.querySelector('dialog');d.innerHTML=`<div class="row"><h2>${title}</h2>${btn('close','Fechar')}</div><div style="margin-top:20px">${body}</div>`;d.showModal()}
 root.addEventListener('change',e=>{
 const t=e.target;if(t.id==='scope'){scope=t.value;if((view==='web'&&!canWeb())||(view==='social'&&!canSocial()))view='financial'}
 else if(t.id==='filter'){filter=t.value;selected.clear()}
 else if(t.dataset.id!=null){const i=+t.dataset.id;t.checked?selected.add(i):selected.delete(i)}else return;
 render();
 });
 root.addEventListener('click',e=>{
 const el=e.target.closest('button[data-go],a[href="#financial"]');if(!el)return;e.preventDefault();
 const k=el.dataset.go;
 if(!k){selected=new Set(invoices.filter(d=>view==='new'?d.i===0:late(d)).map(d=>d.i));filter='Todas';view='financial'}
 else if(k==='close')return root.querySelector('dialog').close();
 else if(k==='pt'||k==='en')lang=k;
 else if(k==='clear')selected.clear();
 else if(k==='all')selected=new Set(invoices.filter(d=>d.balance&&(filter==='Todas'||filter===label(d))).map(d=>d.i));
 else if(k==='pay'){const rows=invoices.filter(d=>selected.has(d.i));return modal('Resumo do pagamento',rows.map(d=>`<div class="line row">${d.number}<b>${money(d.balance)}</b></div>`).join('')+`<h2>Total · ${money(sum(rows))}</h2><p class="note">Simulação sem cobrança. Nenhum valor será transferido.</p>`)}
 else if(k.startsWith('doc')){const d=invoices[+k.slice(3)];return modal(d.number,`<b>${d.service}</b>${[['Emissão',dt(d.date)],['Vencimento',dt(d.due)],['Total',money(d.total)],['Pago',money(d.total-d.balance)],['Por pagar',money(d.balance)]].map(([a,b])=>`<div class="line row">${a}<b>${b}</b></div>`).join('')}<small>Exemplo sem validade fiscal</small>`)}
 else if(k.startsWith('post')){const i=+k.slice(4);return modal(posts[i][2],`<p>${['À mesa, o inverno começa com linho cru, cerâmica e uma boa conversa. Descubra a nova coleção Casa Norte.','Três projetos, três formas de habitar a casa. Conheça os espaços que marcaram o nosso ano.','Que nunca falte lugar para mais um à mesa. Boas festas da Casa Norte!'][i]}</p><br>${!i&&posts[0][4]==='A aprovar'?btn('approve','Aprovar')+' '+btn('revise','Pedir alterações'):posts[i][4]}`)}
 else if(k==='approve'||k==='revise')posts[0][4]=k==='approve'?'Aprovada':'Em revisão';
 else if(k==='map')return modal('Mapa do site','Início / Coleções / Sobre / Contactos');
 else if(k==='design')return modal('Página inicial','<div style="background:#eee9df;padding:28px;color:#4f4935"><small>CASA NORTE</small><h2 style="font:32px Georgia;margin:20px 0">Objetos para uma casa vivida.</h2>Conhecer a coleção ›</div><p class="line">Destaques da coleção · A nossa história · Contactos</p>'+(stage===2&&!feedback?btn('ok','Aprovar design')+' '+btn('changes','Pedir alterações'):''));
 else if(k==='ok')stage=3;
 else if(k==='changes')feedback='alterar';
 else if(k==='content'){modal('Sobre a Casa Norte','<textarea aria-label="Texto para a página Sobre" placeholder="Escreva aqui o texto de exemplo"></textarea>'+btn('save','Guardar na prévia'));root.querySelector('textarea').value=submitted||'';return}
 else if(k==='save'){const value=root.querySelector('textarea').value.trim();if(!value)return;submitted=value}
 else view=k==='portal'?'financial':k;
 render();if(!k||['new','late','portal','web','social','ledger','financial'].includes(k))root.querySelector('.demo').scrollIntoView();
 });
 render();
}

