import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const script=readFileSync('public/moloni.js','utf8');
async function callback(search,valid=true){
 const info={},btn={hidden:true,addEventListener(_,fn,opts){assert.ok(opts.once);this.click=fn}};
 const calls=[],removed=[];
 const env={document:{querySelector:s=>s==='#info'?info:btn},location:{search,pathname:'/moloni.html'},history:{replaceState(...args){assert.equal(args[2],'/moloni.html')}},
  sessionStorage:{getItem:()=>JSON.stringify({state:'abc',until:valid?Date.now()+5000:1,email:'test@example.com'}),removeItem:key=>removed.push(key)},
  URLSearchParams,AbortSignal,fetch:async(url,opts)=>{calls.push([url,JSON.parse(opts.body)]);return Response.json({connected:true})}};
 vm.runInNewContext(script,env);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(removed.length,1);
 return {info,btn,calls};
}
test('Resposta correspondente usa o código uma única vez',async()=>{
 const {calls,info}=await callback('?code=a%2Bb&state=abc');
 assert.deepEqual(calls,[['/api/billing',{action:'connect',code:'a+b'}]]);
 assert.match(info.textContent,/concluída/);
});
test('Sem state exige confirmação explícita',async()=>{
 const {btn,calls}=await callback('?code=fake');
 assert.equal(calls.length,0);await btn.click();assert.equal(calls.length,1);
});
test('Resposta trocada, incompleta ou fora do prazo é rejeitada',async()=>{
 for(const args of [['?code=a&state=x'],['?error=denied'],['?code=b',false],['?code=a&code=b']]){
  const {btn,calls}=await callback(...args);assert.ok(btn.hidden);assert.equal(calls.length,0);
 }
});
