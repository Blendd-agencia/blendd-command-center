(()=>{
 const code=new URLSearchParams(location.search).get('code');
 history.replaceState(null,'',location.pathname);
 if(!code)return;
 const info=document.querySelector('#info'),btn=document.querySelector('button'),input=document.querySelector('input');
 info.textContent='Copia o código temporário e cola-o na janela do Command Center onde iniciaste a ligação. Não o partilhes por email ou chat.';
 btn.hidden=false;
 btn.onclick=async()=>{
  try{await navigator.clipboard.writeText(code);btn.textContent='Código copiado'}
  catch{input.value=code;input.hidden=false;input.select()}
 };
})();
