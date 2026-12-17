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
