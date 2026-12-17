export function finState(a,m){const change=[...(a.states||[])].filter(x=>x.from<=m).sort((a,b)=>b.from.localeCompare(a.from))[0];return change?.status||'Ativo'}
export function finEntry(a,m){
 if(a.archived||(a.inactiveFrom&&m>=a.inactiveFrom)||m<a.start||(a.end&&m>a.end))return null;
 const original=a.months[m],term=[...(a.terms||[])].filter(t=>t.from<=m).sort((a,b)=>b.from.localeCompare(a.from))[0];
 if(!original&&!term&&!a.adjustments[m])return null;
 let entry=original?{...original,mode:original.mode||'Fixo',rate:original.rate||0}:{amount:0,status:'Previsto',date:m+'-01',periodOnly:true,mode:'Fixo',rate:0};
 if(term){entry.amount=term.amount;entry.mode=term.mode;entry.rate=term.rate;if(term.mode==='Horas'){entry.hours=original?.hours??0;entry.approved=original?.approved??false;entry.amount=entry.hours*term.rate;}}
 Object.assign(entry,a.adjustments[m]||{});
 if(entry.mode==='Horas')entry.amount=Number(entry.hours||0)*Number(entry.rate||0);
 entry.amount=Math.round(Number(entry.amount)*100)/100;
 if(finState(a,m)==='Suspenso')entry.status='Suspenso';
 return entry;
}

export function servicePeriod(a,cycle){
 const [y,m]=cycle.split('-').map(Number);
 const offset=({previous:-1,next:1})[a.billing?.serviceMonth]||0;
 return new Date(Date.UTC(y,m-1+offset,1)).toISOString().slice(0,7);
}
// Month tokens always refer to the issue cycle, even if the amounts come from a different period.
export function invoiceDescription(template,cycle,language='pt'){
 const locale=language==='en'?'en-GB':'pt-PT';
 const format=new Intl.DateTimeFormat(locale,{month:'long',year:'numeric',timeZone:'UTC'});
 const periods=[];
 const [year,month]=cycle.split('-').map(Number);
 const service=String(template||'').trim().replace(/\[\s*m[eê]s\s+(atual|actual|corrente|anterior)\s*\]/giu,(_,key)=>{
  const date=new Date(Date.UTC(year,month-1-(key.toLowerCase()==='anterior'?1:0),1));
  periods.push(date.toISOString().slice(0,7));
  return format.format(date);
 });
 const error=/[\[\]]|\{\s*m[eê]s\b/iu.test(service)?'Marcador inválido. Usa [mês atual] ou [mês anterior].':
  service.length>500?'A descrição final excede 500 caracteres. Encurta o texto.':'';
 return {service,periods,error};
}
export function billingPlan(a,cycle){
 const period=servicePeriod(a,cycle);
 const b=a.billing||{}, e=finEntry(a,period), issues=[];
 const [y,m]=cycle.split('-').map(Number);
 const last=new Date(Date.UTC(y,m,0)).getUTCDate();
 const d=b.day==='last'?last:b.day==='1'?1:b.day==='custom'&&Number.isInteger(b.customDay)&&b.customDay>=1&&b.customDay<=31?Math.min(last,b.customDay):0;
 const issue=new Date(Date.UTC(y,m-1,d));
 const iso=date=>date.toISOString().slice(0,10);
 const due=Number.isInteger(b.due)&&b.due>=0&&b.due<=365;
 const text=k=>typeof b[k]==='string'?b[k].trim():'';
 const nif=text('nif').toUpperCase().replace(/\s/g,'').replace(/^PT(?=\d{9}$)/,'');
 const manual=b.requiresPO===true;
 const po=manual?String(a.orders?.[period]||'').trim():text('purchaseOrder');
 if(b.firstCycle&&cycle<b.firstCycle)issues.push('anterior ao primeiro ciclo');
 if(manual&&!po)issues.push('nota de encomenda em falta');
 if(b.serviceMonth==='pending')issues.push('definir mês do serviço');
 if(a.hoursRequired&&e?.mode!=='Horas')issues.push('introduzir horas');
 if(a.confirmed!==true)issues.push('confirmar classificação');
 if(!text('legalName'))issues.push('nome legal');
 if(!/^[A-Z0-9.-]{4,24}$/.test(nif))issues.push('NIF');
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text('email')))issues.push('email');
 const language=a.communicationLanguage==='en'?'en':'pt';
 const description=invoiceDescription(text('description'),cycle,language);
 if(!description.service)issues.push('serviço');
 if(description.error)issues.push(description.error);
 if(!d)issues.push('dia de emissão');
 if(!due)issues.push('prazo');
 if(!['0','6','13','22','23'].includes(b.tax))issues.push('IVA');
 if(b.tax==='0'&&!text('taxReason'))issues.push('motivo de isenção');
 if(e?.mode==='Horas'&&(e.approved!==true||!(e.hours>0&&e.rate>0)))issues.push('validar horas');
 const net=Math.round((e?.amount||0)*100);
 if(!Number.isSafeInteger(net)||net<=0)issues.push('valor do mês');
 const vat=Math.round(net*Number(b.tax||0)/100);
 const excluded=!e?'Sem movimento':e.status==='Suspenso'?'Suspenso':['Pago','Recebido'].includes(e.status)?'Já recebido':manual?'Emissão manual':b.include!==true?'Fora do ciclo':'';
 return {period,cycle,manual,issues,excluded,ready:!excluded&&!issues.length&&['retainers','oneoffs'].includes(a.kind),
  date:d?iso(issue):'',expiration:d&&due?iso(new Date(+issue+b.due*86400000)):'',
  net,vat,total:net+vat,nif,service:description.service,hasMonth:description.periods.length>0,language,po,email:text('email'),
  legal:text('legalName'),tax:b.tax,reason:text('taxReason'),hours:e?.mode==='Horas'?e.hours:null,rate:e?.rate};
}

function billingText(value){return String(value??'').replace(/[\r\n]+/g,' ').replace(/\s*[—–]\s*|\s+-\s+/g,' | ').trim()}
function billingMoney(cents,en){return new Intl.NumberFormat(en?'en-GB':'pt-PT',{style:'currency',currency:'EUR'}).format(cents/100)}
function billingDate(day,en){
 if(!day)return en?'[due date]':'[data de vencimento]';
 return new Intl.DateTimeFormat(en?'en-GB':'pt-PT',{day:'2-digit',month:en?'long':'2-digit',year:'numeric',timeZone:'UTC'}).format(new Date(day+'T00:00:00Z'));
}
export function invoiceMessage(p,contact='',language='pt',preview=false){
 const en=language==='en',locale=en?'en-GB':'pt-PT';
 const label=new Intl.DateTimeFormat(locale,{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(p.period+'-01T00:00:00Z'));
 const amount=p.issues.some(x=>['valor do mês','IVA','validar horas','introduzir horas'].includes(x))?(en?'[amount]':'[valor]'):billingMoney(p.total,en);
 const po=billingText(p.po),number=billingText(p.number)||(en?'[number]':'[número]');
 const subject=['Blendd',(en?'Invoice ':'Fatura ')+number,label];
 if(po)subject.push((en?'PO ':'NE ')+po);
 return billingNotice({contact,en,preview,po,subject:subject.join(' | '),amount,
  title:en?'New invoice':'Nova fatura',
  intro:en?'Please find attached invoice '+number+' for the services provided in '+label+'.':'Segue em anexo a fatura '+number+' referente a '+(billingText(p.service)||'serviços prestados')+(p.hasMonth?'':' em '+label)+'.',
  rows:[{number,date:p.date,due:p.expiration,amount}]});
}
export function overdueMessage(documents,asOf,contact='',language='pt',preview=false){
 const en=language==='en';
 const valid=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
 if(!valid(asOf))throw Error('Data de referência inválida.');
 const seen=new Set(),rows=[];
 let total=0;
 for(const d of documents){
  if(d.state!=='open'||!valid(d.due)||d.due>=asOf||!Number.isSafeInteger(d.balance)||d.balance<=0)continue;
  const number=billingText(d.number);
  if(!number||seen.has(number)||!valid(d.date)||d.date>d.due)throw Error('Documento inválido ou repetido.');
  seen.add(number);total+=d.balance;
  rows.push({number,date:d.date,due:d.due,amount:billingMoney(d.balance,en)});
 }
 if(!rows.length)return null;
 const plural=rows.length>1;
 return billingNotice({contact,en,preview,rows,late:true,amount:billingMoney(total,en),
  title:en?'Outstanding balance':'Saldo vencido',
  subject:'Blendd | '+(en?'Payment reminder':plural?'Faturas vencidas':'Fatura vencida')+' | '+billingDate(asOf,en),
  intro:en?'As of '+billingDate(asOf,en)+', our records show the following overdue balance.':('À data de '+billingDate(asOf,en)+', '+(plural?'as seguintes faturas encontram-se':'a seguinte fatura encontra-se')+' por regularizar.')});
}
function billingNotice({contact,en,preview,rows,late=false,amount,po,subject,title,intro}){
 const name=billingText(contact).replace(/,+$/,'');
 const greeting=name?(en?'Hello ':'Olá ')+name+',':en?'Hello,':'Bom dia,';
 const fields=en?['Invoice','Due date','Amount due']:['Fatura','Vencimento','Por pagar'];
 const total=en?(late?'Total overdue':'Amount due'):(late?'Total vencido':'Total a pagar');
 const reference=po?(en?'Purchase order: ':'Nota de encomenda: ')+po:'';
 const note=late?(en?'Please arrange payment of the overdue balance. If you have already paid, please disregard this reminder.':'Pedimos que regularize o valor em atraso. Se já efetuou o pagamento, pode ignorar este aviso.'):(en?'Please include the invoice number as your payment reference.':'Ao fazer a transferência, indique o número da fatura na descrição do pagamento.');
 const help=en?'If you have any questions, please reply to this email.':'Se tiver alguma questão, pode responder diretamente a este email.';
 const thanks=en?'Thank you,':'Obrigado,',team=en?'The Blendd team':'Equipa Blendd';
 const body=[greeting,intro,reference,rows.map(r=>r.number+' | '+fields[1]+': '+billingDate(r.due,en)+' | '+r.amount).join('\n'),total+': '+amount+(late?'':'\n'+(en?'Due date':'Data de vencimento')+': '+billingDate(rows[0].due,en)),note,help,thanks+'\n'+team+'\nShortcode, Lda | blendd.pt'].filter(Boolean).join('\n\n');
 const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 const assets='https://blendd-command-center.vercel.app/brand/';
 const font='Poppins,Arial,Helvetica,sans-serif';
 const attrs='cellpadding="0" cellspacing="0" border="0" width="100%"';
 const para=t=>`<p style="font:400 15px/23px ${font};color:#292833;margin:0 0 15px">${esc(t)}</p>`;
 const html=`<table role="presentation" ${attrs} lang="${en?'en':'pt-PT'}" style="table-layout:fixed;width:100%;text-align:left"><tr><td align="center">
 <table role="presentation" ${attrs} bgcolor="#ffffff" style="width:100%;max-width:620px;table-layout:fixed;background:#fff;color:#16151a;text-align:left;overflow-wrap:anywhere;font-family:${font};border:1px solid #e8e7ed">
 <tr><td bgcolor="#000000" style="padding:0 6%;background:#000">
 <table role="presentation" ${attrs} style="width:100%;table-layout:fixed"><tr>
 <td width="55%" style="padding:16px 0"><a href="https://blendd.pt/" style="color:#fff"><img src="${assets}blendd-logo.png" alt="Blendd" width="146" style="display:block;width:100%;max-width:146px;height:auto"></a></td>
 <td width="45%" align="right" valign="bottom"><img src="${assets}blendd-cat.jpg" alt="" width="207" style="display:block;width:100%;max-width:207px;height:auto"></td>
 </tr></table></td></tr>
 <tr><td height="3" bgcolor="#f10c81" style="height:3px;line-height:3px;font-size:1px;background:linear-gradient(90deg,#2814cf,#79298f,#f10c81,#f00f43)">&nbsp;</td></tr>
 <tr><td style="padding:26px 6% 23px">
 <h1 style="font:700 29px/35px ${font};letter-spacing:-1.3px;color:#121117;margin:0 0 20px">${title}<span style="color:#f10c81">.</span></h1>
 ${para(greeting)}${para(intro)}${reference?para(reference):''}
 <table ${attrs} style="width:100%;table-layout:fixed;border-collapse:collapse;font:13px/19px ${font};color:#171621">
 <tr>${fields.map((f,i)=>`<th scope="col" align="${i===2?'right':'left'}" style="padding:8px 0;color:#63616d;font-size:12px;border-bottom:1px solid #cccbd3">${f}</th>`).join('')}</tr>
 ${rows.map(r=>`<tr><td style="padding:11px 3px 11px 0;border-bottom:1px solid #eae9ed"><b>${esc(r.number)}</b>${r.date?'<br><span style="color:#696774;font-size:11px">'+esc(billingDate(r.date,en))+'</span>':''}</td><td style="border-bottom:1px solid #eae9ed;color:${late?'#ac1644':'#171621'}">${esc(billingDate(r.due,en))}</td><td align="right" style="border-bottom:1px solid #eae9ed;font-weight:bold">${esc(r.amount)}</td></tr>`).join('')}
 <tr bgcolor="#f7f6fa"><th colspan="2" align="left" style="padding:14px 0 14px 9px">${total}</th><td align="right" style="padding:14px 6px 14px 0;color:#aa075c;font-weight:700;font-size:16px">${esc(amount)}</td></tr></table>
 ${preview===true?`<p style="margin:22px 0 0;text-align:center"><a href="#financial" style="display:inline-block;background:#111014;color:#fff;text-decoration:none;padding:13px 22px;border-radius:28px;font:bold 14px ${font}">${en?'View invoices':'Consultar faturas'} &nbsp;›</a></p>`:''}
 <div style="height:20px;line-height:20px">&nbsp;</div>${para(note)}${para(help)}
 <p style="margin:0;font:14px/22px ${font}">${thanks}<br><b>${team}</b></p>
 <p style="margin:3px 0 0;font:12px/20px ${font};color:#65636f">Shortcode, Lda &nbsp;|&nbsp; <a href="https://blendd.pt/" style="color:#a8065c">blendd.pt</a></p>
 </td></tr></table></td></tr></table>`;
 return {subject,body,html};
}

