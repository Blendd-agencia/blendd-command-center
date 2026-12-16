import {test} from 'node:test';
import assert from 'node:assert/strict';
import {exchangeCode} from '../lib/moloni-authorization.mjs';
for(const [status,reason,description,expected] of [
 [400,'invalid_grant','expired',/código novo/],
 [400,'invalid_client','bad',/Client ID/],
 [400,'invalid_grant','redirect_uri',/retorno/],
 [429,'','','Demasiados'],[502,'','','indisponível'],[200,'','','incompleta']
]){
 test('Autorização '+status+' '+description,async()=>{
  await assert.rejects(exchangeCode({},async()=>Response.json({error:reason,error_description:description+' confidential'},{status})),e=>{
   assert.doesNotMatch(e.message,/confidential/);
   assert.match(e.message,new RegExp(expected));return true;
  });
 });
}
test('Troca e codificação do código temporário',async()=>{
 const token=await exchangeCode({code:'a+b/='},async url=>{
  assert.equal(new URL(url).searchParams.get('code'),'a+b/=');
  return Response.json({access_token:'test',refresh_token:'stored'});
 });
 assert.equal(token,'stored');
});
