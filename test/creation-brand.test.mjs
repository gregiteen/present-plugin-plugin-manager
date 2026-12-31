import test from 'node:test';
import assert from 'node:assert/strict';
import {generateCreationBrand,contrast} from '../creation-brand.mjs';
test('original deterministic repo-native marks and AA pairs',()=>{
 const marks=new Set();
 for(let i=0;i<100;i++){
  const input={id:'example-'+i,name:'Example '+i};const result=generateCreationBrand(input);
  assert.deepEqual(result,generateCreationBrand(input));
  const b=result.branding,t=b.tokens;
  assert.ok(contrast(b.color,t.onPrimary)>=4.5);assert.ok(contrast(b.accent,t.onAccent)>=4.5);
  for(const theme of [t.light,t.dark]) for(const key of ['text','primaryInk','accentInk'])assert.ok(contrast(theme.surface,theme[key])>=4.5);
  const svg=result.files[b.logo];assert.match(svg,/<path /);assert.doesNotMatch(svg,/<script|href=|<foreignObject/);
  const visual=svg.replace(/<title>.*?<\/title>/,'');assert.ok(!marks.has(visual));marks.add(visual); assert.deepEqual(result.native_home_reads,['status']);
  assert.ok(result.files[result.ui.elements[0].module]);
 }
});
test('brick-only stays host-free and identity is constrained',()=>{
 const b=generateCreationBrand({id:'brick-only',name:'Brick',brickOnly:true});assert.equal(b.ui,undefined);assert.equal(b.files['ui/home.js'],undefined);
 assert.throws(()=>generateCreationBrand({id:'../../bad',name:'bad'}),/identity/);
 const x=generateCreationBrand({id:'safe',name:'<script>bad</script>'});assert.doesNotMatch(x.files['ui/logo.svg'],/<script>/);
});
