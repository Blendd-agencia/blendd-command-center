(()=>{
 const params=new URLSearchParams(location.search);
 history.replaceState(null,'',location.pathname);
 const info=document.querySelector('#info'),btn=document.querySelector('button');
 const key='cc-moloni-pending';
 let pending;
 try{
  pending=JSON.parse(sessionStorage.getItem(key));
  sessionStorage.removeItem(key);
 }catch{}
 const code=params.get('code');
 if(!pending||!pending.state||!Number.isFinite(pending.until)||Date.now()>pending.until){
  info.textContent='Inicia uma nova ligação em Blendd | Faturação | Ligar Moloni e continua no mesmo separador.';
  return;
 }
 if(!code||params.getAll('code').length!==1||params.has('error')){
  info.textContent='A Moloni não devolveu uma autorização válida. Volta à faturação para tentar novamente.';
  return;
 }
 if(params.has('state')&&params.get('state')!==pending.state){
  info.textContent='A resposta não corresponde ao pedido iniciado neste separador. Volta à faturação para recomeçar.';
  return;
 }
 async function finish(){
  btn.disabled=true;
  btn.hidden=true;
  info.textContent='A validar a autorização com a Moloni…';
  try{
   const response=await fetch('/api/billing',{
    method:'POST',headers:{'Content-Type':'application/json','X-CC-User':pending.email},
    body:JSON.stringify({action:'connect',code}),signal:AbortSignal.timeout(25000),redirect:'error'
   });
   const result=await response.json();
   if(response.status===401){
    info.textContent='A sessão do Command Center terminou. Volta a entrar e inicia uma nova ligação.';
    return;
   }
   info.textContent=response.ok&&result.connected===true
    ?'Ligação à Moloni concluída. A emissão e os envios continuam desligados.'
    :result.error||'Não foi possível confirmar a ligação. Verifica o estado na faturação.';
  }catch{
   info.textContent='Não foi possível confirmar a resposta. Verifica o estado em Ligar Moloni antes de tentar novamente.';
  }
 }
 // Only submit automatically when the provider echoes our random state.
 if(params.get('state')===pending.state){finish();return}
 info.textContent='Confirma que acabaste de autorizar a conta da Blendd na Moloni neste separador. Se não foste tu, volta à faturação.';
 btn.hidden=false;
 btn.addEventListener('click',finish,{once:true});
})();
