import test from "node:test";
import assert from "node:assert/strict";
import { previewComposition } from "../composition-preview.mjs";
import fs from "node:fs";
const plugin=(id,version)=>({id,version,valid:true,declaration:{reuse:{commands:[]}}});
const op=(p,name,effect="read",callable=true)=>({id:"plugin:"+p.id+":cli:"+name,plugin:p.id,kind:"cli",name,effect,callable,activation:{state:"active",enabled:true},provenance:{version:p.version},fingerprint:"fixture"});
const creative=plugin("creative-search","2.4.0"), movie=plugin("movie-director","0.6.0"), publisher=plugin("publisher","0.1.0");
const inventory={plugins:[creative,movie,publisher],capabilities:[op(creative,"search"),op(creative,"deep"),op(movie,"episode-plan"),op(movie,"verify", "read",false),op(publisher,"handoff-prepare","write")],composedCommands:[{name:"daily-brief",scope:"global",risk:"read"}],commands:[],fingerprint:"fixture"};
const bundled=[{id:"creative-search",version:"2.2.1",cli:{subcommands:[{name:"search",effect:"read"}]}}];
const preview=(opts={})=>previewComposition({inventory,bundled,...opts});
test("bundled membership is independent of installed version and actual shipped operation",()=>{
  const r=preview({owner:"movie-director"});
  assert.equal(r.executionAllowed,false);
  const profile=r.suggestions[0].sourceProfiles.find(s=>s.minimum==="2.4.0");
  assert.equal(profile.versionQualified,true);
  assert.equal(profile.bundledVersionQualified,false);
  const plan=r.suggestions[0].stages.find(s=>s.operation==="episode-plan");
  assert.equal(plan.externalPin,"0.6.0"); assert.equal(plan.status,"declared");
  assert.equal(r.suggestions[0].stages.find(s=>s.operation==="verify").status,"not-callable");
});
test("checks exact and minimum pins, separates optional missing from required missing",()=>{
  const spec={requirements:[{plugin:"creative-search",version:">=2.4.0",operations:["search"]},{plugin:"missing",version:"1.0.0",optional:true},{plugin:"movie-director",version:"0.6.0"}]};
  const r=preview({spec}); assert.equal(r.status,"requirements-declared");
  assert.equal(r.dependencies[0].bundleSatisfies,false); assert.equal(r.dependencies[1].status,"missing-or-ambiguous"); assert.equal(r.dependencies[1].optional,true);
  assert.equal(preview({spec:{requirements:[{plugin:"missing",version:"1.0.0"}]}}).status,"requirements-blocked");
  assert.equal(preview({spec:{requirements:[{plugin:"movie-director",version:">=1.0.0"}]}}).dependencies[0].status,"version-incompatible");
  assert.equal(preview({spec:{requirements:[{plugin:"movie-director"}]}}).dependencies[0].status,"external-pin-required");
});
test("validates workflow refs with declared effects and composed command scope",()=>{
  const spec={workflowHome:{id:"daily-science",workflows:["creative-search:search","publisher:handoff-prepare","daily-brief","nonexistent-workflow"]},requirements:[{plugin:"publisher",version:"0.1.0",optional:true}]};
  const r=preview({spec}); assert.equal(r.status,"requirements-blocked"); assert.equal(r.dependencies.find(d=>d.plugin==="publisher").optional,false);
  assert.equal(r.workflows[1].status,"effect-mismatch"); assert.equal(r.workflows[1].effect,"write"); assert.equal(r.workflows[1].authorizationRequired,true);
  assert.equal(r.workflows[2].status,"declared"); assert.equal(r.workflows[2].scope,"global");
  assert.equal(r.workflows[3].status,"missing-or-ambiguous");
  assert.equal(r.previewOnly,true); assert.equal(r.executionAllowed,false);
});
test("uncallable, missing, ambiguous operations remain blocked",()=>{
  const spec={requirements:[{plugin:"movie-director",version:"0.6.0",operations:["verify","bogus"]}]};
  assert.deepEqual(preview({spec}).dependencies[0].operations.map(o=>o.status),["not-callable","missing-or-ambiguous"]);
  const ambiguous={...inventory,capabilities:[...inventory.capabilities,op(creative,"search")]};
  const r=preview({spec:{requirements:[{plugin:"creative-search",operations:["search"]}]},inventory:ambiguous});
  assert.equal(r.status,"requirements-blocked");
});
test("ambiguous discovery candidates are excluded, semantic suggestions are verified references only",()=>{
  const r=preview({semantic:{status:"clarification-required",matches:[{id:"unknown"},{id:"plugin:creative-search:cli:search",score:0.3,provenance:{source:"private path"}}]}});
  assert.equal(r.semantic.matches.length,1); assert.equal(r.semantic.matches[0].command,"creative-search:search");
  assert.equal(JSON.stringify(r).includes("private path"),false);
});
test("invalid declarations fail without writing state or fabricating inventory",()=>{
  assert.throws(()=>preview({spec:{requirements:[{plugin:"creative-search",version:"*"}]}}),/exact stable/);
  assert.throws(()=>preview({spec:{requirements:[{plugin:"creative-search",operations:["a;rm"]}]}}),/operation names/);
  assert.throws(()=>preview({spec:{workflowHome:{id:"x-",workflows:[{command:"daily-brief",args:["; dangerous"]}]}}}),/Unsafe argument/);
  assert.throws(()=>previewComposition({}),/inventory unavailable/);
  const manifest=JSON.parse(fs.readFileSync(new URL("../plugin.json",import.meta.url),"utf8"));
  assert.equal(manifest.cli.subcommands.find(s=>s.name==="composition-preview").effect,"read");
});

test("bundled latest version cannot stand in for an absent specific operation",()=>{
  const result=preview({bundled:[{id:"creative-search",version:"2.4.0",cli:{subcommands:[{name:"old",effect:"read"}]}}],spec:{requirements:[{plugin:"creative-search",version:">=2.4.0",operations:["search"]}]}});
  assert.equal(result.dependencies[0].status,"declared");
  assert.equal(result.dependencies[0].bundledMembership,true);
  assert.equal(result.dependencies[0].bundleSatisfies,false);
  assert.equal(result.dependencies[0].operations[0].bundledOperation,false);
});
test("unknown versions, disabled activation, and optional incompatibility are explicit",()=>{
  const badInventory={...inventory,plugins:[{...creative,version:"2.4.0-beta"},{...movie,version:undefined},publisher],capabilities:[{...op(creative,"search"),activation:{state:"disabled",enabled:false}}]};
  const r=preview({inventory:badInventory,spec:{requirements:[{plugin:"creative-search",version:"2.4.0",operations:["search"]},{plugin:"movie-director",version:"0.6.0",optional:true}]}});
  assert.equal(r.status,"requirements-blocked");
  assert.equal(r.dependencies[0].status,"version-unverified");
  assert.equal(r.dependencies[0].operations[0].status,"not-callable");
  assert.equal(r.dependencies[0].operations[0].callable,false);
  assert.equal(r.dependencies[1].status,"version-unverified");
  const optional=preview({spec:{requirements:[{plugin:"movie-director",version:"1.0.0",optional:true}]}});
  assert.equal(optional.status,"requirements-declared");
  assert.equal(optional.dependencies[0].status,"version-incompatible");
});
test("semantic confidence cannot authorize execution or a write; composed transitive dependencies are unverified",()=>{
  const composed=preview({spec:{workflowHome:{id:"daily-workflow",workflows:["daily-brief"]}},inventory:{...inventory,plugins:[...inventory.plugins,plugin("composable-cli","0.4.10")]},bundled:[...bundled,{id:"composable-cli",version:"0.4.10"}]});
  assert.equal(composed.status,"requirements-declared-transitives-unverified");
  assert.equal(composed.workflows[0].dependencyAudit,"transitive-declarations-unavailable");
  const r=preview({semantic:{status:"matched",executionAllowed:true,matches:[{id:"plugin:publisher:cli:handoff-prepare",score:1,executionAllowed:true}]}});
  assert.equal(r.executionAllowed,false);
  assert.equal(r.previewOnly,true);
  assert.equal(r.semantic.matches[0].effect,"write");
  assert.equal(r.semantic.matches[0].authorizationRequired,true);
  assert.equal(r.status,"suggestions-only");
});
