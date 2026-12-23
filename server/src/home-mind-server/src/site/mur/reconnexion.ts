/**
 * La page « Le mur se reconnecte » (croquis 136, planche 5) : la réponse du site quand le kiosque n'a pas (ou plus) de
 * session valable. Une page noire d'Igor : l'œil qui respire, le texte, et un réessai tout seul (5 s, puis 15 s, puis
 * 30 s) vers la page du mur, jamais le même lien d'ouverture (à usage unique : le recharger bouclait, 0.94.1). Passé 2 minutes sans réponse, elle dit que la clé est peut-être débranchée et offre « Réessayer maintenant ».
 *
 * Aucune ressource extérieure, aucun jeton, rien de ce que sait le site : un seul fichier HTML. Sa politique de
 * contenu reste stricte : tout est interdit (`default-src 'none'`) sauf CE style et CE script, désignés par leur
 * empreinte sha256 (calculée ici sur le texte exact), jamais `'unsafe-inline'`. Pas de gestionnaire `on…=` : le
 * script pose ses écouteurs lui-même.
 *
 * Matière 175 : la page reste noire (comme le verrou) ; son bouton prend la bosse du mur (les valeurs de
 * `--t-bosse` et `--t-line`, recopiées ici parce que la page ne charge rien du mur).
 */
import { createHash } from "node:crypto";

const STYLE = `
html,body{margin:0;height:100%;background:#0b0a0a;color:#ece7de;font-family:Rubik,Barlow,system-ui,sans-serif}
body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:40px;text-align:center}
.oeil{width:150px;height:150px;box-sizing:border-box;border:14px solid #e0372f;border-radius:50%;display:grid;place-items:center;animation:respire 4s ease-in-out infinite}
.oeil i{width:48px;height:48px;border-radius:50%;background:#e0372f}
@keyframes respire{0%,100%{opacity:.35;transform:scale(.96)}50%{opacity:.95;transform:scale(1)}}
h1{margin:0;font-size:46px;font-weight:400}
p{margin:0;font-size:28px;color:#9a948a}
#longue{display:none;flex-direction:column;align-items:center;gap:20px}
#longue b{font-weight:400;font-size:30px;color:#ece7de}
button{font:inherit;font-size:28px;color:#ece7de;background:linear-gradient(145deg,#282d35,#1e2228);border:1px solid rgba(255,255,255,.075);border-radius:38px;min-height:76px;padding:0 40px}
@media (prefers-reduced-motion:reduce){.oeil{animation:none;opacity:.8}}
`;

const SCRIPT = `
(function(){
  var delais=[5,15,30],essai=0,debut=Date.now(),reste=document.getElementById("reste"),longue=document.getElementById("longue");
  function relance(){location.replace("/site/app/mur/");}
  function suite(){
    var d=delais[Math.min(essai,delais.length-1)];essai++;
    var fin=Date.now()+d*1000;
    (function tic(){
      var s=Math.max(0,Math.ceil((fin-Date.now())/1000));
      reste.textContent="nouvel essai dans "+s+" s";
      if(Date.now()-debut>=120000)longue.style.display="flex";
      if(s<=0)relance();else setTimeout(tic,500);
    })();
  }
  document.getElementById("encore").addEventListener("click",relance);
  suite();
})();
`;

const empreinte = (texte: string): string => `'sha256-${createHash("sha256").update(texte, "utf8").digest("base64")}'`;

export const RECONNEXION = `<!doctype html>\n<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="dark"><title>Igor</title><style>${STYLE}</style></head><body><span class="oeil"><i></i></span><h1>Le mur se reconnecte</h1><p id="reste">nouvel essai dans 5 s</p><div id="longue"><b>Igor ne répond pas. La clé est-elle bien branchée ?</b><button id="encore" type="button">Réessayer maintenant</button></div><script>${SCRIPT}</script></body></html>\n`;

export const RECONNEXION_CSP = `default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; style-src ${empreinte(STYLE)}; script-src ${empreinte(SCRIPT)}`;
