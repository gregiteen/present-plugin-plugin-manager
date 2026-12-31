import { createHash } from 'node:crypto';
const palette = ['#3459a1','#7b417d','#276d65','#955433','#6957a0','#286b89','#875248','#476a3b'];
const accents = ['#87b8f4','#d1a1e6','#75d7be','#edbc89','#bfb2ff','#83cde9','#e8ae9d','#b6da8b'];
const lum = hex => {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw Error('Expected RGB hex');
  return [0,2,4].map((n,i)=>{const c=parseInt(hex.slice(n+1,n+3),16)/255;return (c<=.04045?c/12.92:((c+.055)/1.055)**2.4)*[.2126,.7152,.0722][i]}).reduce((a,b)=>a+b,0);
};
export function contrast(a,b){const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
const ink = (surface, candidates) => candidates.find(c=>contrast(surface,c)>=4.5) || ['#000000','#ffffff'].sort((a,b)=>contrast(surface,b)-contrast(surface,a))[0];
const xml = s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
export function generateCreationBrand({id,name,brickOnly=false}){
  if(typeof id!=='string'||!/^[a-z0-9][a-z0-9-]{0,79}$/.test(id)||typeof name!=='string'||!name.trim()||name.length>160||/[\u0000-\u001f]/.test(name))throw Error('Invalid plugin identity');
  const d=createHash('sha256').update(id).digest(), p=d[0]%palette.length;
  const color=palette[p],accent=accents[p],onPrimary=ink(color,['#f7f9fc','#17212b']),onAccent=ink(accent,['#17212b','#f7f9fc']);
  const theme=surface=>({surface,text:ink(surface,['#26323d','#e5e9ed']),primaryInk:ink(surface,[color,accent,'#26323d','#e5e9ed']),accentInk:ink(surface,[accent,color,'#26323d','#e5e9ed'])});
  const tokens={version:1,onPrimary,onAccent,light:theme('#eef1f3'),dark:theme('#2b3038')};
  const branding={color,accent,logo:'ui/logo.svg',font:'system',logoAlt:name+' mark',tokens};
  const rotate=(d[1]%12)*30, a=18+d[2]%13,b=16+d[3]%11,c=22+d[4]%16;
  const motifs=[
    'M '+a+' 64 Q 64 '+b+' '+(128-a)+' 64 Q 64 '+(128-b)+' '+a+' 64 Z',
    'M 32 86 L 32 42 Q 64 '+b+' 96 42 L 96 86 Q 64 '+(128-b)+' 32 86 Z',
    'M '+a+' 78 Q 39 25 64 50 T '+(128-a)+' 50 M '+a+' 92 Q 39 39 64 64 T '+(128-a)+' 64',
    'M 33 31 L 95 31 L 95 60 L '+c+' 60 L '+c+' 96 L 95 96',
    'M 64 '+b+' L '+(128-a)+' 45 L '+(128-a)+' 83 L 64 '+(128-b)+' L '+a+' 83 L '+a+' 45 Z',
    'M '+a+' 64 C 30 '+b+' 98 '+b+' '+(128-a)+' 64 C 98 '+(128-b)+' 30 '+(128-b)+' '+a+' 64'
  ];
  const family = /search|discover|find/.test(id)?0:/secure|auth|shield/.test(id)?4:/audio|voice|music|media/.test(id)?2:/storage|file|data/.test(id)?1:/mesh|network|sync/.test(id)?5:d[6]%motifs.length;
  const mark='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" role="img"><title>'+xml(branding.logoAlt)+'</title><rect x="4" y="4" width="120" height="120" rx="29" fill="'+color+'"/><g transform="rotate('+rotate+' 64 64)" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="'+motifs[family]+'" stroke="'+accent+'" stroke-width="10"/><path d="M 64 '+c+' L '+(128-c)+' 64 L 64 '+(128-c)+' L '+c+' 64" stroke="'+onPrimary+'" stroke-width="8"/><circle cx="64" cy="64" r="'+(4+d[5]%7)+'" fill="'+accent+'"/></g></svg>\n';
  const files={'ui/logo.svg':mark,'DESIGN.md':`---
palette:
  background: "${tokens.light.surface}"
  surface: "${tokens.light.surface}"
  border: "#a9b1b9"
  text: "${tokens.light.text}"
  muted: "${tokens.light.text}"
  primary: "${color}"
  accent: "${accent}"
components:
  status-card: Scoped, read-only scaffold status with 44px actions.
---
# Owner design
Original generated mark; owner-specific palette and accessible on-color ink in manifest. Shared Present rounded glass surfaces. This scaffold is not a finished Home.
`};
  if(brickOnly)return {branding,files};
  const tag='tr-'+id+'-home';
  files['ui/home.js']=`const LABEL=${JSON.stringify(name)}, ID=${JSON.stringify(id)};
class OwnerHome extends HTMLElement {
  #host; #epoch=0; #unsubscribe;
  constructor(){super();this.attachShadow({mode:'open'});}
  set host(v){this.#unsubscribe?.();this.#host=v;this.#epoch++;if(this.isConnected){this.bind();this.render();}}
  bind(){this.#unsubscribe=this.#host?.onScopeChange?.(()=>{this.#epoch++;if(this.isConnected)this.render();});}
  connectedCallback(){this.bind();this.render();}
  disconnectedCallback(){this.#epoch++;this.#unsubscribe?.();this.#unsubscribe=undefined;}
  render(){
    const root=this.shadowRoot;root.innerHTML=\`<style>:host{display:block;color:var(--ph-obj-ink,#26323d);font-family:system-ui}.card{padding:1rem;background:var(--ph-obj-bg,rgba(180,190,200,.16));border-radius:var(--glass-radius-card,20px);display:flex;align-items:center;gap:1rem}button{margin-inline-start:auto;min-width:44px;min-height:44px;border:none;border-radius:var(--glass-radius-button,12px);background:${color};color:${onPrimary};font-size:1.25rem}small{display:block;margin-top:.3rem}@media(prefers-color-scheme:dark){:host{color:var(--ph-obj-ink,#e5e9ed)}}</style><section class="card"><div><strong></strong><small aria-live="polite">Scaffold · status not checked</small></div><button aria-label="Check status" title="Check status">↻</button></section>\`;root.querySelector('strong').textContent=LABEL;root.querySelector('button').onclick=()=>this.refresh(true);
  }
  async refresh(){const epoch=++this.#epoch,host=this.#host,status=this.shadowRoot.querySelector('small');if(!host?.run||host.scope?.status!=='ready'){status.textContent='Scope unavailable';return;}status.textContent='Checking…';try{const result=await host.run('status',['--json']);if(epoch!==this.#epoch||!this.isConnected)return;const data=result?.data??result;if(data?.plugin!==ID||!Array.isArray(data?.implemented))throw Error('Unexpected status');status.textContent='Scaffold · '+data.implemented.length+' implemented commands';}catch{if(epoch===this.#epoch&&this.isConnected)status.textContent='Scope unavailable';}}
}
if(!customElements.get(${JSON.stringify(tag)}))customElements.define(${JSON.stringify(tag)},OwnerHome);
`;
  return {branding,files,ui:{home:'home',design_tokens:'DESIGN.md',elements:[{id:'home',kind:'panel',tag,module:'ui/home.js',description:'Read-only owner scaffold status',props:{host:{type:'object',required:true}}}]},native_home_reads:['status']};
}
