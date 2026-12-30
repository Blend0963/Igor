// La carte « musique » de l'écran verrouillé (croquis 239) : le verre et les commandes, ombres comprises, 28 points de marge.
// node fabriquer-musique.cjs <bureau/surcouche> <dossier de sortie> (Playwright). hyprlock ne sait pas dessiner cela lui-même.
const {chromium}=require('playwright'),fs=require('fs'),vm=require('vm');(async()=>{const [,,surcouche,sortie]=process.argv;
const T=/(\w+): "(<[^"]+)"/g,src=fs.readFileSync(surcouche+'/composants/Icones.js','utf8'),I={};let m;while((m=T.exec(src)))I[m[1]]=m[2];
const ic=(n,t)=>`<svg width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${I[n]}</svg>`;
const css=`*{margin:0;box-sizing:border-box}html,body{background:none}#c{position:absolute;left:28px;top:28px;width:560px;height:164px;border-radius:34px;background:linear-gradient(160deg,rgba(58,57,56,.62),rgba(26,26,26,.72));box-shadow:0 8px 18px rgba(0,0,0,.38),inset 0 1px 0 rgba(255,255,255,.13),inset 0 0 0 1px rgba(255,255,255,.05)}
.b{position:absolute;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#ece7de;background:linear-gradient(145deg,#403e3b,#2b2a28);box-shadow:0 5px 10px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.1)}
.g{width:56px;height:56px;top:90px;left:326px;color:#1c1230;background:linear-gradient(145deg,#cdb4f3,#9775d0)}.p{width:42px;height:42px;top:97px}
#s{position:absolute;left:28px;top:28px;width:120px;height:120px;border-radius:22px;color:#cdb4f3;display:flex;align-items:center;justify-content:center;background:linear-gradient(145deg,#38363a,#232225);box-shadow:0 8px 16px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.08)}`;
const b=await chromium.launch(),p=await b.newPage({deviceScaleFactor:2,viewport:{width:616,height:220}});
const prendre=async(nom,html,l,h,x=0)=>{await p.setContent(`<style>${css}</style>${html}`);await p.screenshot({path:`${sortie}/${nom}.png`,omitBackground:true,clip:{x,y:x,width:l,height:h}})};
const carte=i=>`<div id="c"><div class="b p" style="left:262px">${ic('precedent',20)}</div><div class="b g">${ic(i,26)}</div><div class="b p" style="left:404px">${ic('suivant',20)}</div></div>`;
await prendre('musique-lecture',carte('pause'),616,220);await prendre('musique-pause',carte('lire'),616,220);
await prendre('musique-sans',`<div id="s">${ic('musique',44)}</div>`,120,120,28);await prendre('vide','',8,8);
await b.close()})()
