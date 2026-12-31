import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
import {generateCreationBrand} from '../creation-brand.mjs';
const require=createRequire(path.join(process.env.TR_PACKAGE_ROOT,'package.json'));
const {chromium}=require('playwright');
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:320,height:640},isMobile:true,hasTouch:true});
 await page.setContent('<meta name=viewport content="width=device-width, initial-scale=1">');
 await page.addScriptTag({content:generateCreationBrand({id:'fixture',name:'Fixture'}).files['ui/home.js'],type:'module'});
 await page.evaluate(()=>{
  const el=document.createElement('tr-fixture-home');document.body.append(el);
  window.calls=[];window.scopeListener=null;window.deferred=null;
  el.host={scope:{status:'ready'},onScopeChange(fn){window.scopeListener=fn;return()=>window.scopeListener=null;},run(op,args){window.calls.push([op,args]);return new Promise(resolve=>window.deferred=resolve);}};
 });
 const button=page.getByRole('button',{name:'Check status'});
 await button.tap();assert.deepEqual(await page.evaluate(()=>window.calls),[['status',['--json']]]);
 await page.evaluate(()=>window.deferred({plugin:'fixture',implemented:['one']}));
 await page.getByText('Scaffold · 1 implemented commands').waitFor();
 await button.tap();await page.evaluate(()=>{window.scopeListener();window.deferred({plugin:'fixture',implemented:['one','two']});});
 await page.getByText('Scaffold · status not checked').waitFor();
 await page.evaluate(()=>{document.querySelector('tr-fixture-home').host={scope:{status:'unresolved'},run(){throw Error('must not run')}};});
 await button.tap();await page.getByText('Scope unavailable').waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
 console.log('Generated Home 320px touch, scoped read, stale-response denial, unavailable scope passed');
}finally{await browser.close()}
