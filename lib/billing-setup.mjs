// Initial rules are private data. Apply once through the existing admin save and audit flow.
export function setupBilling(db,rules){
 if(!rules||db.finance.some(a=>a.billingSetup===rules.version))return;
 for(const rule of rules.items){
  let a=db.finance.find(x=>x.company==='Blendd'&&x.kind==='retainers'&&x.id===rule.id);
  if(!a&&rule.create){
   if(db.finance.some(x=>x.company==='Blendd'&&x.name.toLowerCase()===rule.name.toLowerCase()))continue;
   const clientId='client-'+rule.id;
   db.clients.push({id:clientId,name:rule.name,company:'Blendd',status:'Por confirmar',billing:{},start:rule.start,notes:''});
   a={id:rule.id,name:rule.name,clientId,company:'Blendd',kind:'retainers',start:rule.start,end:'',notes:'',archived:false,months:{},terms:[],states:[],adjustments:{},billing:{due:30,description:'',email:'',nif:'',tax:'',rate:0,customDay:15}};
   db.finance.push(a);
  }
  if(!a||a.archived||a.name!==rule.name)continue;
  const c=db.clients.find(x=>x.company==='Blendd'&&x.id===a.clientId);
  if(!c)continue;
  a.billingSetup=rules.version;
  if(rule.stop){a.inactiveFrom=rule.stop;a.billing.include=false;continue}
  const mode=rule.hourly?'Horas':'Fixo';
  const amount=rule.hourly?0:a.months['2026-12']?.amount;
  a.confirmed=true;
  a.hoursRequired=!!rule.hourly;
  c.billing={...c.billing,serviceMonth:rule.period,requiresPO:!!rule.po};
  for(const x of db.finance.filter(x=>x.clientId===c.id)){
   x.billing={...x.billing,serviceMonth:rule.period,requiresPO:!!rule.po,...(rule.po?{include:false}:{})};
  }
  Object.assign(a.billing,{mode,day:rule.day,include:false});
  if(!a.terms.length&&Number.isFinite(amount))a.terms.push({from:rule.hourly?'2026-12':'2027-01',amount,mode,rate:0});
 }
}


// Apply through the authenticated, revision-checked workspace save, never over later edits.
export function setupDescriptions(db,rules){
 for(const rule of rules?.items||[]){
  const a=db.finance.find(x=>x.id===rule.id&&x.clientId===rule.clientId&&x.kind==='retainers'&&x.company==='Blendd');
  const c=db.clients.find(x=>x.id===rule.clientId&&x.company==='Blendd');
  if(!a||!c||a.archived||a.descriptionSetup||a.billing?.include!==false||a.billing.serviceMonth!==rule.period||a.billing.description!==rule.before)continue;
  if(c.communicationLanguage&&c.communicationLanguage!==rule.language)continue;
  c.communicationLanguage=rule.language;
  a.billing.description=rule.description;
  a.descriptionSetup=true;
 }
}

// Import only the reviewed services, leaving subsequent manual edits intact.
export function setupJanuary(db,rules){
 for(const r of rules?.items||[]){
  const a=db.finance.find(x=>x.company==='Blendd'&&x.id===r.id&&x.clientId===r.clientId&&x.kind===r.kind&&x.name===r.name);
  const c=db.clients.find(x=>x.company==='Blendd'&&x.id===r.clientId);
  if(!a||!c||a.archived||a.inactiveFrom||a.januarySource||a.billing?.include!==false)continue;
  const b=a.billing;
  if(b.description!==r.before||b.day!==r.day||b.serviceMonth!==r.period||b.rate||b.due!==30)continue;
  if(c.communicationLanguage&&c.communicationLanguage!==r.language)continue;
  if(Object.keys(r.shared).some(k=>[b,c.billing||{}].some(v=>v[k]&&v[k]!==r.shared[k]&&!(k==='serviceMonth'&&v[k]===r.period))))continue;
  if(a.moloni&&Object.keys(r.mapping).some(k=>a.moloni[k]!==r.mapping[k]))continue;
  if(b.tax&&b.tax!==r.fields.tax)continue;
  c.billing={...c.billing,...r.shared};
  c.communicationLanguage=r.language;
  Object.assign(b,r.shared,r.fields,{include:false});
  a.moloni={...r.mapping};
  a.januarySource=r.source;
  if(r.kind==='retainers'){
   b.day='1';
   b.firstCycle='2027-01';
   if(r.fields.rate){
    const t=a.terms.find(t=>t.mode==='Horas'&&t.from==='2026-12'&&!t.rate);
    if(t)t.rate=r.fields.rate;
    const dec=a.adjustments?.['2026-12'];
    if(dec?.mode==='Horas'&&!dec.approved&&!dec.hours&&!dec.rate)dec.rate=r.fields.rate;
   }
  }
 }
}
