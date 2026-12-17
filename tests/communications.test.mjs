import {test} from 'node:test';
import assert from 'node:assert/strict';
import {invoiceMessage} from '../lib/billing.mjs';
const plan={period:'2026-12',expiration:'2027-01-30',total:12362,po:'ABC-123',service:'Gestão — redes sociais',issues:[]};
test('Português por omissão, parágrafos e referência intacta',()=>{
 const {subject,body}=invoiceMessage(plan,'Ana');
 assert.equal(subject,'Blendd | Fatura [número] | dezembro de 2026 | NE ABC-123');
 assert.ok(body.startsWith('Olá Ana,\n\nSegue em anexo'));
 assert.doesNotMatch(body,/[—–]/);
 assert.match(body,/30\/01\/2027/);
});
test('Inglês sem descrição em português',()=>{
 const {subject,body}=invoiceMessage(plan,'Ana','en');
 assert.equal(subject,'Blendd | Invoice [number] | December 2026 | PO ABC-123');
 assert.ok(body.startsWith('Hello Ana,\n\nPlease find attached'));
 assert.match(body,/€123.62\nDue date: 30 January 2027/);
 assert.doesNotMatch(body,/Gestão|[—–]/);
});
test('Contacto e referência opcionais',()=>{
 const msg=invoiceMessage({...plan,po:'',issues:['IVA'],expiration:''},'','en');
 assert.ok(msg.body.startsWith('Hello,\n\n'));
 assert.match(msg.body,/\[amount\]/);
 assert.doesNotMatch(msg.subject,/PO/);
});

test('Assinatura da Blendd em ambos os idiomas e conteúdo protegido',()=>{
 for(const lang of ['pt','en']){
  const msg=invoiceMessage({...plan,po:'ABC:<svg onload=bad>',service:'<script>bad</script>'},'<img src=x>',lang);
  assert.match(msg.html,/blendd-logo.png/);
  assert.ok(msg.html.replace(/<[^>]*>/g,'').includes(lang==='pt'?'Equipa Blendd':'The Blendd team'));
  assert.ok(msg.html.includes('Shortcode, Lda'));
  assert.doesNotMatch(msg.html,/<svg|<script|<img src=x>|[—–]/);
  assert.match(msg.html,/&lt;img src=x&gt;/);
  assert.ok(msg.body.endsWith('Shortcode, Lda | blendd.pt'));
 }
});

import {overdueMessage} from '../lib/billing.mjs';
test('Saldo vencido exclui pagas, anuladas e dentro do prazo e usa apenas o remanescente',()=>{
 const d={number:'FT 01',balance:29200,state:'open',date:'2026-11-10',due:'2026-12-10'};
 const others=[{...d,state:'paid'},{...d,state:'void'},{...d,balance:0},{...d,due:'2026-12-17'},{...d,due:'2026-12-31'}];
 assert.equal(overdueMessage(others,'2026-12-17'),null);
 const msg=overdueMessage([...others,d,{...d,number:'FT 02',balance:61500}],'2026-12-17','Ana');
 assert.match(msg.body,/Total vencido: 907,00/);
 assert.doesNotMatch(msg.html,/#financial/);
 assert.throws(()=>overdueMessage([d,d],'2026-12-17'));
 assert.match(overdueMessage([d],'2026-12-17','Ana','en').body,/Total overdue: €292.00/);
});
