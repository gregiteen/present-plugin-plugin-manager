import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHomeReadArgs} from '../cli.mjs';
const manifest=JSON.parse(fs.readFileSync(new URL('../plugin.json',import.meta.url),'utf8'));
test('native Home declares only its narrowly bounded read operations',()=>{
  const panel=manifest.ui.elements.find(p=>p.id===manifest.ui.home);
  assert.equal(panel.props.host.type,'object');
  assert.equal(panel.props.host.required,true);
  assert.deepEqual(manifest.native_home_reads,['home-inventory','home-health','home-compose']);
  for(const name of manifest.native_home_reads){
    const operation=manifest.cli.subcommands.find(c=>c.name===name);
    assert.equal(operation.effect,'read');
    assert.equal(operation.output,'json');
  }
});
test('native arguments are fixed and reject general CLI modes, paths and duplicate flags',()=>{
  assert.deepEqual(parseHomeReadArgs('home-inventory',['--json']),{catalog:false});
  assert.deepEqual(parseHomeReadArgs('home-inventory',['--catalog','--json']),{catalog:true});
  assert.deepEqual(parseHomeReadArgs('home-health',[]),{});
  assert.deepEqual(parseHomeReadArgs('home-compose',['--owner','plugin-manager','--json']),{owner:'plugin-manager'});
  for(const [op,args] of [
    ['home-inventory',['--channel','community']],['home-inventory',['--catalog','--catalog']],
    ['home-inventory',['--json','--json']],['home-health',['--strict']],['home-health',['/tmp/file']],
    ['home-compose',['--owner','/tmp/file']],['home-compose',['--owner','-evil']],
    ['home-compose',['--owner','auth','--spec','/tmp/file']],['home-compose',['--owner','auth','--goal','x']],
    ['home-compose',['--owner','auth','--owner','mesh']],['home-compose',['--owner','auth;ls']],
    ['composition-preview',['--owner','auth']],['search',['--offline']],['install',['auth']]
  ]) assert.throws(()=>parseHomeReadArgs(op,args));
});
