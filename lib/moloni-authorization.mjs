import {HttpError} from './validation.mjs';

export async function exchangeCode(params,send=fetch){
 let response;
 try{
  response=await send('https://api.moloni.pt/v1/grant/?'+new URLSearchParams(params),{
   redirect:'error',signal:AbortSignal.timeout(8000),cache:'no-store'
  });
 }catch{
  throw new HttpError(502,'Não houve resposta da Moloni. Volta a iniciar a autorização.');
 }
 const data=await response.json().catch(()=>null);
 // Only expose known errors. Never forward provider payloads, codes or request URLs.
 if(response.status===429)throw new HttpError(429,'Demasiados pedidos à Moloni. Aguarda alguns minutos e volta a autorizar.');
 if(response.status>=500)throw new HttpError(502,'A Moloni está temporariamente indisponível. Tenta novamente mais tarde.');
 if(!response.ok||data?.error){
  const reason=String(data?.error||'').toLowerCase();
  if(reason==='invalid_client'||response.status===401)throw new HttpError(400,'A Moloni recusou as credenciais da aplicação. Verifica o Client ID e o Client Secret na Vercel.');
  if(/redirect[_ ]?uri/i.test(String(data?.error_description||'')))throw new HttpError(400,'O endereço de retorno não coincide com o configurado na Moloni. Confirma o endereço terminado em /moloni.html.');
  if(reason==='invalid_grant'){
   const description=String(data?.error_description||'');
   const detail=/expired|expirad/i.test(description)?'O código expirou.':/already (been )?used|utilizado anteriormente/i.test(description)?'O código já foi utilizado.':'A Moloni recusou a troca do código.';
   throw new HttpError(400,detail+' Volta à faturação e inicia uma ligação para obter um código novo. Se persistir, confirma a aplicação e o endereço de retorno na Moloni (invalid_grant).');
  }
  throw new HttpError(400,'A Moloni recusou a autorização (HTTP '+response.status+'). Volta à faturação e inicia uma nova ligação. Se persistir, confirma a configuração da aplicação.');
 }
 if(!data?.access_token||typeof data.refresh_token!=='string'||!data.refresh_token)throw new HttpError(502,'Resposta incompleta da Moloni. Não foi possível confirmar a autorização.');
 return data.refresh_token;
}
