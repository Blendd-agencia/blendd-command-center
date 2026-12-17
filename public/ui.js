(()=>{
 const root=document.body,aside=document.querySelector('#cc-sidebar'),nav=document.querySelector('#nav'),toggle=document.querySelector('#cc-menu'),shade=document.querySelector('.cc-shade'),shell=document.querySelector('.shell'),mq=matchMedia('(max-width: 900px)');
 function drawer(open,back=true){
  root.classList.toggle('cc-open',open);
  toggle.setAttribute('aria-expanded',String(open));shade.hidden=!open;
  shell.inert=open;
  if(open){aside.setAttribute('role','dialog');aside.setAttribute('aria-modal','true');aside.querySelector('.cc-close').focus()}
  else{aside.removeAttribute('role');aside.removeAttribute('aria-modal');if(back)toggle.focus()}
 }
 toggle.onclick=()=>drawer(true);
 shade.onclick=aside.querySelector('.cc-close').onclick=()=>drawer(false);
 mq.onchange=()=>drawer(false,false);
 const icons={
  overview:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  tasks:'M21 12v8H4V4h12 M9 10l4 4 9-10',
  vault:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',
  clients:'M16 21v-2a6 6 0 0 0-12 0v2 M6 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0 M17 4q6 4 0 7 M19 15q3 2 3 6',
  staff:'M3 6h18v14H3z M9 6V3h6v3 M3 12q9 4 18 0 M12 12v3',
  companyProfile:'M3 21h18 M5 21V3h10v18 M15 9h5v12 M9 7h2 M9 11h2 M9 15h2',
  settings:'M4 16v5h16v-5 M12 3v13 M7 11l5 5 5-5',
  crm:'M4 20V4 M4 20h17 M8 14l5-6 3 3 5-6',
  billing:'M5 3h14v18l-3-2-4 2-4-2-3 2z M9 8h6 M9 12h6 M9 16h3',
  transactions:'M3 7h17l-4-4 M21 17H4l4 4',
  debts:'M3 5h18v14H3z M3 10h18 M7 15h3',
  integrations:'M9 5V2 M15 5V2 M5 7h14 M7 7v4a5 5 0 0 0 10 0V7 M12 16v6'
 };
 function mark(){
  nav.querySelectorAll('button').forEach(b=>{
   const k=b.dataset.go||(!b.dataset.enter?'integrations':'');
   if(b.classList.contains('active'))b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
   if(!icons[k]||b.querySelector('svg'))return;
   if(k==='integrations')b.textContent='Integrações';
   b.querySelector('i')?.remove();
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS(svg.namespaceURI,'path');
   svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');path.setAttribute('d',icons[k]);svg.append(path);b.prepend(svg);
  });
 }
 new MutationObserver(mark).observe(nav,{childList:true});
 window.addEventListener('click',e=>{
  if(!e.target.closest('#nav button'))return;
  if(mq.matches)drawer(false,false);
  requestAnimationFrame(()=>{document.querySelector('#title').focus({preventScroll:true});window.scrollTo(0,0)});
 },true);
 document.addEventListener('keydown',e=>{
  if(e.target.matches('[role=tab][data-fin-tab]')&&['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
   e.preventDefault();const list=[...e.target.closest('[role=tablist]').querySelectorAll('[role=tab]')];
   const i=e.key==='Home'?0:e.key==='End'?list.length-1:(list.indexOf(e.target)+(e.key==='ArrowRight'?1:-1)+list.length)%list.length;
   list[i].click();document.querySelector('[role=tab][aria-selected=true]')?.focus();return;
  }
  if(!root.classList.contains('cc-open'))return;
  if(e.key==='Escape'){e.preventDefault();drawer(false)}
  if(e.key==='Tab'){
   const btns=[...aside.querySelectorAll('button,a')].filter(el=>el.offsetWidth&&!el.disabled);
   if(e.shiftKey&&document.activeElement===btns[0]){e.preventDefault();btns.at(-1).focus()}
   else if(!e.shiftKey&&document.activeElement===btns.at(-1)){e.preventDefault();btns[0].focus()}
  }
 });
 document.addEventListener('click',e=>{
  const details=document.querySelector('.bill-more details[open]');
  if(details&&(!details.contains(e.target)||e.target.closest('button,a')))details.open=false;
  if(e.target.closest('[data-clear-query]')){
   const input=document.querySelector('#clientSearch');input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#clientSearch')?.focus();
  }
 });
 document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||document.querySelector('dialog[open]'))return;
  const details=document.querySelector('.bill-more details[open]');if(details){details.open=false;details.querySelector('summary').focus()}
 });
 const banner=document.querySelector('#cloudBanner');
 function update(){banner.classList.toggle('cc-saved',['Guardado no servidor','Dados partilhados · sessão autenticada'].includes(banner.textContent))}
 new MutationObserver(update).observe(banner,{childList:true});
 function enhance(node){
  if(node.nodeType!==1)return;
  for(const el of [node,...node.querySelectorAll('.table-wrap,.kanban,dialog,button[data-close-dialog]')]){
   if(el.matches('.table-wrap,.kanban')){el.tabIndex=0;el.setAttribute('role','region');el.setAttribute('aria-label',el.closest('section')?.querySelector('h2')?.textContent||'Registos')}
   if(el.matches('button[data-close-dialog]')&&el.textContent.trim()==='×')el.setAttribute('aria-label','Fechar');
   if(el.matches('dialog')||el.closest('dialog')){
    const d=el.closest('dialog'),title=d.querySelector('h2,h1');if(title)d.setAttribute('aria-label',title.textContent);
   }
  }
 }
 new MutationObserver(changes=>{for(const r of changes)for(const e of r.addedNodes)enhance(e)}).observe(root,{childList:true,subtree:true});
 mark();update();enhance(root);
})();
