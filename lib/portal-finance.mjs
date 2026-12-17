import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
import {HttpError} from './validation.mjs';
import {invoiceMessage,overdueMessage} from './billing.mjs';
import {randomUUID} from 'node:crypto';
export function today(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon'}).format(new Date())}
export function profileOf(raw){
 const out={};
 for(const k of ['contact','company','nif','address','postal','city','country']){
  const v=raw?.[k];
  if(typeof v!=='string'||!v.trim()||v.length>150||/[\x00-\x1f<>]/.test(v))throw new HttpError(400,'Preenche todos os campos com dados fictícios válidos.');
  out[k]=v.trim();
 }
 out.language=raw.language==='en'?'en':'pt';return out;
}
export function testInvoice(account,input){
 const snapshot=profileOf(account.profile),{net,tax,due,service}=input,issued=today();
 if(!account.test_only||!account.user_id||account.revoked||!Number.isInteger(net)||net<=0||net>100000000||![0,6,13,23].includes(tax)||typeof service!=='string'||!service.trim()||service.length>120||/[\x00-\x1f<>]/.test(service)||typeof due!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(due)||!Number.isFinite(Date.parse(due))||new Date(due).toISOString().slice(0,10)!==due||due<issued)throw new HttpError(400,'Revê o cliente, descrição, valor, IVA e vencimento.');
 return {account_id:account.id,snapshot,number:'TESTE/'+randomUUID().slice(0,8).toUpperCase(),issued,due,net,tax,total:net+Math.round(net*tax/100),service:service.trim()};
}
export const publicDoc=({id,number,issued,due,service,net,tax,total,paid,sent_at})=>({id,number,issued,due,service,net,tax,total,paid,sent_at});
const euro=n=>new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'}).format(n/100);
export function mailFor(d,origin){
 const p=d.snapshot,en=p.language==='en';
 const msg=invoiceMessage({number:d.number,period:d.issued.slice(0,7),date:d.issued,expiration:d.due,service:d.service,total:d.total,issues:[]},p.contact,p.language,true);
 const notice=en?'Test only. No payment is due.':'Simulação sem validade fiscal. Não efetuar qualquer pagamento.';
 const fix=t=>t.replace(/Ao fazer a transferência,[^.]+\.|Please include the invoice number as your payment reference\./,notice).replaceAll('Total a pagar','Total simulado').replaceAll('Amount due','Test amount').replaceAll('Por pagar','Simulado');
 return {subject:(en?'TEST':'TESTE')+' | '+msg.subject,html:fix(msg.html).replace('href="#financial"','href="'+origin+'/cliente.html#doc='+d.id+'"'),text:fix(msg.body)+'\n\n'+origin+'/cliente.html#doc='+d.id};
}
export function reminderFor(docs,account,origin){
 const p=account.profile;
 const msg=overdueMessage(docs.map(d=>({...d,state:'open',date:d.issued,balance:d.total-d.paid})),today(),p.contact,p.language,true);
 if(!msg)throw new HttpError(400,'Não existem valores vencidos.');
 const fix=t=>t.replace(/Pedimos que regularize[^.]+\.|Please arrange payment[^.]+\./,p.language==='en'?'Simulation only. Do not pay.':'Simulação. Não efetuar pagamentos.');
 return {subject:'TESTE | '+msg.subject,html:fix(msg.html).replace('href="#financial"','href="'+origin+'/cliente.html#vencidas"'),text:fix(msg.body)+'\n\n'+origin+'/cliente.html#vencidas'};
}
export async function testPdf(d){
 const pdf=await PDFDocument.create();pdf.setCreationDate(new Date(d.issued));pdf.setModificationDate(new Date(d.issued));
 const page=pdf.addPage([595,842]),normal=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 const pink=rgb(.91,.03,.44),dark=rgb(.07,.06,.10),white=rgb(1,1,1);
 function line(v,x,y,size=12,strong=false,color=dark,width=500){
  const font=strong?bold:normal;
  const text=String(v).replace(/\s/g,' ').replace(/[^\x20-\xff€]/g,'?');
  page.drawText(text,{x,y,size:Math.min(size,size*width/Math.max(1,font.widthOfTextAtSize(text,size))),font,color});
 }
 page.drawRectangle({x:0,y:740,width:595,height:102,color:dark});line('Blendd',40,779,30,true,white);line('FATURA DE TESTE',380,785,14,true,white);
 page.drawRectangle({x:0,y:737,width:595,height:4,color:pink});
 line('SIMULAÇÃO | SEM VALIDADE FISCAL',40,693,17,true,pink);
 line('Não efetuar qualquer pagamento.',40,670);
 line(d.number,40,612,21,true);
 const date=s=>s.split('-').reverse().join('/');
 line('Emissão   '+date(d.issued)+'      |      Vencimento   '+date(d.due),40,583);
 const p=d.snapshot;line(p.company,40,528,15,true);line(p.address,40,507);line(p.postal+' '+p.city+'    |    '+p.country,40,486);line('NIF fictício   '+p.nif,40,465);
 line('Serviço',40,398,11,true,pink);line(d.service,40,372,14,true);
 for(const [i,[k,v]] of [['Base',d.net],['IVA '+d.tax+'%',d.total-d.net],['Total simulado',d.total]].entries()){
  line(k,40,315-36*i,14,i===2);line(euro(v),410,315-36*i,14,true);
 }
 line('Shortcode, Lda   |   Blendd   |   Documento interno de teste',40,74,10);return Buffer.from(await pdf.save());
}

export async function draftMessage(d,origin,email){
 if(!/^[a-z0-9._%+\-]+@[a-z0-9.\-]+$/i.test(email))throw new HttpError(400,'Email inválido.');
 const mail=mailFor(d,origin),boundary='cc_'+d.id;
 const base=v=>Buffer.from(v).toString('base64');
 const body=v=>base(v).match(/.{1,76}/g).join('\r\n');
 const subject=mail.subject.match(/.{1,12}/gu).map(s=>'=?UTF-8?B?'+base(s)+'?=').join('\r\n ');
 return ['X-Unsent: 1','To: '+email,'Subject: '+subject,'MIME-Version: 1.0','Content-Type: multipart/mixed; boundary="'+boundary+'"','','--'+boundary,'Content-Type: text/html; charset=UTF-8','Content-Transfer-Encoding: base64','',body(mail.html),'--'+boundary,'Content-Type: application/pdf','Content-Disposition: attachment; filename="'+d.number.replace(/[^A-Z0-9]/g,'-')+'.pdf"','Content-Transfer-Encoding: base64','',body(await testPdf(d)),'--'+boundary+'--',''].join('\r\n');
}
