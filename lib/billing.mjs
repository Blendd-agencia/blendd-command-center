export function finState(a,m){const change=[...(a.states||[])].filter(x=>x.from<=m).sort((a,b)=>b.from.localeCompare(a.from))[0];return change?.status||'Ativo'}
export function finEntry(a,m){
 if(a.archived||m<a.start||(a.end&&m>a.end))return null;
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

export function billingPlan(a,period){
 const b=a.billing||{}, e=finEntry(a,period), issues=[];
 const [y,m]=period.split('-').map(Number);
 const last=new Date(Date.UTC(y,m,0)).getUTCDate();
 const d=b.day==='last'?last:b.day==='1'?1:b.day==='custom'&&Number.isInteger(b.customDay)&&b.customDay>=1&&b.customDay<=31?Math.min(last,b.customDay):0;
 const issue=new Date(Date.UTC(y,m-1,d));
 const iso=date=>date.toISOString().slice(0,10);
 const due=Number.isInteger(b.due)&&b.due>=0&&b.due<=365;
 const text=k=>typeof b[k]==='string'?b[k].trim():'';
 const nif=text('nif').toUpperCase().replace(/\s/g,'').replace(/^PT(?=\d{9}$)/,'');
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
 const excluded=!e?'Sem movimento':e.status==='Suspenso'?'Suspenso':['Pago','Recebido'].includes(e.status)?'Já recebido':b.include!==true?'Fora do ciclo':'';
 return {period,issues,excluded,ready:!excluded&&!issues.length&&['retainers','oneoffs'].includes(a.kind),
  date:d?iso(issue):'',expiration:d&&due?iso(new Date(+issue+b.due*86400000)):'',
  net,vat,total:net+vat,nif,service:text('description'),po:text('purchaseOrder'),email:text('email'),
  legal:text('legalName'),tax:b.tax,reason:text('taxReason'),hours:e?.mode==='Horas'?e.hours:null,rate:e?.rate};
}
