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
 const assets='https://blendd-command-center.vercel.app/brand/';
 const font='Poppins,Arial,Helvetica,sans-serif';
 const paragraph=t=>`<p style="font:400 15px/24px ${font};color:#ededf1;margin:0 0 17px">${t}</p>`;
 const fields=details.split('\n').map(line=>[line.slice(0,line.indexOf(': ')),line.slice(line.indexOf(': ')+2)]);
 const field=([label,value],accent=false)=>`<div style="font:400 13px/18px ${font};color:#c6c6d0;margin-bottom:6px">${label}</div><div style="font:700 ${accent?'24':'20'}px/29px ${font};letter-spacing:-.7px;color:${accent?'#ff3199':'#fff'};overflow-wrap:anywhere">${value}</div>`;
 const attrs='role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"';
 return `<table ${attrs} lang="${en?'en':'pt-PT'}" style="table-layout:fixed;width:100%;text-align:left"><tr><td align="center">
 <table ${attrs} bgcolor="#000000" style="width:100%;max-width:620px;table-layout:fixed;background:#000;color:white;text-align:left;overflow-wrap:anywhere;font-family:${font}">
 <tr><td style="padding:0 6%">
 <table ${attrs} style="width:100%;table-layout:fixed"><tr>
 <td width="41%" style="padding:22px 0"><a href="https://blendd.pt/" style="color:white"><img src="${assets}blendd-logo.png" alt="Blendd" width="165" style="display:block;width:100%;max-width:165px;height:auto;border:0"></a></td>
 <td width="59%" valign="bottom"><img src="${assets}blendd-cat.jpg" alt="" width="322" style="display:block;width:100%;height:auto"></td>
 </tr></table></td></tr>
 <tr><td height="3" bgcolor="#f10c81" style="height:3px;line-height:3px;font-size:1px;background:linear-gradient(90deg,#2814cf,#203c9c,#79298f,#f10c81,#f00f43)">&nbsp;</td></tr>
 <tr><td style="padding:28px 6% 6px">
 <p style="font:700 33px/39px ${font};letter-spacing:-1.6px;color:#fff;margin:0 0 14px">${greeting.slice(0,-1)}<span style="color:#f10c81">,</span></p>
 ${paragraph(intro)}
 <table ${attrs} style="width:100%;table-layout:fixed;border-top:1px solid #37373b;border-bottom:1px solid #37373b">
 <tr><td valign="bottom" style="padding:16px 8px 17px 0">${field(fields[0],true)}</td>
 <td valign="bottom" align="right" style="padding:16px 0 17px">${field(fields[1])}</td></tr>
 ${fields[2]?`<tr><td colspan="2" style="padding-bottom:14px">${field(fields[2])}</td></tr>`:''}</table>
 <div style="height:21px;line-height:21px">&nbsp;</div>
 ${paragraph(payment)}${paragraph(questions)}
 <p style="font:400 15px/24px ${font};color:#ededf1;margin:0">${thanks}<br><strong style="font-size:17px;color:#fff">${team.replace('Blendd','<span style="color:#ff3199">Blendd</span>')}</strong></p>
 <p style="margin:5px 0 0;font:400 13px/20px ${font};color:#bfbfc8">Shortcode, Lda &nbsp;|&nbsp; <a href="https://blendd.pt/" style="color:white;text-decoration:underline">blendd.pt</a></p>
 </td></tr><tr><td><img width="620" alt="" src="${assets}blendd-lights.jpg" style="display:block;width:100%;height:auto;border:0"></td></tr></table></td></tr></table>`;
}
