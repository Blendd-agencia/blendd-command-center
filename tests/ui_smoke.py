"""Run after npm run build with Python Playwright and Chromium.
All requests are intercepted. No user session, credentials or live data required.
"""
from playwright.sync_api import sync_playwright
from pathlib import Path
import sys,os,datetime
from urllib.parse import urlparse
data={k:[] for k in 'companyProfiles transactions tasks staff billing finance financeLegacyBilling debts leads clients posts clientDocuments accessReferences clientRequests clientReports clientIdeas clientKpis'.split()}
data.update(marketing={'Blendd':{},'UP':{}},source={},financeVersion=1)
mo=datetime.date.today().strftime('%Y-%m')
for i,name in enumerate(['Estúdio Atlântico','Companhia Portuguesa de Comunicação e Desenvolvimento Digital','TESTELONGO'*6]):
 data['clients'].append(dict(id=str(i),name=name,company='Blendd',start='2026-01',billing={},status='Ativo',services={'socialMedia':True}))
 data['finance'].append(dict(id='s'+str(i),name=name,company='Blendd',kind='retainers',start='2026-01',months={},terms=[dict(amount=1350+i*50,mode='Fixo',**{'from':'2026-01'})],states=[],adjustments={},clientId=str(i),billing=dict(day='last',description='Serviços de marketing',due=30,include=False)))
def route(r):
 path=urlparse(r.request.url).path
 if urlparse(r.request.url).hostname!='qa.test' or '..' in path:return r.abort()
 if path.startswith('/api'):
  if path=='/api/workspace':return r.fulfill(json=dict(data=data,january={'history':{'123':['11/2026','2026-12-05']}},user=dict(email='teste@example.org',expires_in=3600),revisions={}))
  if path=='/api/billing' and r.request.method=='POST' and r.request.post_data_json.get('action')=='catalog.read':
   return r.fulfill(json={'synced':'2026-12-17','data':{'year':2026,'warnings':[],'invoices':[{'id':123,'entity':'Exemplo','number':'456','series':'M','total':123,'status':1,'date':'2026-12-01','lines':[{'name':'Exemplo'}]}]}})
  if path=='/api/billing':return r.fulfill(json=dict(account=dict(email='teste@example.org',profile=dict(company=data['clients'][1]['name'],contact='João')),docs=[dict(id='doc',number='TESTE/12345678',service='Gestão de campanhas',total=128000,paid=0,net=100000,tax=23,issued='2026-12-10',due='2027-01-10')]))
  if path!='/api/auth':return r.fulfill(json=[])
  return r.fulfill(status=401,json=dict(error='Sessão necessária'))
 f=Path('public'+path)
 if f.is_dir(): f=f/'index.html'
 if f.is_file():return r.fulfill(path=f)
 r.abort()
errors=[]
def snap(k):
 p.wait_for_timeout(100)
 assert not errors,errors
 assert p.evaluate("document.documentElement.scrollWidth <= innerWidth"),k
 print('ok',k)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
 p=b.new_page()
 p.set_default_timeout(5000)
 p.route('**/*',route)
 p.on('pageerror',lambda e: errors.append(str(e)))
 for w in map(int,sys.argv[1:] or [320,390,768,1024,1440]):
  p.set_viewport_size(dict(width=w,height=850))
  p.emulate_media(reduced_motion='reduce')
  p.goto('https://qa.test/workspace/#faturacao')
  p.wait_for_selector('[data-mol-op=read]')
  assert '01/01/2027' in p.inner_text('.bill-summary')
  p.click('[data-mol-op=read]')
  p.wait_for_selector('#moloniDocs')
  assert '11/2026' in p.inner_text('#moloniDocs') and '05/12/2026' in p.inner_text('#moloniDocs')
  snap(str(w)+'history')
  p.keyboard.press('Escape')
  if w<=900:
   p.click('#cc-menu');snap(str(w)+'drawer');p.keyboard.press('Escape')
   assert p.evaluate('document.activeElement.id')=='cc-menu'
  p.click('.bill-more summary');p.keyboard.press('Escape')
  p.locator('.bill-actions [data-fin-edit]').first.click();snap(str(w)+'form')
  p.fill('#finForm input[name=description]','Gestão de campanhas | ')
  p.click('#finForm [data-insert-period=anterior]')
  assert p.input_value('#finForm input[name=description]')=='Gestão de campanhas | [mês anterior]'
  preview=p.inner_text('#finForm .invoice-sample strong')
  assert preview.startswith('Gestão de campanhas | ') and '[' not in preview and ' de ' in preview.split('|')[1],preview
  p.fill('#finForm input[name=description]','Gestão [mês inexistente]')
  assert not p.locator('#finForm input[name=description]').evaluate('e=>e.checkValidity()')
  p.keyboard.press('Escape')
  def navigate(page):
   if w<=900:p.click('#cc-menu')
   p.click('#nav [data-go='+page+']')
   assert p.get_attribute('body','data-page')==page
  for view in ['overview','tasks','staff','debts','crm','settings','vault','billing']:
   navigate(view);snap(str(w)+view)
  navigate('companyProfile');snap(str(w)+'company')
  navigate('transactions');p.focus('[role=tab][data-fin-tab=summary]');p.keyboard.press('ArrowRight');p.wait_for_selector('#finSearch');snap(str(w)+'retainers')
  navigate('clients');p.fill('#clientSearch','zzzzzz');p.click('[data-clear-query]')
  p.locator('[data-client]').first.click();snap(str(w)+'client')
  for tab in ['billing','posts','materials','brief','resources','documents','overview']:
   sel='[data-client-tab='+tab+']'
   if p.locator(sel).count():
    if w<681: p.select_option('#cc-section',tab)
    else: p.click(sel)
    snap(str(w)+'tab'+tab)
  p.locator('[data-portal]').first.click();p.click('[data-portal-stage=active]');snap(str(w)+'demo')
  p.goto('https://qa.test/cliente.html')
  p.wait_for_selector('input[data-id]');snap(str(w)+'portal');p.check('input[data-id]')
  p.click('[data-action=review]');p.keyboard.press('Escape')
  p.select_option('#filter',label='Paga');p.click('[data-action=reset]')
  if w<=900:
   p.click('.page>.mobile button');p.keyboard.press('Escape')
   p.click('.page>.mobile button')
  p.click('[data-action=profile]');snap(str(w)+'profile')
  p.goto('https://qa.test/');p.wait_for_timeout(350);snap(str(w)+'login')
