import { execFileSync } from "node:child_process";
import { validateWorkflowHomeSpec } from "./workflow-homes.mjs";

// A preview consumes owner operation inventories; it is not a workflow executor,
// installer, capability copy mechanism, or authorizer.
const ID = /^[a-z][a-z0-9-]{1,63}$/;
const OP = /^[a-z][a-z0-9-]{0,63}$/;
const VERSION = /^\d+\.\d+\.\d+$/;
const EFFECTS = new Set(["read","write","send","destructive"]);
const cleanVersion = v => typeof v === "string" && VERSION.test(v) ? v : null;
function compare(a,b) {
  const aa=a.split(".").map(Number), bb=b.split(".").map(Number);
  for(let i=0;i<3;i++) if(aa[i]!==bb[i]) return aa[i]<bb[i]?-1:1;
  return 0;
}
function matchesVersion(actual, range) {
  if(!range) return true;
  if(!cleanVersion(actual)) return false;
  return range.startsWith(">=") ? compare(actual,range.slice(2))>=0 : actual===range;
}
function requirement(raw) {
  if(!raw || typeof raw!=="object" || !ID.test(raw.plugin || "")) throw new Error("Requirement needs a valid plugin ID");
  if(raw.version !== undefined && (typeof raw.version!=="string" || !VERSION.test(raw.version.replace(/^>=/,"")))) throw new Error("Preview version must be an exact stable x.y.z pin or >=x.y.z minimum");
  if(raw.operations !== undefined && (!Array.isArray(raw.operations) || raw.operations.some(op=>typeof op!=="string" || !OP.test(op)))) throw new Error("Requirement operations must be declared operation names");
  return {plugin:raw.plugin,version:raw.version || null,optional:raw.optional===true,operations:[...new Set(raw.operations || [])]};
}
function exactlyOne(rows) { return rows.length === 1 ? rows[0] : null; }
function normalizeCommand(v) { return String(v || "").trim().replace(/^(?:total-recall|present|prsnt)\s+/,""); }
function safeOperation(x) {
  return {plugin:x.plugin,operation:x.name,command:x.plugin+":"+x.name,effect:EFFECTS.has(x.effect)?x.effect:"unknown",authorizationRequired:x.effect!=="read",
    capabilityId:x.id,scope:x.provenance?.scope||null,callable:x.callable===true&&x.activation?.enabled!==false,activation:x.activation?.state || "unknown",readiness:x.readiness || "not-probed",
    version:cleanVersion(x.provenance?.version),fingerprint:typeof x.fingerprint==="string"?x.fingerprint:null};
}
const profiles = [
  {owners:["movie-director"],keywords:/documentary|film|biology|video|footage|episode|movie/i,label:"Documentary / science episode",
   stages:[["Research","creative-search","deep"],["Research evidence","verifiable-intelligence","facts"],["Rights-aware footage","creative-search","search"],["Script and episode plan","movie-director","episode-plan"],["Storyboard","movie-director","storyboard"],["Quality review","movie-director","verify"],["Publishing handoff","publisher","handoff-prepare"]],
   sourceProfiles:[{purpose:"Scientific literature",sources:["pubmed","europepmc","crossref","openalex"],minimum:"2.3.0"},{purpose:"Compatible item-license footage metadata; verify soundtrack separately",sources:["prelingerfootage","commonsfootage"],minimum:"2.4.0"},{purpose:"Scientific video metadata, manual rights review",sources:["nasafootage"],minimum:"2.4.0"}]},
  {owners:["genetic-genealogy"],keywords:/genealog|family tree|ancestr|surname/i,label:"Genealogy evidence",
   stages:[["Archive search","creative-search","search"],["Private DNA QC","genetic-genealogy","qc"],["Evidence ledger","genetic-genealogy","ledger"]],
   sourceProfiles:[{purpose:"Historical catalogues; not proof of identity or access",sources:["internetarchive","dnb","loc","chroniclingamerica"],minimum:"2.3.0"}]},
  {owners:["ai-safety"],keywords:/ai safety|alignment|defensive evaluation|model safety/i,label:"Defensive AI research",
   stages:[["Literature","creative-search","search"],["Evidence report","ai-safety","evidence-report"],["Fixture verification","ai-safety","verify"]],
   sourceProfiles:[{purpose:"Paper discovery; inspect originals",sources:["arxiv","openalex","crossref","semanticscholar"],minimum:"2.2.1"}]},
];

export function previewComposition({goal="",owner=null,spec=null,inventory,bundled,semantic=null}={}) {
  if(!Array.isArray(inventory?.plugins)||!Array.isArray(inventory?.capabilities)||!Array.isArray(inventory?.composedCommands)||!Array.isArray(bundled)) throw new Error("Composition inventory unavailable; cannot infer missing dependencies");
  if(owner!==null && !ID.test(owner)) throw new Error("Invalid owner plugin ID");
  if(spec!==null && (typeof spec!=="object" || Array.isArray(spec))) throw new Error("Preview spec must be an object");
  const plugins=inventory.plugins, caps=inventory.capabilities.filter(c=>c.kind==="cli" && c.name!=="root");
  const installed=id=>exactlyOne(plugins.filter(p=>p.id===id));
  const shipped=id=>exactlyOne(bundled.filter(p=>p.id===id));
  const exact=(plugin,operation)=>exactlyOne(caps.filter(c=>c.plugin===plugin && c.name===operation));
  const pluginVersion=id=>cleanVersion(installed(id)?.version);
  const auditOp=(plugin,operation,declaredEffect=null)=>{
    const row=exact(plugin,operation);
    const base=shipped(plugin);
    const shippedOp=base?.cli?.subcommands?.some(c=>c.name===operation && row && c.effect===row.effect);
    const status=!row?"missing-or-ambiguous":(!row.callable || row.activation?.enabled===false)?"not-callable":!EFFECTS.has(row.effect)?"effect-unverified":declaredEffect && row.effect!==declaredEffect?"effect-mismatch":"declared";
    return {plugin,operation,status,bundledOperation:Boolean(shippedOp),...(row?safeOperation(row):{}),declaredEffect,authorizationRequired:!row || row.effect!=="read"};
  };

  // WorkflowHomeSpec remains unchanged. Optional requirements exist in this preview
  // envelope only, not the persisted workflow schema or a plugin manifest.
  const rawHome=spec?.workflowHome || (spec?.workflows ? spec : null);
  const home=rawHome ? validateWorkflowHomeSpec(rawHome) : null;
  const rawRequirements=spec?.requirements ?? [];
  if(!Array.isArray(rawRequirements)) throw new Error("requirements must be an array");
  const reqs=new Map();
  for(const r of rawRequirements.map(requirement)) {
    if(reqs.has(r.plugin)) throw new Error("Duplicate requirement for "+r.plugin);
    reqs.set(r.plugin,r);
  }
  const workflows=[];
  function requirePlugin(plugin,operation=null) {
    const r=reqs.get(plugin)||{plugin,version:null,optional:false,operations:[]};
    r.optional=false;
    if(operation&&!r.operations.includes(operation)) r.operations.push(operation);
    reqs.set(plugin,r);
  }
  if(home) {
    for(const plugin of home.plugins) requirePlugin(plugin);
    for(const wf of home.workflows) {
      if(wf.kind==="plugin") {
        requirePlugin(wf.plugin,wf.operation);
        workflows.push({id:wf.id,...auditOp(wf.plugin,wf.operation,wf.effect)});
      } else {
        const found=exactlyOne(inventory.composedCommands.filter(c=>c.name===wf.command));
        const effect=found?.risk;
        workflows.push({id:wf.id,kind:"composable-cli",command:wf.command,scope:found?.scope || null,
          effect:EFFECTS.has(effect)?effect:"unknown",authorizationRequired:effect!=="read",dependencyAudit:"transitive-declarations-unavailable",
          status:!found?"missing-or-ambiguous":!EFFECTS.has(effect)?"effect-unverified":wf.effect!==effect?"effect-mismatch":"declared"});
      }
    }
  }
  const dependencies=[...reqs.values()].map(r=>{
    const p=installed(r.plugin), b=shipped(r.plugin);
    const version=pluginVersion(r.plugin), bundledVersion=cleanVersion(b?.version);
    const operations=r.operations.map(op=>auditOp(r.plugin,op));
    const status=!p?"missing-or-ambiguous":p.valid===false?"invalid-manifest":!version?"version-unverified":!r.version&&!b?"external-pin-required":!matchesVersion(version,r.version)?"version-incompatible":operations.some(op=>op.status!=="declared")?"operation-unavailable":"declared";
    return {...r,status,installedVersion:version,bundledVersion,bundledMembership:Boolean(b),bundleSatisfies:Boolean(b&&bundledVersion&&matchesVersion(bundledVersion,r.version)&&operations.every(op=>op.bundledOperation)),
      suggestedPin:!b&&version?version:null,operations};
  });

  const selectedProfiles=profiles.filter(p=>p.owners.includes(owner)||p.keywords.test(goal));
  const suggestions=selectedProfiles.map(p=>({label:p.label,
    stages:p.stages.map(([purpose,plugin,op])=>({purpose,...auditOp(plugin,op),installedVersion:pluginVersion(plugin),bundledVersion:cleanVersion(shipped(plugin)?.version),externalPin:shipped(plugin)?null:pluginVersion(plugin)})),
    sourceProfiles:p.sourceProfiles.map(s=>({...s,provider:"creative-search",installedVersion:pluginVersion("creative-search"),bundledVersion:cleanVersion(shipped("creative-search")?.version),
      versionQualified:matchesVersion(pluginVersion("creative-search"),">="+s.minimum)&&auditOp("creative-search","search").status==="declared",
      bundledVersionQualified:matchesVersion(cleanVersion(shipped("creative-search")?.version),">="+s.minimum)&&auditOp("creative-search","search").bundledOperation,metadataOnly:true}))}));
  const matches=Array.isArray(semantic?.matches)?semantic.matches.slice(0,8).flatMap(m=>{
    const c=exactlyOne(caps.filter(x=>x.id===m.id));
    return c?[{...safeOperation(c),score:typeof m.score==="number"?m.score:null,externalPin:shipped(c.plugin)?null:pluginVersion(c.plugin),bundledVersion:cleanVersion(shipped(c.plugin)?.version)}]:[];
  }):[];
  const ownerPlugin=owner?installed(owner):null;
  const reuse=Array.isArray(ownerPlugin?.declaration?.reuse?.commands)?ownerPlugin.declaration.reuse.commands.map(text=>{
    const cmd=normalizeCommand(text);
    const matches=(inventory.commands||[]).filter(c=>cmd===normalizeCommand(c.command)||cmd.startsWith(normalizeCommand(c.command)+" ")).sort((a,b)=>normalizeCommand(b.command).length-normalizeCommand(a.command).length);
    const hit=matches[0];
    return hit?{plugin:hit.plugin,operation:hit.name,declaredCommand:cmd, ...auditOp(hit.plugin,hit.name)}:{declaredCommand:cmd,status:"unresolved-owner-reference"};
  }):[];
  const blocked=dependencies.some(d=>!d.optional && d.status!=="declared")||workflows.some(w=>w.status!=="declared");
  return {ok:true,previewOnly:true,executionAllowed:false,providerReadiness:"not-probed",owner,ownerStatus:owner?ownerPlugin?"installed":"missing-or-ambiguous":null,
    inventory:{plugins:plugins.length,bundled:bundled.length,operations:caps.length,composed:inventory.composedCommands.length,fingerprint:inventory.fingerprint||null},
    status:blocked?"requirements-blocked":workflows.some(w=>w.dependencyAudit==="transitive-declarations-unavailable")?"requirements-declared-transitives-unverified":home||dependencies.length?"requirements-declared":"suggestions-only",dependencies,workflows,reuse,suggestions,
    semantic:{status:semantic?.status || "not-requested",reason:semantic?.reason || null,matches},authorization:"References and declared effects only. No execution, install, persisted workflow, credential access, or publication. Any later run needs its normal approvals."};
}
function readOwnerJson(args) {
  try {
    return JSON.parse(execFileSync("present",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:30000,maxBuffer:32*1024*1024}));
  } catch(error) {
    throw new Error("Owner inventory unavailable: "+args.slice(0,2).join(" "));
  }
}
export function liveCompositionPreview({goal="",owner=null,spec=null}={}) {
  const inventory=readOwnerJson(["composable-cli","library","--json"]);
  const bundled=readOwnerJson(["plugin","available","--json"]);
  let semantic=null;
  if(goal) {
    try { semantic=readOwnerJson(["cli","search",goal,"--json"]); }
    catch { semantic={status:"unavailable",reason:"semantic lookup did not return a preview"}; }
  }
  return previewComposition({goal,owner,spec,inventory,bundled,semantic});
}
