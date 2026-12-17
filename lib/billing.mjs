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
 if(manual&&!po)issues.push('nota de encomenda em falta');
 if(b.serviceMonth==='pending')issues.push('definir mês do serviço');
 if(a.hoursRequired&&e?.mode!=='Horas')issues.push('introduzir horas');
 if(a.confirmed!==true)issues.push('confirmar classificação');
 if(!text('legalName'))issues.push('nome legal');
 if(!/^[A-Z0-9.-]{4,24}$/.test(nif))issues.push('NIF');
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text('email')))issues.push('email');
 if(!text('description'))issues.push('serviço');
 if(!d)issues.push('dia de emissão');
 if(!due)issues.push('prazo');
 if(!['0','6','13','23'].includes(b.tax))issues.push('IVA');
 if(b.tax==='0'&&!text('taxReason'))issues.push('motivo de isenção');
 if(e?.mode==='Horas'&&(e.approved!==true||!(e.hours>0&&e.rate>0)))issues.push('validar horas');
 const net=Math.round((e?.amount||0)*100);
 if(!Number.isSafeInteger(net)||net<=0)issues.push('valor do mês');
 const vat=Math.round(net*Number(b.tax||0)/100);
 const excluded=!e?'Sem movimento':e.status==='Suspenso'?'Suspenso':['Pago','Recebido'].includes(e.status)?'Já recebido':manual?'Emissão manual':b.include!==true?'Fora do ciclo':'';
 return {period,cycle,manual,issues,excluded,ready:!excluded&&!issues.length&&['retainers','oneoffs'].includes(a.kind),
  date:d?iso(issue):'',expiration:d&&due?iso(new Date(+issue+b.due*86400000)):'',
  net,vat,total:net+vat,nif,service:text('description'),po,email:text('email'),
  legal:text('legalName'),tax:b.tax,reason:text('taxReason'),hours:e?.mode==='Horas'?e.hours:null,rate:e?.rate};
}

export function invoiceMessage(p,contact='',language='pt'){
 const en=language==='en',locale=en?'en-GB':'pt-PT';
 const clean=value=>String(value||'').replace(/[\r\n]+/g,' ').replace(/\s*[—–]\s*|\s+-\s+/g,' | ').trim();
 const name=clean(contact).replace(/,+$/,'');
 const label=new Intl.DateTimeFormat(locale,{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(p.period+'-01T00:00:00Z'));
 const amount=p.issues.some(x=>['valor do mês','IVA','validar horas','introduzir horas'].includes(x))
  ?(en?'[amount]':'[valor]'):new Intl.NumberFormat(locale,{style:'currency',currency:'EUR'}).format(p.total/100);
 const date=p.expiration?new Intl.DateTimeFormat(locale,{day:'2-digit',month:en?'long':'2-digit',year:'numeric',timeZone:'UTC'}).format(new Date(p.expiration+'T00:00:00Z')):(en?'[due date]':'[data de vencimento]');
 const po=clean(p.po);
 const subject=['Blendd',en?'Invoice [number]':'Fatura [número]',label];
 if(po)subject.push((en?'PO ':'NE ')+po);
 const paragraphs=en?[
  name?'Hello '+name+',':'Hello,',
  'Please find attached invoice [number] for the services provided in '+label+'.',
  'Amount due: '+amount+'\nDue date: '+date+(po?'\nPurchase order: '+po:''),
  'Please include the invoice number as your payment reference.',
  'If you have any questions, please reply to this email.',
  'Thank you,\nThe Blendd team'
 ]:[
  name?'Olá '+name+',':'Bom dia,',
  'Segue em anexo a fatura [número] referente a '+(clean(p.service)||'serviços prestados')+' em '+label+'.',
  'Total a pagar: '+amount+'\nData de vencimento: '+date+(po?'\nNota de encomenda: '+po:''),
  'Ao efetuar a transferência, agradecemos que indique o número da fatura na descrição do pagamento.',
  'Se tiver alguma questão sobre a fatura, pode responder diretamente a este email.',
  'Obrigado,\nEquipa Blendd'
 ];
 return {subject:subject.join(' | '),body:paragraphs.join('\n\n')+'\nShortcode, Lda | blendd.pt',html:invoiceEmailHtml(paragraphs,en)};
}

// Table layout and inline styles for email clients. All dynamic fields are plain text.
function invoiceEmailHtml(paragraphs,en){
 const escape=t=>t.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 const [greeting,intro,details,payment,questions,closing]=paragraphs.map(escape);
 const [thanks,team]=closing.split('\n');
 const paragraph=text=>'<p style="margin:0 0 18px;font:15px/24px Arial,Helvetica,sans-serif;color:#22232b">'+text+'</p>';
 const rows=details.split('\n').map((line,i)=>{
  const k=line.indexOf(': ');
  return `<tr><td style="padding:6px 10px 6px 0;font:14px/21px Arial,sans-serif;color:#494956">${line.slice(0,k)}</td><td align="right" style="padding:6px 0;font:bold ${i?14:18}px/22px Arial,sans-serif;color:#13131b;overflow-wrap:anywhere">${line.slice(k+2)}</td></tr>`;
 }).join('');
 return `<table role="presentation" lang="${en?'en':'pt-PT'}" width="100%" cellpadding="0" cellspacing="0" style="background:#fff;text-align:left;overflow-wrap:anywhere;table-layout:fixed">
 <tr><td><table role="presentation" width="100%" style="max-width:580px" cellspacing="0" cellpadding="0">
 <tr><td style="padding:20px 16px 24px"><a href="https://blendd.pt/"><img src="https://blendd.pt/brand/blendd-logo.png" width="124" alt="Blendd" style="display:block;border:0;width:124px;height:auto"></a></td></tr>
 <tr><td style="padding:0 16px">
 ${paragraph(greeting)}${paragraph(intro)}
 <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f6f6fa;border-left:3px solid #e3368b"><tr><td style="padding:10px 16px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="table-layout:fixed">${rows}</table></td></tr></table>
 <div style="height:20px;line-height:20px">&nbsp;</div>
 ${paragraph(payment)}${paragraph(questions)}
 <p style="margin:0 0 5px;font:15px/23px Arial,sans-serif;color:#22232b">${thanks}</p>
 <p style="margin:0 0 4px;font:bold 16px/23px Arial,sans-serif;color:#11111a">${team}</p>
 <p style="margin:0 0 20px;font:13px/21px Arial,sans-serif;color:#565660">Shortcode, Lda &nbsp;|&nbsp; <a href="https://blendd.pt/" style="color:#b41360;text-decoration:underline">blendd.pt</a></p>
 </td></tr></table></td></tr></table>`;
}
