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

export function invoiceMessage(p,contact=''){
 const label=new Intl.DateTimeFormat('pt-PT',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(p.period+'-01T00:00:00Z'));
 const amount=new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'}).format(p.total/100);
 const date=p.expiration?p.expiration.split('-').reverse().join('/'):'[data de vencimento]';
 return {subject:'Blendd | Fatura [número] | '+label+(p.po?' | NE '+p.po:''),
 body:[contact?'Olá, '+contact+',':'Bom dia,',
 'Segue em anexo a fatura [número] referente a '+(p.service||'[serviço]')+', de '+label+'.',
 'Total a pagar: '+(p.issues.some(x=>['valor do mês','IVA','validar horas','introduzir horas'].includes(x))?'[valor]':amount)+'\nData de vencimento: '+date+(p.po?'\nNota de encomenda: '+p.po:''),
 'Ao efetuar a transferência, agradecemos que indique o número da fatura na descrição do pagamento.',
 'Se tiver alguma questão sobre a fatura, pode responder diretamente a este email.',
 'Obrigado,\nEquipa Blendd'].join('\n\n')};
}
