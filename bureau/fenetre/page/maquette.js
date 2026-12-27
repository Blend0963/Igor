// FABRIQUÉ par bureau/fenetre/assembler.mjs à partir de cards/src/wall/toile/toile-maquette.js : ne pas modifier à la main.
window.IgorMaquette = (function () {
  // ===== la maquette de la maison (croquis 192 et 193) : WebGL nu, sans bibliothèque =====
  // Une image n'est dessinée que si quelque chose change. La lumière de chaque lampe est calculée UNE fois sur le plan
  // (murs compris, ombres douces) : ensuite, allumer ne coûte rien. Autant de lampes que l'on veut : leurs plans de
  // lumière sont rangés par quatre dans une même image (un canal chacune), et le dessin ne parcourt que ceux des lampes
  // allumées. Le plan n'est jamais écrit ici : il vient du site (GET /toile/plan, site/mur/plan.ts).
  //   opts : plan (cadre, hauteur, murs, ombres, fenetre, plante, meubles), repos {a, i, z}, jour, volet, apres(ecran),
  //          prise(ev) (vrai : le doigt a pris autre chose), panne(oui) (dessin perdu ou refusé), portee, finesse,
  //          et pour un objet seul (une baie) : seul, extra(face, CX, CY, S), vif, vif2, baisse.
  //   rendu : … viser(x, y) : le point du plan autour duquel on tourne et zoome vient au centre de la toile (viser() : le
  //          centre du plan, comme avant) ; foyer([x0, y0, x1, y1]) : hors de cette boîte le dessin s'assombrit (foyer() :
  //          tout est rendu). Sans appel, rien ne change : le mur dessine exactement la même image.
  var MAQUETTE_LX = 212, MAQUETTE_LY = 352;
  function maquette(boite, opts) {
    var P = opts.plan, C = P.cadre, HM = P.hauteur, LX = MAQUETTE_LX, LY = MAQUETTE_LY, seul = !!opts.seul;
    var LARGE = C[2] - C[0], HAUT = C[3] - C[1], CX = Math.floor((C[0] + C[2]) / 2), CY = Math.floor((C[1] + C[3]) / 2);
    var GX = C[0] - 6, GY = C[1] - 6, GL = LARGE + 12, GH = HAUT + 10;
    var murs = P.murs, fen = P.fenetre, plante = P.plante;
    var M = []; (P.meubles || []).forEach(function (m) { m.boites.forEach(function (b) { M.push(b); }); });
    var genre = function (m) { return m[7] == null ? 2 : m[7]; };
    var T = document.createElement("canvas");
    T.style.cssText = "position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab";
    boite.insertBefore(T, boite.firstChild);
    var gl = null;
    try { gl = T.getContext("webgl", { antialias: true, alpha: true, premultipliedAlpha: true }); } catch (e) { gl = null; }
    if (!gl) { T.remove(); return null; }

    // --- la géométrie : des boîtes ; par sommet : position, normale, teinte, genre (0 sol, 1 mur, 2 meuble, 3 socle,
    // 4 feuille, 5 volet, 6 et 7 couleurs vives), normale du mur extérieur
    var S = [], nMurs, volet, nTout;
    function face(p, n, t, g, ext) { [0, 1, 2, 0, 2, 3].forEach(function (k) { S.push(p[k][0], p[k][1], p[k][2], n[0], n[1], n[2], t, g, ext ? ext[0] : 0, ext ? ext[1] : 0); }); }
    function bte(x0, y0, x1, y1, b, h, t, g, ext) {
      x0 -= CX; x1 -= CX; y0 -= CY; y1 -= CY;
      face([[x0, y0, h], [x1, y0, h], [x1, y1, h], [x0, y1, h]], [0, 0, 1], t, g, ext);
      face([[x0, y0, b], [x1, y0, b], [x1, y0, h], [x0, y0, h]], [0, -1, 0], t, g, ext); face([[x1, y1, b], [x0, y1, b], [x0, y1, h], [x1, y1, h]], [0, 1, 0], t, g, ext);
      face([[x0, y1, b], [x0, y0, b], [x0, y0, h], [x0, y1, h]], [-1, 0, 0], t, g, ext); face([[x1, y0, b], [x1, y1, b], [x1, y1, h], [x1, y0, h]], [1, 0, 0], t, g, ext);
    }
    // La façade d'un mur extérieur (il touche le tour du plan et il est mince) : il s'abaisse quand on le regarde de face.
    function facade(m) {
      if (m[0] === C[0] && m[2] - m[0] <= 60) return [-1, 0];
      if (m[2] === C[2] && m[2] - m[0] <= 60) return [1, 0];
      if (m[1] === C[1] && m[3] - m[1] <= 60) return [0, -1];
      if (m[3] === C[3] && m[3] - m[1] <= 60) return [0, 1];
      return null;
    }
    // La fenêtre : la façade où elle est, et une boîte à l'intérieur (a : le retrait le long du mur, b et c : l'épaisseur).
    var fe = fen ? facade(fen) : null;
    function dansFenetre(a, b, c) {
      if (!fe[0]) return fe[1] < 0 ? [fen[0] + a, fen[1] + b, fen[2] - a, fen[1] + c] : [fen[0] + a, fen[3] - c, fen[2] - a, fen[3] - b];
      return fe[0] < 0 ? [fen[0] + b, fen[1] + a, fen[0] + c, fen[3] - a] : [fen[2] - c, fen[1] + a, fen[2] - b, fen[3] - a];
    }
    function construire() {
      S.length = 0;
      bte(C[0] - 12, C[1] - 12, C[2] + 12, C[3] + 12, -26, -1, .8, 3);
      face([[C[0], C[1]], [C[2], C[1]], [C[2], C[3]], [C[0], C[3]]].map(function (p) { return [p[0] - CX, p[1] - CY, 0]; }), [0, 0, 1], 1, 0);
      murs.forEach(function (m) { bte(m[0], m[1], m[2], m[3], 0, HM, 1, 1, facade(m)); });
      if (fe) bte(fen[0], fen[1], fen[2], fen[3], 0, 26, 1, 1, fe);
      nMurs = S.length / 10;
      M.forEach(function (m) { bte(m[0], m[1], m[2], m[3], m[4], m[5], m[6], genre(m)); });
      if (opts.extra) opts.extra(face, CX, CY, S);
      if (plante) {
        bte(plante[0] - 24, plante[1] - 24, plante[0] + 24, plante[1] + 24, 0, 34, 1.2, 2);
        for (var i = 0; i < 9; i++) {
          var a = i * .7, r = 46, x = plante[0] - CX, y = plante[1] - CY, dx = Math.cos(a), dy = Math.sin(a), h = 74 + (i % 3) * 16;
          face([[x, y, 32], [x + dx * r * .5 - dy * 9, y + dy * r * .5 + dx * 9, h], [x + dx * r, y + dy * r, h - 12], [x + dx * r * .5 + dy * 9, y + dy * r * .5 - dx * 9, h]], [0, 0, 1], 1, 4);
        }
      }
      volet = S.length / 10;
      if (fe) { var v = dansFenetre(2, 14, 24); bte(v[0], v[1], v[2], v[3], 26, HM - 4, 1, 5, fe); }
      nTout = S.length / 10;
    }

    // --- la lumière cuite : pour chaque point du sol, ce qu'il reçoit de chaque lampe (murs opaques, source large)
    var bouche = seul ? M.filter(function (m) { return m[5] > 40 && genre(m) === 2; }) : murs.concat(P.ombres || []), PORTEE = opts.portee || 250, NS = seul ? 4 : 10;
    function coupe(ax, ay, bx, by, r) {
      var t0 = 0, t1 = 1, dx = bx - ax, dy = by - ay, u, v;
      if (Math.abs(dx) < 1e-6) { if (ax < r[0] || ax > r[2]) return false; }
      else { u = (r[0] - ax) / dx; v = (r[2] - ax) / dx; if (u > v) { t0 = Math.max(t0, v); t1 = Math.min(t1, u); } else { t0 = Math.max(t0, u); t1 = Math.min(t1, v); } if (t0 > t1) return false; }
      if (Math.abs(dy) < 1e-6) { if (ay < r[1] || ay > r[3]) return false; }
      else { u = (r[1] - ay) / dy; v = (r[3] - ay) / dy; if (u > v) { t0 = Math.max(t0, v); t1 = Math.min(t1, u); } else { t0 = Math.max(t0, u); t1 = Math.min(t1, v); } if (t0 > t1) return false; }
      return true;
    }
    function libre(ax, ay, bx, by) { for (var k = 0; k < bouche.length; k++) if (coupe(ax, ay, bx, by, bouche[k])) return false; return true; }
    function X(i) { return GX + (i + .5) * GL / LX; }
    function Y(j) { return GY + (j + .5) * GH / LY; }
    // Les lampes : chacune garde sa place (`n` : le paquet n>>2, le canal n&3) tant qu'elle est posée.
    var lampes = [], places = [], paquets = [], sales = {}, ombres = new Uint8Array(LX * LY * 4), occ = new Float32Array(LX * LY), attente = [], minuterie = 0;
    // Vite : pendant le glisser, un point sur neuf et une source ponctuelle ; au lâcher, le calcul entier.
    function cuire(l, vite) {
      var px = paquets[l.n >> 2], c = l.n & 3, pas = vite ? 3 : 1, n = vite ? 1 : NS, p2 = PORTEE * PORTEE, sx = [], sy = [], q;
      for (q = 0; q < n; q++) { var an = q * 2.4, r = 26 * Math.sqrt((q + .5) / n); sx.push(l.x + (vite ? 0 : Math.cos(an) * r)); sy.push(l.y + (vite ? 0 : Math.sin(an) * r)); }
      for (var j = 0; j < LY; j += pas) for (var i = 0; i < LX; i += pas) {
        var x = X(i), y = Y(j), f = 1 / (1 + ((x - l.x) * (x - l.x) + (y - l.y) * (y - l.y)) / p2), v = 0;
        if (f >= .06) for (q = 0; q < n; q++) if (libre(x, y, sx[q], sy[q])) v++;
        var o = 255 * v / n * f;
        for (var a = 0; a < pas && j + a < LY; a++) for (var b = 0; b < pas && i + b < LX; b++) px[((j + a) * LX + i + b) * 4 + c] = o;
      }
      sales[l.n >> 2] = true;
    }
    // Le calcul entier, une lampe à la fois, sans figer l'écran.
    function plusTard() { if (minuterie || !attente.length) return; minuterie = setTimeout(function () { minuterie = 0; var l = attente.shift(); if (l && places[l.n] === l) { cuire(l); redessine(); } plusTard(); }, 30); }
    function jourCuit() {
      var src = [], n = null;
      if (fe) { n = [-fe[0], -fe[1]]; var b = dansFenetre(0, 0, 46), long = fe[0] ? fen[3] - fen[1] : fen[2] - fen[0]; for (var k = 0; k < 12; k++) { var t = 13 + k * (long - 27) / 11; src.push(fe[0] ? [fe[0] < 0 ? fen[2] + 7 : fen[0] - 7, b[1] + t] : [b[0] + t, fe[1] < 0 ? fen[3] + 7 : fen[1] - 7]); } }
      for (var j = 0; j < LY; j++) for (var i = 0; i < LX; i++) {
        var x = X(i), y = Y(j), v = seul ? 7.5 : 0;
        for (var s = 0; s < src.length; s++) {
          var dx = x - src[s][0], dy = y - src[s][1], av = dx * n[0] + dy * n[1];
          if (av > -7 && libre(x, y, src[s][0], src[s][1])) { var d = Math.sqrt(dx * dx + dy * dy); v += Math.max(0, av / (d + 1)) / (1 + d * d / 90000); }
        }
        ombres[(j * LX + i) * 4 + 1] = Math.min(255, v * 34);
      }
    }
    // L'ombre de contact au pied des murs et des meubles.
    function flou(a) {
      var b = new Float32Array(a.length), c = new Float32Array(a.length), i, j, q, s, n;
      for (j = 0; j < LY; j++) for (i = 0; i < LX; i++) { s = 0; n = 0; for (q = -3; q <= 3; q++) if (i + q >= 0 && i + q < LX) { s += a[j * LX + i + q]; n++; } b[j * LX + i] = s / n; }
      for (j = 0; j < LY; j++) for (i = 0; i < LX; i++) { s = 0; n = 0; for (q = -3; q <= 3; q++) if (j + q >= 0 && j + q < LY) { s += b[(j + q) * LX + i]; n++; } c[j * LX + i] = s / n; }
      return c;
    }
    function contact() {
      occ.fill(0);
      M.filter(function (m) { return m[4] < 20 && genre(m) === 2; }).concat(murs).forEach(function (m) {
        for (var j = Math.max(0, Math.ceil((m[1] - GY) * LY / GH - .5)); j < LY && Y(j) < m[3]; j++) for (var i = Math.max(0, Math.ceil((m[0] - GX) * LX / GL - .5)); i < LX && X(i) < m[2]; i++) occ[j * LX + i] = 1;
      });
      var ao = flou(flou(occ));
      for (var k = 0; k < ao.length; k++) ombres[k * 4] = 255 * (1 - .62 * Math.min(1, ao[k] * 1.5));
    }

    // --- la carte graphique : tout ce qui se perd avec le contexte, refait par `monter`
    var VS = "attribute vec3 p;attribute vec3 n;attribute vec2 t;attribute vec2 e;uniform mat4 m;uniform vec2 vue;uniform float hm,vol;varying vec3 P,N;varying float T,G,F;" +
      "void main(){vec3 q=p;F=dot(e,vue);if(t.y>.5&&t.y<1.5&&q.z>30.)q.z=mix(q.z*hm,24.,smoothstep(.12,.55,F));if(t.y>4.5&&t.y<5.5){float h=mix(" + (HM - 4).toFixed(1) + "*hm,24.,smoothstep(.12,.55,F));q.z=q.z>" + ((HM + 22) / 2).toFixed(1) + "?h:mix(h-1.,26.,vol);q.z=max(q.z,24.);}P=vec3(p.xy,q.z);N=n;T=t.x;G=t.y;gl_Position=m*vec4(q,1.);}";
    // `k[i]` : le rang du paquet dans l'image des lumières (LG colonnes, LR rangées) ; le bord d'un paquet ne prend rien au voisin.
    function FS(n) {
      return "precision highp float;varying vec3 P,N;varying float T,G,F;uniform sampler2D L,A;uniform vec3 c[" + n * 4 + "];uniform vec3 s[" + n * 4 + "];uniform float k[" + n + "];uniform vec2 LG;uniform vec3 cj;uniform vec3 E0,E1;uniform vec4 fo;uniform float fk;" +
        "vec4 li(float r,vec2 v){v=clamp(v,vec2(" + (.5 / LX).toFixed(6) + "," + (.5 / LY).toFixed(6) + "),vec2(" + (1 - .5 / LX).toFixed(6) + "," + (1 - .5 / LY).toFixed(6) + "));float col=floor(r/LG.y+.001);return texture2D(L,(v+vec2(col,r-col*LG.y))/LG);}" +
        "float lam(vec3 q){vec3 d=q-P;float x=max(0.,dot(N,normalize(d)));return G<.5?1.:mix(.25,1.,x);}" +
        "void main(){vec2 u=(P.xy+N.xy*9.+vec2(" + (CX - GX).toFixed(1) + "," + (CY - GY).toFixed(1) + "))/vec2(" + GL.toFixed(1) + "," + GH.toFixed(1) + ");float jr=texture2D(A,u).g;float ao=N.z>.5&&G>.5?1.:texture2D(A,u).r;if(G>.5&&N.z<.5)ao=mix(.72,1.,clamp(P.z/70.,0.,1.));" +
        "float dessus=N.z>.5&&G>.5&&G<1.5?.55:1.;vec3 base=G<.5?vec3(.150):G<1.5?vec3(.255):G<2.5?vec3(.215)*T:G<3.5?vec3(.105):vec3(.16,.27,.19);" +
        "if(G<.5){float r=abs(fract(P.x/27.)-.5);base*=.97+.05*smoothstep(.49,.44,r);}" +
        "float haut=.62+.38*N.z+.10*N.x-.12*N.y;vec3 co=base*haut*ao;bool des=G<1.5&&G>.5&&N.z>.5;" +
        "if(des)jr=.225*(texture2D(A,u+vec2(.034,0.)).g+texture2D(A,u-vec2(.034,0.)).g+texture2D(A,u+vec2(0.,.021)).g+texture2D(A,u-vec2(0.,.021)).g);" +
        "vec3 lu=cj*jr;for(int i=0;i<" + n + ";i++){float r=k[i];vec4 l=des?.225*(li(r,u+vec2(.034,0.))+li(r,u-vec2(.034,0.))+li(r,u+vec2(0.,.021))+li(r,u-vec2(0.,.021))):li(r,u);" +
        "lu+=c[i*4]*l.r*lam(s[i*4])+c[i*4+1]*l.g*lam(s[i*4+1])+c[i*4+2]*l.b*lam(s[i*4+2])+c[i*4+3]*l.a*lam(s[i*4+3]);}" +
        "co+=(base*3.0+.03)*lu*ao*dessus;if(G>4.5){co=vec3(.30,.36,.42)*(.7+.3*step(.18,fract(P.z/9.)));co*=.9;}" +
        "if(G>2.5&&G<3.5)co=vec3(.115)*(.7+.3*N.z);if(G>5.5){gl_FragColor=vec4(mix(E0,E1,step(6.5,G))*(.62+.38*max(N.z,.35))*T,1.);return;}if(fk>0.){vec2 dd=max(max(fo.xy-P.xy,P.xy-fo.zw),0.);co*=mix(1.,.16,fk*smoothstep(0.,70.,length(dd)));}co=1.-exp(-co*1.55);gl_FragColor=vec4(co,1.);}";
    }
    var programmes, sommets, tLum, tOmb, colonnes, rangees, plafond, perdu = false;
    function compiler(t, s) { var o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(o) || "shader"); return o; }
    // Un programme par nombre de paquets allumés, gardé : allumer une cinquième lampe n'en fabrique un qu'une fois.
    function programme(n) {
      var g = programmes[n];
      if (!g) {
        var pr = gl.createProgram(); gl.attachShader(pr, compiler(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, compiler(gl.FRAGMENT_SHADER, FS(n)));
        ["p", "n", "t", "e"].forEach(function (a, i) { gl.bindAttribLocation(pr, i, a); });
        gl.linkProgram(pr); gl.useProgram(pr);
        g = programmes[n] = { pr: pr, u: {} };
        ["m", "vue", "hm", "vol", "L", "A", "c", "s", "k", "LG", "cj", "E0", "E1", "fo", "fk"].forEach(function (x) { g.u[x] = gl.getUniformLocation(pr, x); });
        gl.uniform1i(g.u.L, 0); gl.uniform1i(g.u.A, 1); gl.uniform3fv(g.u.E0, opts.vif || [.35, .62, .95]); gl.uniform3fv(g.u.E1, opts.vif2 || [.9, .2, .24]);
      }
      gl.useProgram(g.pr);
      return g.u;
    }
    function image2(n, t, l, h, d) {
      gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, l, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, d);
      [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(function (x) { gl.texParameteri(gl.TEXTURE_2D, x[0], x[1]); });
    }
    function ranger() {
      rangees = Math.max(1, Math.min(paquets.length || 1, plafond)); colonnes = Math.max(1, Math.ceil(paquets.length / plafond));
      image2(0, tLum, LX * colonnes, LY * rangees, null);
      paquets.forEach(function (_, i) { sales[i] = true; });
    }
    function envoyer() { gl.bindBuffer(gl.ARRAY_BUFFER, sommets); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(S), gl.DYNAMIC_DRAW); }
    function envoyerOmbres() { gl.activeTexture(gl.TEXTURE1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, LX, LY, gl.RGBA, gl.UNSIGNED_BYTE, ombres); }
    function monter() {
      programmes = {}; plafond = Math.max(1, Math.floor((gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048) / LY));
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      tLum = gl.createTexture(); tOmb = gl.createTexture(); sommets = gl.createBuffer();
      ranger(); image2(1, tOmb, LX, LY, ombres); envoyer();
      [[3, 0], [3, 12], [2, 24], [2, 32]].forEach(function (x, i) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, x[0], gl.FLOAT, false, 40, x[1]); });
      programme(1); gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0);
    }
    construire(); jourCuit(); contact();
    try { monter(); } catch (e) { T.remove(); return null; }
    function auPerdu(ev) { ev.preventDefault(); perdu = true; cancelAnimationFrame(demande); demande = 0; if (opts.panne) opts.panne(true); }
    function auRetour() { try { monter(); } catch (e) { return; } perdu = false; if (opts.panne) opts.panne(false); redessine(); }
    T.addEventListener("webglcontextlost", auPerdu); T.addEventListener("webglcontextrestored", auRetour);

    // --- la vue
    var REPOS = Object.assign({ a: -.62, i: .86, z: 1 }, opts.repos), v = Object.assign({}, REPOS), but = Object.assign({}, REPOS);
    var e = { hm: 1, meubles: true, jour: opts.jour == null ? .12 : opts.jour, volet: opts.volet || 0, retour: true, tourne: false };
    var cour = { hm: 1, jour: e.jour, volet: e.volet };
    // Le point visé (depuis le centre du plan ; k : de 0, comme avant, à 1, le point au centre de la toile) et le foyer.
    var vise = { x: 0, y: 0, k: 0 }, butV = { x: 0, y: 0, k: 0 }, foy = [0, 0, 0, 0], foyBut = 0, foyVu = 0;
    var prev = 0, demande = 0, vit = 0, vitI = 0, mat = null, touche = 0, images = 0, actif = true;
    function mul(a, b) { var o = new Float32Array(16); for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; }
    function matrice() {
      var w = T.clientWidth, h = T.clientHeight, f = 1 / Math.tan(.36), n = 800, l = 6000, ca = Math.cos(v.a), sa = Math.sin(v.a), ci = Math.cos(v.i), si = Math.sin(v.i);
      // Toute la maquette tient dans le cadre quel que soit l'angle : la distance suit la largeur et la hauteur montrées.
      var dl = (LARGE + 1) / 2, dh = (HAUT + 2) / 2, lar = dl * Math.abs(ca) + dh * Math.abs(sa), pro = dl * Math.abs(sa) + dh * Math.abs(ca), hau = pro * si + 70 * ci;
      var d = (Math.max(lar * f / (w / h), hau * f) + pro * ci * .6) / v.z;
      var R = new Float32Array(16);
      R[0] = ca; R[4] = -sa; R[1] = -sa * si; R[5] = -ca * si; R[2] = sa * ci; R[6] = ca * ci; R[9] = ci; R[10] = si; R[13] = -20 * ci + 105 * si * ci - (opts.baisse || 0) * ci; R[14] = -d; R[15] = 1;
      if (vise.k > 0 || vise.x || vise.y) { R[13] *= 1 - vise.k; R[12] -= R[0] * vise.x + R[4] * vise.y; R[13] -= R[1] * vise.x + R[5] * vise.y; R[14] -= R[2] * vise.x + R[6] * vise.y; }
      return mul(new Float32Array([f / (w / h), 0, 0, 0, 0, f, 0, 0, 0, 0, (l + n) / (n - l), -1, 0, 0, 2 * l * n / (n - l), 0]), R);
    }
    // Un point du plan sur l'écran : de 0 à 1 dans le cadre de la maquette.
    function ecran(x, y, z) { var a = x - CX, b = y - CY, m = mat, w = m[3] * a + m[7] * b + m[11] * z + m[15]; return [(m[0] * a + m[4] * b + m[8] * z + m[12]) / w * .5 + .5, .5 - (m[1] * a + m[5] * b + m[9] * z + m[13]) / w * .5]; }
    function vers(x, y, dt, k) { var d = y - x; return Math.abs(d) < .002 ? y : x + d * (1 - Math.exp(-dt * k)); }
    function image(t) {
      demande = 0;
      if (perdu || !T.clientWidth || !T.clientHeight) { prev = 0; return; }
      var dt = Math.min(.05, (t - (prev || t)) / 1000 || .016), encore = false, n; prev = t;
      var dpr = Math.min(2, window.devicePixelRatio || 1) * (opts.finesse || 1), W = Math.round(T.clientWidth * dpr), H = Math.round(T.clientHeight * dpr);
      if (T.width !== W || T.height !== H) { T.width = W; T.height = H; }
      if (!touche) {
        if (Math.abs(vit) > .02 || Math.abs(vitI) > .02) { but.a += vit * dt; but.i += vitI * dt; vit *= Math.exp(-dt * 3.2); vitI *= Math.exp(-dt * 5); encore = true; } else vit = vitI = 0;
        if (e.tourne) { but.a += dt * .12; encore = true; }
      }
      but.i = Math.max(.24, Math.min(1.5, but.i)); but.z = Math.max(.8, Math.min(2.4, but.z));
      [["a", 14], ["i", 14], ["z", 12]].forEach(function (x) { n = vers(v[x[0]], but[x[0]], dt, x[1]); if (n !== v[x[0]]) encore = true; v[x[0]] = n; });
      ["x", "y", "k"].forEach(function (c) { n = vers(vise[c], butV[c], dt, 9); if (n !== vise[c]) encore = true; vise[c] = n; });
      n = vers(foyVu, foyBut, dt, 6); if (n !== foyVu) encore = true; foyVu = n;
      ["hm", "jour", "volet"].forEach(function (c) { n = vers(cour[c], e[c], dt, c === "volet" ? 2.2 : 5); if (n !== cour[c]) encore = true; cour[c] = n; });
      // Les paquets des lampes qui éclairent (ou s'éteignent) : le dessin ne lit que ceux-là.
      var vus = [], rang = {};
      lampes.forEach(function (l) {
        n = vers(l.vu, l.on ? l.force : 0, dt, 4.5); if (n !== l.vu) encore = true; l.vu = n;
        if (l.vu > 0 && rang[l.n >> 2] === undefined) { rang[l.n >> 2] = vus.length; vus.push(l.n >> 2); }
      });
      var np = Math.max(1, vus.length), u = programme(np), cs = new Float32Array(np * 12), ss = new Float32Array(np * 12), ks = new Float32Array(np);
      vus.forEach(function (p, i) { ks[i] = p; });
      lampes.forEach(function (l) {
        if (!(l.vu > 0)) return;
        var o = (rang[l.n >> 2] * 4 + (l.n & 3)) * 3, k = l.vu * 1.5 / 255;
        cs[o] = l.couleur[0] * k; cs[o + 1] = l.couleur[1] * k; cs[o + 2] = l.couleur[2] * k;
        ss[o] = l.x - CX; ss[o + 1] = l.y - CY; ss[o + 2] = l.z + 25;
      });
      gl.activeTexture(gl.TEXTURE0);
      Object.keys(sales).forEach(function (p) { delete sales[p]; if (paquets[p]) gl.texSubImage2D(gl.TEXTURE_2D, 0, Math.floor(p / rangees) * LX, (p % rangees) * LY, LX, LY, gl.RGBA, gl.UNSIGNED_BYTE, paquets[p]); });
      mat = matrice(); gl.viewport(0, 0, W, H); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(u.m, false, mat); gl.uniform2f(u.vue, Math.sin(v.a), Math.cos(v.a)); gl.uniform1f(u.hm, cour.hm); gl.uniform1f(u.vol, 1 - cour.volet);
      gl.uniform3fv(u.c, cs); gl.uniform3fv(u.s, ss); gl.uniform1fv(u.k, ks); gl.uniform2f(u.LG, colonnes, rangees);
      gl.uniform4fv(u.fo, foy); gl.uniform1f(u.fk, foyVu);
      var j = cour.jour * cour.volet; gl.uniform3f(u.cj, j * .75, j * .9, j * 1.15);
      gl.drawArrays(gl.TRIANGLES, 0, e.meubles ? nTout : nMurs); if (!e.meubles) gl.drawArrays(gl.TRIANGLES, volet, nTout - volet);
      images++;
      if (opts.apres) opts.apres(ecran, v);
      if (encore) redessine(); else prev = 0;
    }
    function redessine() { if (!demande && actif && !perdu) demande = requestAnimationFrame(image); }

    // --- le doigt : tourner (de côté), pencher (de haut en bas), deux doigts pour approcher, double appui pour revenir
    var D = new Map(), ecart = 0, bouge = 0, der = 0, tt = 0, retourT = 0;
    function droit(z) { but.a = REPOS.a + Math.round((but.a - REPOS.a) / (2 * Math.PI)) * 2 * Math.PI; but.i = REPOS.i; but.z = z; }
    function revient() { clearTimeout(retourT); if (e.retour) retourT = setTimeout(function () { droit(REPOS.z); redessine(); }, 30000); }
    T.addEventListener("pointerdown", function (ev) {
      if (opts.prise && opts.prise(ev)) return;
      T.setPointerCapture(ev.pointerId); D.set(ev.pointerId, [ev.clientX, ev.clientY]); touche = D.size; vit = vitI = 0; bouge = 0; ecart = 0; tt = ev.timeStamp; clearTimeout(retourT);
    });
    T.addEventListener("pointermove", function (ev) {
      var p = D.get(ev.pointerId); if (!p) return;
      var dx = ev.clientX - p[0], dy = ev.clientY - p[1], ms = Math.max(8, ev.timeStamp - tt);
      D.set(ev.pointerId, [ev.clientX, ev.clientY]); bouge += Math.hypot(dx, dy);
      if (D.size === 1) { var k = 3.6 / T.getBoundingClientRect().width; but.a -= dx * k; but.i += dy * k * .8; vit = -dx * k / ms * 1000 * .55; vitI = dy * k * .8 / ms * 1000 * .35; }
      else { var q = Array.from(D.values()), n = Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]); if (ecart) but.z *= n / ecart; ecart = n; }
      tt = ev.timeStamp; redessine();
    });
    function fin(ev) {
      if (!D.delete(ev.pointerId)) return;
      touche = D.size; ecart = 0;
      if (ev.timeStamp - tt > 80) vit = vitI = 0;
      if (!touche && bouge < 10) { if (ev.timeStamp - der < 320) droit(1); der = ev.timeStamp; }
      revient(); redessine();
    }
    T.addEventListener("pointerup", fin); T.addEventListener("pointercancel", fin);
    T.addEventListener("wheel", function (ev) { ev.preventDefault(); but.z *= Math.exp(-ev.deltaY * .001); revient(); redessine(); }, { passive: false });
    var taille = new ResizeObserver(redessine); taille.observe(T); redessine();
    // Du doigt vers le plan : le point à la hauteur z sous le doigt.
    function sol(cx, cy, z) {
      if (!mat) return null;
      z = z || 0;
      var r = T.getBoundingClientRect(), nx = (cx - r.left) / r.width * 2 - 1, ny = 1 - (cy - r.top) / r.height * 2, m = mat;
      var a = m[0] - nx * m[3], b = m[4] - nx * m[7], c = nx * (m[11] * z + m[15]) - m[8] * z - m[12], d = m[1] - ny * m[3], f = m[5] - ny * m[7], g = ny * (m[11] * z + m[15]) - m[9] * z - m[13], k = a * f - b * d;
      return Math.abs(k) < 1e-9 ? null : [(c * f - b * g) / k + CX, (a * g - c * d) / k + CY];
    }
    return {
      el: T, sol: sol, etat: e, redessine: redessine,
      // Les boîtes dessinées, à changer sur place puis `refaire` : pour un dessin qui n'est pas un plan (la page Machines).
      boites: M,
      // Les lampes posées : [{ id, x, y, z, on, force (0 à 1), couleur [r, v, b] }]. Une lampe connue garde sa lumière déjà
      // calculée ; une nouvelle (ou une déplacée) est calculée vite, puis finement, sans figer l'écran.
      lampes: function (liste) {
        var avant = {}, neuves = [];
        lampes.forEach(function (l) { avant[l.id] = l; });
        lampes = liste.map(function (x) {
          var l = avant[x.id];
          delete avant[x.id];
          if (l) { if (l.x !== x.x || l.y !== x.y) neuves.push(l); }
          else { l = { id: x.id, vu: 0, n: 0 }; neuves.push(l); }
          l.x = x.x; l.y = x.y; l.z = x.z; l.on = !!x.on; l.force = x.force; l.couleur = x.couleur;
          return l;
        });
        Object.keys(avant).forEach(function (k) { places[avant[k].n] = undefined; });
        var combien = paquets.length;
        neuves.forEach(function (l) {
          if (places[l.n] !== l) { var n = 0; while (places[n]) n++; l.n = n; places[n] = l; }
          while (paquets.length <= l.n >> 2) paquets.push(new Uint8Array(LX * LY * 4));
          cuire(l, true); attente.push(l);
        });
        if (paquets.length !== combien && !perdu) ranger();
        plusTard(); redessine();
      },
      // Une lampe suit le doigt (vite), ou vient d'être lâchée.
      bouger: function (id, x, y, z, vite) { lampes.forEach(function (l) { if (l.id === id) { l.x = x; l.y = y; l.z = z; cuire(l, vite); } }); redessine(); },
      // Les meubles ont bougé ; `ombre` : leur ombre au sol est refaite aussi (au lâcher).
      refaire: function (ombre) { construire(); if (!perdu) envoyer(); if (ombre) { contact(); if (!perdu) envoyerOmbres(); } redessine(); },
      repos: function (r) { Object.assign(REPOS, { z: 1 }, r); },
      aller: function (a, i, z) { but.a = a + Math.round((but.a - a) / (2 * Math.PI)) * 2 * Math.PI; but.i = i; but.z = z || 1; vit = vitI = 0; revient(); redessine(); },
      // Le point du plan autour duquel on tourne et zoome, atteint en douceur ; sans argument : le centre, comme avant.
      viser: function (x, y) {
        if (typeof x === "number" && typeof y === "number" && isFinite(x) && isFinite(y)) { butV.x = Math.max(C[0], Math.min(C[2], x)) - CX; butV.y = Math.max(C[1], Math.min(C[3], y)) - CY; butV.k = 1; }
        else butV.x = butV.y = butV.k = 0;
        redessine();
      },
      // Hors de cette boîte du plan, le dessin s'assombrit ; sans argument : tout est rendu.
      foyer: function (b) {
        if (Array.isArray(b) && b.length === 4 && b.every(function (q) { return typeof q === "number" && isFinite(q); })) { foy = [b[0] - CX, b[1] - CY, b[2] - CX, b[3] - CY]; foyBut = 1; }
        else foyBut = 0;
        redessine();
      },
      angle: function () { return [v.a, v.i, v.z]; }, images: function () { return images; },
      // Cachée, elle ne dessine rien.
      montrer: function (oui) { if (actif === oui) return; actif = oui; if (oui) redessine(); else { cancelAnimationFrame(demande); demande = 0; prev = 0; } },
      detruire: function () {
        actif = false; cancelAnimationFrame(demande); clearTimeout(minuterie); clearTimeout(retourT); attente = []; taille.disconnect();
        T.removeEventListener("webglcontextlost", auPerdu);
        var x = gl.getExtension("WEBGL_lose_context"); if (x) x.loseContext();
        T.remove();
      }
    };
  }
  return { maquette: maquette, LX: MAQUETTE_LX, LY: MAQUETTE_LY };
})();
