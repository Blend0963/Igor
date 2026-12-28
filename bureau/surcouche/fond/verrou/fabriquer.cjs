// Les pièces en relief de l'écran verrouillé, tirées du croquis 227 : fond transparent, ombres comprises.
// node fabriquer.cjs <croquis227.html> <dossier de sortie> (Playwright). Une fois par changement de croquis ; les images sont versionnées.
const {chromium}=require('playwright');(async()=>{const [,,page,sortie]=process.argv;const b=await chromium.launch();const p=await b.newPage({deviceScaleFactor:2,viewport:{width:1440,height:900}});
await p.goto('file://'+page);
const M=28;
const n=await p.evaluate(()=>{const v=document.querySelector('#verrou');return {champ:'.champ',ouvrir:'.b.or',empreinte:'.em',veille:'.vb .b:nth-child(1)',redemarrer:'.vb .b:nth-child(2)',eteindre:'.vb .b:nth-child(3)'}});
await p.evaluate(()=>{const v=document.querySelector('#verrou');document.body.innerHTML='';document.body.appendChild(v);const s=document.createElement('style');s.textContent='html,body,#verrou{background:none!important}#verrou{position:relative!important;margin:0!important;border:0!important;box-shadow:none!important}#verrou::before,#verrou::after{display:none!important}#verrou>:not(.ve):not(.vb){display:none!important}';document.head.appendChild(s);
 const c=v.querySelector('.champ');[...c.childNodes].forEach(x=>{if(x.nodeType===3)x.remove()})});
for(const k in n){const r=await p.evaluate(q=>{const v=document.querySelector('#verrou');v.querySelectorAll('.vh,.vd,.champ,.b,.em').forEach(e=>e.style.visibility='hidden');const e=v.querySelector(q);e.style.visibility='visible';const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height}},n[k]);
 await p.screenshot({path:sortie+'/'+k+'.png',omitBackground:true,clip:{x:r.x-M,y:r.y-M,width:r.width+2*M,height:r.height+2*M}});console.log(k,JSON.stringify(r))}
await b.close()})()
