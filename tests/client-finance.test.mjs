import test from 'node:test';
import assert from 'node:assert/strict';
import {profileOf,testInvoice,testPdf,mailFor,publicDoc,today} from '../lib/portal-finance.mjs';
import {writeFileSync} from 'node:fs';
const profile={contact:'Ana',company:'Casa Teste',nif:'TESTE',address:'Rua de Teste',postal:'0000',city:'Lisboa',country:'Portugal'};
const account={id:'a',profile,user_id:'id',test_only:true};
const input={net:10000,tax:23,service:'serviços de gestão de campanhas',due:today()};
test('Documentos isolados de produção e ficha obrigatória',()=>{
 for(const patch of [{revoked:true},{test_only:false},{user_id:null},{profile:{}}])assert.throws(()=>testInvoice({...account,...patch},input));
 for(const patch of [{net:-1},{net:0},{net:10.1},{tax:27},{service:'<img>'},{due:'2026-02-31'}])assert.throws(()=>testInvoice(account,{...input,...patch}));
});
test('PDF, link e email sem cobrança',async()=>{
 const d={...testInvoice(account,input),id:'demo'};assert.equal(d.total,12300);
 assert.equal(publicDoc(d).snapshot,undefined);
 const m=mailFor(d,'https://example.org');assert.match(m.html,/cliente.html#doc=demo/);assert.match(m.html,/Não efetuar/);assert.doesNotMatch(m.html,/Ao fazer a transferência/);
 const pdf=await testPdf(d);assert.equal(pdf.subarray(0,4).toString(),'%PDF');
 if(process.env.CC_QA)writeFileSync('/tmp/portal-test.pdf',pdf);
});
