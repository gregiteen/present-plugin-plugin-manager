// Run against the actual Present Home router and scoped host using a synthetic transport.
// PRESENT_HOME_ROOT must identify the owner checkout; no production transport is used.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const home = process.env.PRESENT_HOME_ROOT;
if (!home) throw Error('Set PRESENT_HOME_ROOT to the checked-out Present Home owner repo');
const manifest=JSON.parse(await fs.readFile(path.join(root,'plugin.json'),'utf8'));
const {selectRemotePanel}=await import(pathToFileURL(path.join(home,'node-overview.mjs')));
const {validateOperation}=await import(pathToFileURL(path.join(home,'scoped-bridge.mjs')));
const {parseHomeReadArgs}=await import('../cli.mjs');
const panel=selectRemotePanel(manifest.ui,manifest);
assert.equal(panel?.tag,'tr-plugin-manager-home');
const require=createRequire(path.join(process.env.PLAYWRIGHT_HOST || home,'package.json'));
const {chromium}=require('playwright');
const plugins=[
  {id:'plugin-manager',name:'Plugin Manager',version:'0.2.1',installed:true,bundled:true,description:'Manage plugins',license:'MIT',subcommands:['search']},
  {id:'creative-search',name:'Creative Search',version:'2.4.0',installed:true,bundled:true,description:'Find media and footage'},
  {id:'auth',name:'Auth',version:'1.3.26',installed:true,bundled:true,description:'Credential operations'}
];
const calls=[];
let scopeVersion=0;
let delayed=false;
let releaseDelayed;
const pageSource=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0;background:#dce4eb;color:#334256;font-family:system-ui}body.dark{background:#36383d;color:#e8e8ea;
--ph-obj-bg:rgba(55,61,69,.85);--ph-obj-ink:#e4e7ed;--ph-obj-border:#65666b;--ph-muted:#bdc4d0;--ph-raised:#4b505a}
--glass-radius-card:18px;--glass-radius-button:12px;</style><body><script type="module">
import {createScopedHost} from '/scoped-host.js';
await import('/home.js');
const dark = new URLSearchParams(location.search).has('dark');
document.body.classList.toggle('dark',dark);
const host=createScopedHost({pluginId:'plugin-manager',selection:{node:'fixture',workspace:'global'},
surface:{getTheme:()=>({darkMode:dark})},
request:async (url,init)=>{const response=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(init.body)});
const data=await response.json();if(!response.ok)throw Object.assign(new Error(data.message),data);return data;}});
const node=document.createElement('tr-plugin-manager-home');node.host=host;document.body.append(node);window.fixtureHost=host;await host.resolve();
</script>`;
const server=http.createServer(async (req,res)=>{
  const send=(value,status=200)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(value));};
  try {
    if(req.url.startsWith('/?')||req.url==='/'){res.writeHead(200,{'content-type':'text/html'});res.end(pageSource);return;}
    if(req.url==='/home.js'||req.url==='/scoped-host.js'){const file=req.url==='/home.js'?path.join(root,panel.module):path.join(home,'ui','scoped-host.js');
      res.writeHead(200,{'content-type':'text/javascript'});res.end(await fs.readFile(file));return;}
    if(req.method!=='POST'){send({},404);return;}
    let raw='';for await(const part of req)raw+=part;const body=JSON.parse(raw);
    if(req.url==='/api/present-home/scope'){
      if(body.scope.node==='offline'){send({code:'node-offline',message:'Offline'},503);return;}
      scopeVersion++;send({scopeKey:'scope-'+scopeVersion,scope:{node:{id:'fixture'},account:'operator',workspace:{id:'global'}}});return;
    }
    if(req.url!=='/api/present-home/plugin-read'){send({},404);return;}
    assert.equal(body.plugin,'plugin-manager');assert.equal(body.scope.workspace,'global');assert.equal(body.scope.node,'fixture');
    validateOperation({id:'plugin-manager',valid:true,manifest},body.operation,body.args);
    assert.ok(manifest.native_home_reads.includes(body.operation));
    const input=parseHomeReadArgs(body.operation,body.args);
    calls.push(body);const scopeKey='scope-'+scopeVersion;
    const result=body.operation==='home-inventory'?{ok:true,plugins:!input.catalog?plugins:[...plugins,{id:'calendar',name:'Calendar',version:'1.0',installed:false,bundled:true}]}
      :body.operation==='home-health'?{ok:true,total:3,compliant:2,staleCount:1,missing:[{id:'auth'}],stale:[{id:'plugin-manager'}]}
      :body.operation==='home-compose'?{ok:true,status:'preview',suggestions:[{label:'Research media',stages:[{purpose:'Search',plugin:'creative-search',status:'available'}]}]}:null;
    assert.ok(result);
    if(delayed && body.operation==='home-inventory'){delayed=false;await new Promise(resolve=>{releaseDelayed=resolve;});}
    send({scopeKey,result});
  } catch(err){send({message:'Fixture refused request: '+err.message},err.status||400);}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
try{
  for(const [width,height] of [[390,844],[768,1024],[1440,900]])for(const dark of [false,true]){
    const context=await browser.newContext({viewport:{width,height},isMobile:width===390,hasTouch:width===390});
    const page=await context.newPage();
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:'+server.address().port+'/?'+(dark?'dark':'light'));
    const ui=page.locator('tr-plugin-manager-home');
    const manager=ui.getByRole('button',{name:'Inspect Plugin Manager'});
    await manager.waitFor();
    const filter=ui.getByRole('searchbox',{name:'Find a plugin'});
    await filter.pressSequentially('creative');
    assert.equal(await ui.getByRole('button',{name:'Inspect Creative Search'}).count(),1);
    assert.equal(await manager.count(),0);
    await filter.fill('');
    await manager.click();
    await ui.getByRole('paragraph').filter({hasText:'Manage plugins'}).waitFor();
    await ui.getByRole('button',{name:'Preview workflow'}).click();
    await ui.getByRole('button',{name:'Preview capabilities'}).click();
    await ui.getByText('Research media',{exact:true}).waitFor();
    await ui.getByRole('tab',{name:'Discover'}).click();
    await ui.getByRole('button',{name:'Inspect Calendar'}).waitFor();
    await ui.getByRole('tab',{name:'Health'}).click();
    await ui.getByText('2 / 3',{exact:true}).waitFor();
    await ui.getByText('Missing skills',{exact:true}).click();
    await ui.getByText('auth',{exact:true}).waitFor();
    assert.equal(await ui.getByRole('button',{name:'Install',exact:true}).count(),0);
    assert.equal(await ui.getByRole('button',{name:'Create Plugin',exact:true}).count(),0);
    const metrics=await ui.evaluate(e=>({width:e.shadowRoot.querySelector('.native').scrollWidth,client:e.clientWidth,
      buttons:[...e.shadowRoot.querySelectorAll('.native button')].map(b=>Math.round(b.getBoundingClientRect().height)),
      bg:getComputedStyle(e.shadowRoot.querySelector('.panel')).backgroundColor,
      radius:getComputedStyle(e.shadowRoot.querySelector('.panel')).borderRadius}));
    assert.ok(metrics.width<=metrics.client+1,JSON.stringify(metrics));assert.ok(metrics.buttons.every(h=>h>=44),JSON.stringify(metrics));
    assert.ok(!metrics.radius.includes('999'));assert.notEqual(metrics.bg,'rgb(0, 0, 0)');
    await ui.getByRole('tab',{name:'Installed'}).click();
    delayed=true;await ui.getByRole('button',{name:'Refresh',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('tr-plugin-manager-home').shadowRoot.textContent.includes('Loading…'));
    while(!releaseDelayed) await new Promise(r=>setTimeout(r,5));
    await page.evaluate(()=>window.fixtureHost.select({node:'offline'}));
    releaseDelayed();releaseDelayed=null;
    await ui.getByText('Selected workspace unavailable.',{exact:true}).waitFor();
    assert.equal(await manager.count(),0);assert.deepEqual(errors,[]);
    await context.close();console.log(width+'x'+height+' '+(dark?'dark':'light')+' PASS');
  }
  assert.ok(calls.some(c=>c.operation==='home-compose'));
  assert.ok(calls.every(c=>['home-inventory','home-health','home-compose'].includes(c.operation)));
  assert.ok(calls.filter(c=>c.operation==='home-inventory').every(c=>c.args.length===0 || JSON.stringify(c.args)===JSON.stringify(['--catalog'])));
  assert.ok(calls.filter(c=>c.operation==='home-compose').every(c=>JSON.stringify(c.args)===JSON.stringify(['--owner','plugin-manager'])));
  console.log('Native panel selected; actual scoped host enforced real operation validation; six browser cases and stale-scope rejection passed.');
} finally {await browser.close();await new Promise(r=>server.close(r));}
