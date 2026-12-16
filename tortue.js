/* Jeu « Le phoque sur la banquise » : programmation par cartes (avancer, tourner, laser, fonction F1).
   Activé par le parent (réglage par profil jeux.tortue). Aucune dépendance externe : dessins SVG et sons Web Audio.
   Le moteur et le solveur sont purs (testables sous Node) ; l'interface n'existe que dans le navigateur. */
"use strict";
(function () {

/* ------------------------------------------------------------ moteur */
/* Grille 8 × 8 lue ligne par ligne : "." libre, "R" rocher, "G" bloc de glace, "C" caisse, "P" poisson, "E" eau libre, "O" ours polaire ;
   le phoque : "^" nord, ">" est, "v" sud, "<" ouest. Directions : 0 nord, 1 est, 2 sud, 3 ouest. */
var N = 8, DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0], SENS = "^>v<";
function lire(carte) {
  var g = "", x = -1, y = -1, d = 0, i, j, c;
  for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
    c = (carte[j] || "").charAt(i) || ".";
    if (SENS.indexOf(c) >= 0) { x = i; y = j; d = SENS.indexOf(c); c = "."; }
    if ("RGCPEO.".indexOf(c) < 0) c = ".";
    g += c;
  }
  return { g: g, x: x, y: y, d: d };
}
function ecrire(s) {
  var t = [], j, l;
  for (j = 0; j < N; j++) { l = s.g.slice(j * N, j * N + N); if (j === s.y && s.x >= 0) l = l.slice(0, s.x) + SENS.charAt(s.d) + l.slice(s.x + 1); t.push(l); }
  return t;
}
function case_(g, x, y) { return x < 0 || y < 0 || x >= N || y >= N ? "#" : g.charAt(y * N + x); }
function poser(g, x, y, c) { var i = y * N + x; return g.slice(0, i) + c + g.slice(i + 1); }
/* l'ours le plus proche qui voit la case (x, y) : une des 8 cases autour, ou la sienne */
function ours(g, x, y) {
  for (var j = -1; j <= 1; j++) for (var i = -1; i <= 1; i++) if (case_(g, x + i, y + j) === "O") return [x + i, y + j];
  return null;
}
function nbPoissons(g) { var n = 0; for (var i = 0; i < g.length; i++) if (g.charAt(i) === "P") n++; return n; }
/* une instruction : A avancer, G gauche, D droite, L laser. Renvoie le nouvel état et ce qui s'est passé.
   Le laser traverse les cases libres, les poissons et l'eau, s'arrête au premier obstacle et ne fait fondre que la glace.
   L'eau libre est infranchissable (phoque et caisse), comme un rocher.
   L'ours polaire ne bouge pas et arrête le laser ; si le phoque arrive sur une des 8 cases autour de lui, l'ours le voit,
   le phoque plonge pour s'enfuir et la partie est perdue (s.perdu). Tourner sur place ne réveille pas l'ours.
   Une caisse avance d'une case si la case derrière elle est libre (pas de glace, de rocher, de caisse ni de poisson). */
function pas(s, a) {
  var t = { g: s.g, x: s.x, y: s.y, d: s.d }, nx, ny, c, bx, by;
  if (a === "G") { t.d = (s.d + 3) % 4; return { s: t, ev: { t: "tourne", sens: -1 } }; }
  if (a === "D") { t.d = (s.d + 1) % 4; return { s: t, ev: { t: "tourne", sens: 1 } }; }
  nx = s.x + DX[s.d]; ny = s.y + DY[s.d];
  if (a === "L") {
    c = case_(s.g, nx, ny);
    while (c === "." || c === "P" || c === "E") { nx += DX[s.d]; ny += DY[s.d]; c = case_(s.g, nx, ny); }
    if (c === "G") { t.g = poser(s.g, nx, ny, "."); return { s: t, ev: { t: "laser", x: nx, y: ny, fond: true } }; }
    return { s: t, ev: { t: "laser", x: nx, y: ny, fond: false, cible: c } };
  }
  c = case_(s.g, nx, ny);
  var ev;
  if (c === "C") {
    bx = nx + DX[s.d]; by = ny + DY[s.d];
    if (case_(s.g, bx, by) !== ".") return { s: t, ev: { t: "bump", x: nx, y: ny, cible: "C" } };
    t.g = poser(poser(s.g, nx, ny, "."), bx, by, "C");
    ev = { t: "pousse", de: [nx, ny], vers: [bx, by] };
  } else if (c !== "." && c !== "P") return { s: t, ev: { t: "bump", x: nx, y: ny, cible: c } };
  else if (c === "P") { t.g = poser(s.g, nx, ny, "."); ev = { t: "mange", x: nx, y: ny }; }
  else ev = { t: "pas" };
  t.x = nx; t.y = ny;
  var o = ours(t.g, nx, ny);
  if (o) { t.perdu = true; ev.ours = o; }
  return { s: t, ev: ev };
}
/* cases libres que le phoque ne peut jamais atteindre (la glace peut fondre, une caisse peut bouger :
   elles ne ferment pas le passage ; rochers, eau et ours oui). Renvoie la liste des [x, y]. */
function inaccessibles(s) {
  if (s.x < 0) return [];
  var vu = {}, pile = [[s.x, s.y]], k, p, x, y, out = [];
  vu[s.x + "," + s.y] = 1;
  while (pile.length) {
    p = pile.pop();
    for (k = 0; k < 4; k++) {
      x = p[0] + DX[k]; y = p[1] + DY[k];
      if (vu[x + "," + y] || ".GCP".indexOf(case_(s.g, x, y)) < 0) continue;
      vu[x + "," + y] = 1; pile.push([x, y]);
    }
  }
  for (y = 0; y < N; y++) for (x = 0; x < N; x++) if (case_(s.g, x, y) === "." && !vu[x + "," + y]) out.push([x, y]);
  return out;
}
function gagne(s) { return !s.perdu && s.g.indexOf("P") < 0; }
function cle(s) { return s.g + s.x + s.y + s.d; }
/* déroule le programme : la carte F appelle la rangée F1 (pas d'appel dans F1). Chaque instruction garde sa place. */
function derouler(prog, f1) {
  var out = [];
  prog.forEach(function (a, i) {
    if (a === "F") (f1 || []).forEach(function (b, j) { if (b !== "F") out.push({ a: b, i: i, j: j }); });
    else out.push({ a: a, i: i, j: -1 });
  });
  return out;
}
/* recherche en largeur sur (x, y, direction, glace, caisses, poissons) : plus petit nombre d'instructions
   qui mange tous les poissons. max : nombre d'états au plus (au-delà : { trop: true }). Les instructions sans effet sont ignorées. */
function resoudre(carte, max) {
  var s0 = Array.isArray(carte) ? lire(carte) : carte;
  if (s0.x < 0) return { erreur: "phoque" };
  if (!nbPoissons(s0.g)) return { erreur: "poisson" };
  if (ours(s0.g, s0.x, s0.y)) return { erreur: "ours" };
  max = max || 200000;
  var vus = {}, file = [s0], prec = [-1], acts = [""], tete = 0, k, n, s, r, a, ck, ACT = "AGDL";
  vus[cle(s0)] = 0;
  while (tete < file.length) {
    s = file[tete];
    for (k = 0; k < 4; k++) {
      a = ACT.charAt(k); r = pas(s, a);
      if (r.ev.t === "bump" || (r.ev.t === "laser" && !r.ev.fond) || r.s.perdu) continue;
      ck = cle(r.s);
      if (vus[ck] !== undefined) continue;
      n = file.length; vus[ck] = n; file.push(r.s); prec.push(tete); acts.push(a);
      if (gagne(r.s)) {
        var ch = [], p = n;
        while (p > 0) { ch.unshift(acts[p]); p = prec[p]; }
        return { coups: ch.length, chemin: ch.join(""), etats: file.length };
      }
      if (file.length >= max) return { trop: true, etats: file.length };
    }
    tete++;
  }
  return { impossible: true, etats: file.length };
}
var MOTEUR = { N: N, DX: DX, DY: DY, SENS: SENS, lire: lire, ecrire: ecrire, case_: case_, pas: pas, gagne: gagne, derouler: derouler,
  resoudre: resoudre, nbPoissons: nbPoissons, cle: cle, poser: poser, ours: ours, inaccessibles: inaccessibles };

/* ------------------------------------------------------------ campagne : 12 niveaux (ours polaire aux niveaux 6, 7, 8, 11 et 12).
   opt = programme le plus court (solveur, et pour 9-10 recherche avec la fonction F1) : vérifié par tests/test_banquise.py.
   cartes = cartes du dock ; limite = nombre de cartes au plus (programme + F1). */
var NIVEAUX = [
  { titre: "Tout droit", consigne: "Fais avancer le phoque jusqu'au poisson.", cartes: "AGD", opt: 3,
    carte: ["........", "........", "........", ".>..P...", "........", "........", "........", "........"] },
  { titre: "Le virage", consigne: "Attention : tourner à gauche, c'est à la gauche du phoque !", cartes: "AGD", opt: 6,
    carte: ["........", ".vRR....", "........", "....P...", "........", "........", "........", "........"] },
  { titre: "La glace", consigne: "Nouvelle carte : le laser fait fondre la glace.", cartes: "AGDL", opt: 6,
    carte: ["EEEEEEEE", "EEEEEEEE", "RRRRRRRR", ".>.G..P.", "RRRRRRRR", "EEEEEEEE", "EEEEEEEE", "EEEEEEEE"] },
  { titre: "La caisse", consigne: "Une caisse ! Le phoque peut la pousser.", cartes: "AGDL", opt: 5,
    carte: ["........", "RRRRRR..", ".>.C....", "RRR.RRRR", "...P....", "........", "........", "........"] },
  { titre: "Caisse et glace", consigne: "Pousse la caisse, puis fais fondre la glace.", cartes: "AGDL", opt: 7,
    carte: ["........", ".>.C....", "RRR.RRRR", "...G....", "...P....", "........", "........", "........"] },
  { titre: "L'ours polaire", consigne: "Un ours ! S'il voit le phoque de près, c'est perdu. Évite la zone rouge.", cartes: "AGDL", opt: 14, ours: true,
    carte: ["EEEEEEEE", "EEEEEEEE", "RRRRORRR", ">......P", ".RRRRRR.", "........", "EEEEEEEE", "EEEEEEEE"] },
  { titre: "Le raccourci", consigne: "Un raccourci… mais l'ours le surveille !", cartes: "AGDL", opt: 12, ours: true,
    carte: ["EEEEEEEE", "RRRRRRRR", "O.>C...R", "R.RRR.RR", "RPG...RR", "RRRRRRRR", "EEEEEEEE", "EEEEEEEE"] },
  { titre: "Deux poissons", consigne: "Deux poissons à manger, et un ours qui guette.", cartes: "AGDL", opt: 14, ours: true,
    carte: ["RRRRRRRR", "R.RRR.RR", "R.RRRvRR", "R..P...O", "RR.RRR.R", "R.G...PR", "R.RRRRRR", "RRRRRRRR"] },
  { titre: "La fonction", consigne: "Nouvelle carte : F1 joue toute la rangée F1. 10 cartes au plus !", cartes: "AGDLF", opt: 9, limite: 10,
    carte: ["EEEEEEEE", "EEERRRRE", "EERR.PRE", "ERR..RRE", "RR..RREE", "R..RREEE", "..RREEEE", "^RREEEEE"] },
  { titre: "L'escalier de glace", consigne: "Le grand escalier de glace. 12 cartes au plus !", cartes: "AGDLF", opt: 11, limite: 12,
    carte: [">GRREEEE", "R.GRREEE", "RR.GRREE", "ERR.GRRE", "EERR.GRR", "EEERR.GR", "EEEERRPR", "EEEEERRR"] },
  { titre: "Deux chemins", consigne: "Deux chemins possibles. Lequel évite l'ours ?", cartes: "AGDLF", opt: 14, ours: true,
    carte: ["........", ".R......", "...RR...", ".>......", ".....O.P", "........", "..R.....", "..R..RR."] },
  { titre: "Le grand final", consigne: "Le grand final : glace, caisse et ours !", cartes: "AGDLF", opt: 15, ours: true,
    carte: [".RR..R..", "...C.R..", "........", "P.O.....", "......<.", "..RR....", "..G...R.", "........"] }
];
var MAX_PROG = 24, MAX_F1 = 8, MAX_PERSO = 6, PAS_MS = 450;

/* ------------------------------------------------------------ Les traces du phoque (lot 13) : lire un programme.
   Un programme est tiré au hasard sur une banquise ; l'enfant touche, dans l'ordre, les cases où passe le phoque
   (et, à partir du palier 3, la direction où il regarde à la fin). Le phoque ne repasse jamais par la même case.
   Le générateur pose les objets (rochers, glace, caisse) sur des cases que rien ne touche avant eux, puis le programme
   est rejoué par le moteur : le chemin annoncé est toujours celui du moteur. */
var PALIERS = [
  { titre: "Premiers pas", aide: "Au départ, il regarde vers le haut.", n: [4, 6], nord: true, finA: true, decor: [0, 0] },
  { titre: "Dans tous les sens", aide: "Attention : la gauche du phoque n'est pas toujours ta gauche !", n: [5, 7], finA: true, decor: [0, 2] },
  { titre: "Le regard du phoque", aide: "À la fin, montre aussi où il regarde.", n: [6, 8], regard: true, gg: true, decor: [0, 2] },
  { titre: "Les rochers", aide: "Contre un rocher ou le bord, il ne bouge pas.", n: [6, 9], regard: true, gg: true, rebonds: [1, 2], decor: [2, 4] },
  { titre: "La fonction F1", aide: "La carte F1 joue toute la rangée F1.", regard: true, f1: true, decor: [1, 3] },
  { titre: "Glace et caisse", aide: "Le laser fait fondre la glace, le phoque pousse la caisse.", n: [7, 10], regard: true, gg: true, objets: true, decor: [0, 2] }
];
var OBJECTIF_TRACES = 3, SERIE = 3;
/* tirage reproductible si une graine est donnée (tests) */
function alea(graine) {
  if (graine == null) return Math.random;
  var a = graine >>> 0;
  return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function entre(R, mn, mx) { return mn + Math.floor(R() * (mx - mn + 1)); }
function bouge(ev) { return ev.t === "pas" || ev.t === "pousse" || ev.t === "mange"; }
/* rejoue un programme : chemin du phoque (sans la case de départ), direction finale, étapes (m = nombre de pas faits après l'étape) */
function suivre(depart, prog, f1) {
  var s = Array.isArray(depart) ? lire(depart) : depart, vus = {}, chemin = [], etapes = [], ok = true;
  vus[s.x + "," + s.y] = 1;
  derouler(prog, f1).forEach(function (x) {
    var r = pas(s, x.a); s = r.s;
    if (bouge(r.ev)) { if (vus[s.x + "," + s.y]) ok = false; vus[s.x + "," + s.y] = 1; chemin.push([s.x, s.y]); }
    if (s.perdu) ok = false;
    etapes.push({ a: x.a, i: x.i, j: x.j, t: r.ev.t, fond: !!r.ev.fond, m: chemin.length });
  });
  return { chemin: chemin, d: s.d, etapes: etapes, ok: ok };
}
function grilleVide() { var g = ""; for (var i = 0; i < N * N; i++) g += "."; return g; }
/* rochers de décor : sur des cases que le programme ne touche jamais */
function decorer(g, touche, nb, R) {
  for (var k = 0, essai = 0; k < nb && essai < 200; essai++) {
    var x = Math.floor(R() * N), y = Math.floor(R() * N);
    if (g.charAt(y * N + x) !== "." || touche[x + "," + y]) continue;
    g = poser(g, x, y, "R"); k++;
  }
  return g;
}
/* marche pas à pas (paliers 1 à 4 et 6) */
function genMarche(P, R) {
  var x0 = Math.floor(R() * N), y0 = P.nord ? entre(R, 4, 7) : Math.floor(R() * N), d0 = P.nord ? 0 : Math.floor(R() * 4);
  var s = { g: grilleVide(), x: x0, y: y0, d: d0 }, init = s.g, vus = {}, touche = {}, prog = [], n = entre(R, P.n[0], P.n[1]);
  var nbR = P.rebonds ? entre(R, P.rebonds[0], P.rebonds[1]) : 0, rb = 0, fonte = 0, pousse = 0, dernierRebond = false, pasFaits = 0, dernierBouge = false;
  function k(x, y) { return x + "," + y; }
  function libre(x, y) { return case_(s.g, x, y) === "." && !touche[k(x, y)]; }
  function mettre(x, y, c) { s.g = poser(s.g, x, y, c); init = poser(init, x, y, c); touche[k(x, y)] = 1; }
  vus[k(x0, y0)] = touche[k(x0, y0)] = 1;
  while (prog.length < n) {
    var ax = s.x + DX[s.d], ay = s.y + DY[s.d], c = case_(s.g, ax, ay), der = prog[prog.length - 1], av = prog[prog.length - 2], opts = [];
    function ajoute(w, f) { for (var q = 0; q < w; q++) opts.push(f); }
    if (c === "." && !vus[k(ax, ay)]) ajoute(5, function () { return "A"; });
    if (c === "C" && !vus[k(ax, ay)] && case_(s.g, ax + DX[s.d], ay + DY[s.d]) === ".") ajoute(5, function () { touche[k(ax + DX[s.d], ay + DY[s.d])] = 1; return "A"; });
    ["G", "D"].forEach(function (t) {
      var oppose = t === "G" ? "D" : "G";
      if (der === oppose || (der === t && (!P.gg || av === t))) return;
      ajoute(2, function () { return t; });
    });
    if (rb < nbR && !dernierRebond && pasFaits > 0) {
      if (c === "#") ajoute(3, function () { return "A"; });
      else if (libre(ax, ay)) ajoute(3, function () { mettre(ax, ay, "R"); return "A"; });
    }
    if (P.objets) {
      var cand = [], q2, cx, cy;
      for (q2 = 1; q2 <= 3; q2++) {
        cx = s.x + DX[s.d] * q2; cy = s.y + DY[s.d] * q2;
        if (case_(s.g, cx, cy) !== ".") break;
        if (libre(cx, cy)) cand.push(q2);
      }
      if (cand.length && der !== "L") ajoute(fonte ? 1 : 4, function () {
        var q = cand[Math.floor(R() * cand.length)];
        for (var z = 1; z <= q; z++) touche[k(s.x + DX[s.d] * z, s.y + DY[s.d] * z)] = 1;
        mettre(s.x + DX[s.d] * q, s.y + DY[s.d] * q, "G"); return "L";
      });
      var bx = ax + DX[s.d], by = ay + DY[s.d];
      if (libre(ax, ay) && libre(bx, by)) ajoute(pousse ? 1 : 4, function () { mettre(ax, ay, "C"); touche[k(bx, by)] = 1; return "A"; });
    }
    if (!opts.length) return null;
    var a = opts[Math.floor(R() * opts.length)]();
    var r = pas(s, a);
    s = r.s; prog.push(a);
    dernierRebond = r.ev.t === "bump"; dernierBouge = bouge(r.ev);
    if (r.ev.t === "bump") rb++;
    if (r.ev.t === "laser") { if (!r.ev.fond) return null; fonte++; }
    if (r.ev.t === "pousse") pousse++;
    if (dernierBouge) { if (vus[k(s.x, s.y)]) return null; vus[k(s.x, s.y)] = touche[k(s.x, s.y)] = 1; pasFaits++; }
  }
  if (pasFaits < 3 || (P.finA && !dernierBouge) || rb < nbR || (P.objets && (!fonte || !pousse))) return null;
  init = decorer(init, touche, entre(R, P.decor[0], P.decor[1]), R);
  return { carte: ecrire({ g: init, x: x0, y: y0, d: d0 }), prog: prog, f1: [] };
}
/* palier F1 : un corps de 2 à 4 cartes appelé 2 ou 3 fois, avec 0 à 2 cartes en plus */
function genF1(P, R) {
  var f1 = [], prog = [], i, nb = entre(R, 2, 4);
  for (i = 0; i < nb; i++) f1.push("AAGD".charAt(Math.floor(R() * 4)));
  if (f1.indexOf("A") < 0 || (f1.indexOf("G") < 0 && f1.indexOf("D") < 0)) return null;
  for (i = entre(R, 2, 3); i > 0; i--) prog.push("F");
  for (i = entre(R, 0, 2); i > 0; i--) prog.splice(Math.floor(R() * (prog.length + 1)), 0, "AGD".charAt(Math.floor(R() * 3)));
  var l = derouler(prog, f1);
  if (l.length > 14) return null;
  for (i = 1; i < l.length; i++) {
    var a = l[i - 1].a, b = l[i].a;
    if ((a === "G" && b === "D") || (a === "D" && b === "G") || (i > 1 && a !== "A" && a === b && b === l[i - 2].a)) return null;
  }
  var s0 = { g: grilleVide(), x: Math.floor(R() * N), y: Math.floor(R() * N), d: Math.floor(R() * 4) }, r = suivre(s0, prog, f1), touche = {};
  if (!r.ok || r.chemin.length < 4 || r.etapes.some(function (e) { return e.t === "bump"; })) return null;
  touche[s0.x + "," + s0.y] = 1; r.chemin.forEach(function (c) { touche[c[0] + "," + c[1]] = 1; });
  s0.g = decorer(s0.g, touche, entre(R, P.decor[0], P.decor[1]), R);
  return { carte: ecrire(s0), prog: prog, f1: f1 };
}
/* un programme du palier p (0 à 5), vérifié par le moteur */
function genererTrace(p, graine) {
  var P = PALIERS[p], R = alea(graine);
  for (var essai = 0; essai < 20000; essai++) {
    var t = P.f1 ? genF1(P, R) : genMarche(P, R);
    if (!t) continue;
    var r = suivre(t.carte, t.prog, t.f1);
    if (!r.ok || r.chemin.length < 3) continue;
    if (!P.rebonds && r.etapes.some(function (e) { return e.t === "bump"; })) continue;
    if (r.etapes.some(function (e) { return e.t === "laser" && !e.fond; })) continue;
    t.chemin = r.chemin; t.d = r.d; t.etapes = r.etapes;
    return t;
  }
  return null;
}
var TRACES = { PALIERS: PALIERS, OBJECTIF: OBJECTIF_TRACES, generer: genererTrace, suivre: suivre };

if (typeof window === "undefined") { if (typeof module !== "undefined") module.exports = { MOTEUR: MOTEUR, NIVEAUX: NIVEAUX, TRACES: TRACES }; return; }

/* ------------------------------------------------------------ dessins (SVG originaux, centrés sur 0,0 dans une case de 100) */
var NS = "http://www.w3.org/2000/svg";
var TRAIT = 'stroke="#B3AB9E" stroke-width="3"';
var DESSIN = {
  R: '<path d="M-38 24 Q-44 -4 -24 -24 Q-2 -40 22 -28 Q42 -14 38 22 Q20 34 -2 31 Q-24 35 -38 24Z" fill="#8C96A3" stroke="#5F6B78" stroke-width="3"/>' +
    '<path d="M-26 -18 Q-6 -36 18 -28 Q4 -22 -10 -16 Q-20 -12 -26 -18Z" fill="#FFFFFF" opacity=".92"/>' +
    '<path d="M10 8 Q22 2 28 12" stroke="#6E7986" stroke-width="3" fill="none" stroke-linecap="round"/>',
  G: '<rect x="-38" y="-38" width="76" height="76" rx="12" fill="#BEE9F7" fill-opacity=".92" stroke="#4FA9D6" stroke-width="3"/>' +
    '<path d="M-24 12 L12 -24 M-12 24 L24 -12" stroke="#FFFFFF" stroke-width="6" stroke-linecap="round" opacity=".85"/>' +
    '<rect x="-30" y="-30" width="60" height="60" rx="8" fill="none" stroke="#FFFFFF" stroke-width="2" opacity=".6"/>',
  E: '<rect x="-48" y="-48" width="96" height="96" rx="12" fill="#2378B5"/>' +
    '<path d="M-38 -16 q9.5 -8 19 0 t19 0 t19 0 t19 0 M-38 14 q9.5 -8 19 0 t19 0 t19 0 t19 0" stroke="#7CC4EC" stroke-width="4" fill="none" stroke-linecap="round" opacity=".8"/>',
  O: '<g class="corps"><ellipse cx="-17" cy="33" rx="10" ry="7" fill="#FBF7EC" stroke="#B3AB9E" stroke-width="3"/><ellipse cx="17" cy="33" rx="10" ry="7" fill="#FBF7EC" stroke="#B3AB9E" stroke-width="3"/>' +
    '<ellipse cx="0" cy="14" rx="30" ry="22" fill="#FBF7EC" stroke="#B3AB9E" stroke-width="3"/>' +
    '<circle cx="-16" cy="-29" r="8" fill="#FBF7EC" stroke="#B3AB9E" stroke-width="3"/><circle cx="16" cy="-29" r="8" fill="#FBF7EC" stroke="#B3AB9E" stroke-width="3"/>' +
    '<circle cx="-16" cy="-29" r="3.5" fill="#E2D6BF"/><circle cx="16" cy="-29" r="3.5" fill="#E2D6BF"/>' +
    '<circle cx="0" cy="-12" r="22" fill="#FBF7EC" stroke="#B3AB9E" stroke-width="3"/>' +
    '<ellipse cx="0" cy="-3" rx="11" ry="8" fill="#FFFFFF" stroke="#B3AB9E" stroke-width="2"/><ellipse cx="0" cy="-7" rx="4.5" ry="3.2" fill="#1F1B18"/>' +
    '<path d="M0 -4 V1 M-4 3 Q0 5 4 3" stroke="#1F1B18" stroke-width="1.8" fill="none" stroke-linecap="round"/>' +
    '<circle cx="-8" cy="-16" r="3" fill="#1F1B18"/><circle cx="8" cy="-16" r="3" fill="#1F1B18"/>' +
    '<path d="M-13 -23 L-4 -20 M13 -23 L4 -20" stroke="#6E665C" stroke-width="2.5" stroke-linecap="round"/></g>',
  C: '<rect x="-36" y="-36" width="72" height="72" rx="6" fill="#C98B4B" stroke="#7A4E22" stroke-width="4"/>' +
    '<rect x="-25" y="-25" width="50" height="50" fill="none" stroke="#9A6330" stroke-width="4"/>' +
    '<path d="M-25 25 L25 -25" stroke="#9A6330" stroke-width="7" stroke-linecap="round"/>',
  P: '<g class="bq-fretille"><path d="M-30 0 Q-8 -22 16 0 Q-8 22 -30 0Z" fill="#FF8A3D" stroke="#C4581A" stroke-width="3"/>' +
    '<path d="M14 0 L34 -15 L29 0 L34 15 Z" fill="#FF8A3D" stroke="#C4581A" stroke-width="3" stroke-linejoin="round"/>' +
    '<path d="M-8 -10 Q-2 -18 6 -8" fill="#FFB27A" stroke="#C4581A" stroke-width="2"/>' +
    '<circle cx="-17" cy="-4" r="4" fill="#2B2622"/><circle cx="-16" cy="-5.4" r="1.3" fill="#FFFFFF"/></g>',
  /* le phoque de l'appli vu de dessus (mêmes couleurs que la mascotte), tête vers le nord */
  phoque: '<g>' +
    '<ellipse cx="-12" cy="38" rx="7" ry="13" transform="rotate(25 -12 38)" fill="#FFFFFF" ' + TRAIT + '/>' +
    '<ellipse cx="12" cy="38" rx="7" ry="13" transform="rotate(-25 12 38)" fill="#FFFFFF" ' + TRAIT + '/>' +
    '<ellipse cx="-23" cy="6" rx="6" ry="13" transform="rotate(35 -23 6)" fill="#FFFFFF" ' + TRAIT + '/>' +
    '<ellipse cx="23" cy="6" rx="6" ry="13" transform="rotate(-35 23 6)" fill="#FFFFFF" ' + TRAIT + '/>' +
    '<ellipse cx="0" cy="10" rx="21" ry="29" fill="#FFFFFF" ' + TRAIT + '/>' +
    '<circle cx="0" cy="-20" r="19" fill="#FFFFFF" ' + TRAIT + '/>' +
    '<circle cx="-7" cy="-24" r="3.8" fill="#2B2622"/><circle cx="7" cy="-24" r="3.8" fill="#2B2622"/>' +
    '<circle cx="-6" cy="-25.4" r="1.3" fill="#FFFFFF"/><circle cx="8" cy="-25.4" r="1.3" fill="#FFFFFF"/>' +
    '<path d="M-5 -34 Q0 -37 5 -34 Q2.5 -30 0 -29.5 Q-2.5 -30 -5 -34Z" fill="#1F1B18"/>' +
    '<path d="M-6 -31 L-17 -35 M-6 -29.5 L-17 -28 M6 -31 L17 -35 M6 -29.5 L17 -28" stroke="#B3AB9E" stroke-width="1.6" stroke-linecap="round"/></g>'
};
var ICONE = {
  A: '<path d="M24 6 L40 24 H30 V42 H18 V24 H8 Z" fill="#FFFFFF"/>',
  G: '<path d="M33 42 V25 Q33 15 23 15 H15" stroke="#FFFFFF" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M17 5 L5 15 L17 25 Z" fill="#FFFFFF"/>',
  D: '<path d="M15 42 V25 Q15 15 25 15 H33" stroke="#FFFFFF" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M31 5 L43 15 L31 25 Z" fill="#FFFFFF"/>',
  L: '<path d="M28 3 L11 27 H22 L18 45 L37 19 H26 Z" fill="#FFF3B0" stroke="#FFFFFF" stroke-width="2" stroke-linejoin="round"/>',
  F: '<rect x="5" y="9" width="38" height="30" rx="8" fill="none" stroke="#FFFFFF" stroke-width="4"/><text x="24" y="32" text-anchor="middle" font-size="19" font-weight="700" fill="#FFFFFF" font-family="Andika,Verdana,sans-serif">F1</text>',
  go: '<path d="M14 8 L40 24 L14 40 Z" fill="#FFFFFF"/>',
  pas: '<path d="M8 10 L30 24 L8 38 Z" fill="currentColor"/><rect x="33" y="10" width="7" height="28" rx="2" fill="currentColor"/>',
  bug: '<path d="M17 9 Q12 3 8 5 M31 9 Q36 3 40 5" stroke="#1F1B18" stroke-width="3" fill="none" stroke-linecap="round"/>' +
    '<circle cx="24" cy="14" r="8" fill="#1F1B18"/><ellipse cx="24" cy="29" rx="15" ry="15" fill="#FFFFFF" stroke="#1F1B18" stroke-width="3"/>' +
    '<path d="M24 15 V44" stroke="#1F1B18" stroke-width="3"/><circle cx="17" cy="25" r="3" fill="#1F1B18"/><circle cx="31" cy="25" r="3" fill="#1F1B18"/>' +
    '<circle cx="18" cy="35" r="2.6" fill="#1F1B18"/><circle cx="30" cy="35" r="2.6" fill="#1F1B18"/>',
  maison: '<path d="M6 24 L24 8 L42 24" stroke="currentColor" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 22 V40 H36 V22" stroke="currentColor" stroke-width="5" fill="none" stroke-linejoin="round"/><rect x="20" y="28" width="8" height="12" fill="currentColor"/>',
  lire: '<path d="M8 18 H16 L27 9 V39 L16 30 H8 Z" fill="currentColor"/><path d="M32 17 Q37 24 32 31 M36 12 Q44 24 36 36" stroke="currentColor" stroke-width="3.5" fill="none" stroke-linecap="round"/>',
  son: '<path d="M30 8 V31" stroke="currentColor" stroke-width="4"/><path d="M30 8 L40 12 V18 L30 14" fill="currentColor"/><ellipse cx="23" cy="33" rx="8" ry="6" fill="currentColor"/>',
  muet: '<path d="M30 8 V31" stroke="currentColor" stroke-width="4"/><path d="M30 8 L40 12 V18 L30 14" fill="currentColor"/><ellipse cx="23" cy="33" rx="8" ry="6" fill="currentColor"/><path d="M8 8 L40 40" stroke="#D63B3B" stroke-width="5" stroke-linecap="round"/>',
  cadenas: '<rect x="11" y="21" width="26" height="20" rx="4" fill="currentColor"/><path d="M16 21 V15 Q16 7 24 7 Q32 7 32 15 V21" stroke="currentColor" stroke-width="4" fill="none"/>',
  crayon: '<path d="M10 38 L13 28 L32 9 L39 16 L20 35 Z" fill="currentColor"/><path d="M10 38 L13 28 L20 35 Z" fill="#FFE0A0"/>',
  poubelle: '<path d="M10 13 H38 M19 13 V8 H29 V13" stroke="currentColor" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M13 17 H35 L33 41 H15 Z" fill="currentColor"/>',
  gomme: '<path d="M8 32 L26 12 L40 24 L24 42 H14 Z" fill="#F4A3B4" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><path d="M17 23 L31 35" stroke="currentColor" stroke-width="3"/><path d="M24 42 H42" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  plus: '<path d="M24 8 V40 M8 24 H40" stroke="currentColor" stroke-width="6" stroke-linecap="round"/>',
  etoile: '<path d="M24 4 L29.5 17 L43 18 L32.5 27 L36 41 L24 33.5 L12 41 L15.5 27 L5 18 L18.5 17 Z" fill="#F4B400" stroke="#C98F00" stroke-width="2" stroke-linejoin="round"/>',
  etoileVide: '<path d="M24 4 L29.5 17 L43 18 L32.5 27 L36 41 L24 33.5 L12 41 L15.5 27 L5 18 L18.5 17 Z" fill="#E9DFCB" stroke="#D2C6AE" stroke-width="2" stroke-linejoin="round"/>',
  coche: '<path d="M8 25 L19 36 L40 12" stroke="currentColor" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
};
var CARTES = {
  A: { nom: "Avancer", coul: "#2F6FED", ombre: "#1D4FB8" },
  G: { nom: "Gauche", coul: "#8E44AD", ombre: "#6A2F83" },
  D: { nom: "Droite", coul: "#E67E22", ombre: "#B35F13" },
  L: { nom: "Laser", coul: "#D63B3B", ombre: "#A12626" },
  F: { nom: "F1", coul: "#1E8E50", ombre: "#146B3B" }
};
function icone(k, cls) { return '<svg class="' + (cls || "ic") + '" viewBox="0 0 48 48" aria-hidden="true" focusable="false">' + ICONE[k] + "</svg>"; }
function mini(k) { return '<svg class="ic" viewBox="-50 -50 100 100" aria-hidden="true" focusable="false">' + DESSIN[k] + "</svg>"; }

/* ------------------------------------------------------------ sons (Web Audio, synthétisés) */
var SON = {
  ctx: null,
  on: function () { try { return localStorage.getItem("tortue:son") !== "0"; } catch (e) { return true; } },
  basculer: function () { var v = !this.on(); try { localStorage.setItem("tortue:son", v ? "1" : "0"); } catch (e) {} return v; },
  debloquer: function () {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!this.ctx && AC) { try { this.ctx = new AC(); } catch (e) { this.ctx = null; } }
    if (this.ctx && this.ctx.state === "suspended" && this.ctx.resume) this.ctx.resume();
  },
  ton: function (f0, f1, dur, type, vol, delai, vib) {
    var c = this.ctx; if (!c || !this.on()) return;
    var t = c.currentTime + (delai || 0), o = c.createOscillator(), g = c.createGain();
    o.type = type || "sine"; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(f1, 20), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (vib) { var l = c.createOscillator(), lg = c.createGain(); l.frequency.value = vib[0]; lg.gain.value = vib[1]; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + 0.05); }
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.05);
  },
  bruit: function (dur, f0, f1, vol, delai) {
    var c = this.ctx; if (!c || !this.on()) return;
    var t = c.currentTime + (delai || 0), n = Math.floor(c.sampleRate * dur), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    var s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = b; f.type = "bandpass"; f.Q.value = 1.2;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol || 0.2, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(c.destination); s.start(t); s.stop(t + dur);
  },
  jouer: function (k) {
    var S = this;
    ({
      pas: function () { S.ton(240, 170, 0.1, "triangle", 0.25); S.bruit(0.06, 900, 400, 0.08); },
      tourne: function () { S.ton(520, 780, 0.12, "sine", 0.18); },
      laser: function () { S.ton(1500, 260, 0.32, "sawtooth", 0.08); S.ton(1800, 400, 0.32, "square", 0.04); },
      fond: function () { S.bruit(0.55, 3200, 500, 0.18, 0.05); S.ton(900, 220, 0.45, "sine", 0.07, 0.05); },
      boing: function () { S.ton(140, 420, 0.07, "sine", 0.3); S.ton(420, 110, 0.38, "sine", 0.3, 0.07, [16, 40]); },
      grogne: function () { S.bruit(0.6, 260, 120, 0.35); S.ton(95, 70, 0.6, "sawtooth", 0.12, 0, [9, 12]); },
      plouf: function () { S.bruit(0.35, 1400, 300, 0.25); S.ton(380, 140, 0.25, "sine", 0.2); },
      pousse: function () { S.bruit(0.2, 500, 180, 0.3); S.ton(110, 70, 0.2, "square", 0.06); },
      mange: function () { S.ton(660, 640, 0.08, "square", 0.1); S.ton(880, 860, 0.12, "square", 0.1, 0.1); },
      ajout: function () { S.ton(880, 1180, 0.06, "triangle", 0.16); },
      retire: function () { S.ton(620, 280, 0.09, "triangle", 0.16); },
      bug: function () { S.ton(900, 180, 0.28, "square", 0.06); },
      rate: function () { S.ton(420, 300, 0.18, "triangle", 0.16); S.ton(330, 220, 0.3, "triangle", 0.16, 0.18); },
      victoire: function () {
        [523, 659, 784, 1047].forEach(function (f, i) { S.ton(f, f, i === 3 ? 0.5 : 0.16, "triangle", 0.2, i * 0.13); });
        S.ton(784, 784, 0.5, "sine", 0.1, 0.39); S.ton(659, 659, 0.5, "sine", 0.08, 0.39);
      }
    }[k] || function () {})();
  }
};

/* ------------------------------------------------------------ progression (par profil) */
var CTX = null;
function lireJSON(k, def) { try { var v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? def : v; } catch (e) { return def; } }
function ecrireJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function cleProg(pid) { return "tortue:" + pid; }
function clePerso(pid) { return "tortue:custom:" + pid; }
function progression(pid) { var p = lireJSON(cleProg(pid || CTX.profil), {}); if (!p.ok) p.ok = {}; return p; }
function perso(pid) { var l = lireJSON(clePerso(pid || CTX.profil), []); return Array.isArray(l) ? l : []; }
function reussis(pid) { var ok = progression(pid).ok; return NIVEAUX.filter(function (n, i) { return ok[i + 1]; }).length; }
function prochain(pid) { var ok = progression(pid).ok; for (var i = 0; i < NIVEAUX.length; i++) if (!ok[i + 1]) return i + 1; return 0; }
function ouvert(i) { return i === 0 || CTX.test || !!progression().ok[i]; }
function etoiles(nb, opt) { return nb <= opt ? 3 : nb <= opt + 3 ? 2 : 1; }

/* ------------------------------------------------------------ état de l'écran */
var J = null, racine = null;
function el(tag, attrs, html) { var e = document.createElement(tag); if (attrs) for (var k in attrs) { if (attrs[k] == null || attrs[k] === false) continue; if (k === "class") e.className = attrs[k]; else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), attrs[k]); else e.setAttribute(k, attrs[k]); } if (html != null) e.innerHTML = html; return e; }
function btn(cls, label, html, fn, attrs) { var a = attrs || {}; a.class = cls; a.type = "button"; a["aria-label"] = label; a.onclick = fn; return el("button", a, html); }
/* hauteur du jeu : l'écran moins ce qui est au-dessus (bandeau du profil test) */
function hauteur() {
  var haut = racine && racine.isConnected ? Math.max(0, racine.getBoundingClientRect().top + (window.pageYOffset || 0)) : 0;
  document.documentElement.style.setProperty("--hjeu", (window.innerHeight - haut) + "px");
}
function surResize() { hauteur(); if (J && J.mise) J.mise(); }

function ouvrir(ctx) {
  CTX = ctx; injecterStyle();
  document.body.classList.add("jeu");
  hauteur();
  window.addEventListener("resize", surResize); window.addEventListener("orientationchange", surResize);
  ["touchstart", "pointerdown", "click"].forEach(function (e) { document.addEventListener(e, debloquerSon, { capture: true, passive: true }); });
  menu();
}
function debloquerSon() { SON.debloquer(); }
function fermer() {
  arreter();
  window.removeEventListener("resize", surResize); window.removeEventListener("orientationchange", surResize);
  ["touchstart", "pointerdown", "click"].forEach(function (e) { document.removeEventListener(e, debloquerSon, { capture: true }); });
  document.body.classList.remove("jeu"); J = null; racine = null;
}
function arreter() { if (J && J.timer) { clearTimeout(J.timer); J.timer = null; } if (J) J.court = false; }
function quitter() { fermer(); CTX.quitter(); }
function cadre(titre, sous, retour, extra) {
  CTX.app.innerHTML = "";
  racine = el("div", { class: "bq", id: "banquise" });
  var haut = el("header", { class: "bq-top" });
  haut.appendChild(btn("bq-ibtn", retour.label, icone("maison"), retour.fn, { id: "bq-retour" }));
  var t = el("div", { class: "bq-titre" });
  t.appendChild(el("h1", null, "")).textContent = titre;
  if (sous) t.appendChild(el("p", { id: "bq-consigne" })).textContent = sous;
  haut.appendChild(t);
  (extra || []).forEach(function (x) { haut.appendChild(x); });
  var sonBtn = btn("bq-ibtn", "Sons", icone(SON.on() ? "son" : "muet"), function () {
    var v = SON.basculer(); sonBtn.innerHTML = icone(v ? "son" : "muet"); sonBtn.setAttribute("aria-pressed", v ? "true" : "false");
  }, { id: "bq-son", "aria-pressed": SON.on() ? "true" : "false" });
  haut.appendChild(sonBtn);
  racine.appendChild(haut);
  CTX.app.appendChild(racine);
  hauteur();
  return racine;
}

/* ------------------------------------------------------------ menu : niveaux et niveaux créés */
function menu() {
  arreter();
  J = { ecran: "menu" };
  var r = cadre("Le phoque sur la banquise", null, { label: "Retour à l'accueil", fn: quitter });
  var p = progression(), corps = el("div", { class: "bq-menu" });
  corps.appendChild(el("h2", { class: "bq-h2" }, "Les niveaux"));
  var grille = el("div", { class: "bq-niveaux" });
  NIVEAUX.forEach(function (n, i) {
    var ok = p.ok[i + 1], dispo = ouvert(i);
    var b = btn("bq-tuile" + (ok ? " ok" : "") + (dispo ? "" : " ferme"), "Niveau " + (i + 1) + (dispo ? "" : ", fermé"), "", function () { if (dispo) jouer(i); }, { "data-niveau": i + 1, disabled: dispo ? null : "disabled" });
    b.appendChild(el("span", { class: "num" })).textContent = String(i + 1);
    b.appendChild(el("span", { class: "nom" })).textContent = n.titre;
    if (n.cartes.indexOf("F") >= 0) { b.appendChild(el("span", { class: "bq-badge", title: "Avec la fonction F1" }, "F1")); b.setAttribute("aria-label", b.getAttribute("aria-label") + ", avec la fonction F1"); }
    if (n.ours) { b.appendChild(el("span", { class: "bq-badge-ours", title: "Avec un ours" }, mini("O"))); b.setAttribute("aria-label", b.getAttribute("aria-label") + ", avec un ours"); }
    var et = el("span", { class: "etoiles" }, dispo ? [1, 2, 3].map(function (k) { return icone(ok && ok.etoiles >= k ? "etoile" : "etoileVide", "et"); }).join("") : icone("cadenas", "et cad"));
    b.appendChild(et);
    grille.appendChild(b);
  });
  corps.appendChild(grille);
  corps.appendChild(el("h2", { class: "bq-h2" }, "Les traces du phoque"));
  var gt = el("div", { class: "bq-niveaux bq-paliers" }), st = statsTraces();
  PALIERS.forEach(function (P, i) {
    var nb = (st.p[i + 1] || {}).ok || 0, fait = nb >= OBJECTIF_TRACES, dispo = palierOuvert(i);
    var b = btn("bq-tuile trace" + (fait ? " ok" : "") + (dispo ? "" : " ferme"), "Traces, palier " + (i + 1) + " : " + P.titre + (dispo ? "" : ", fermé"), "",
      function () { if (dispo) traces(i); }, { "data-palier": i + 1, disabled: dispo ? null : "disabled" });
    b.appendChild(el("span", { class: "num" })).textContent = String(i + 1);
    b.appendChild(el("span", { class: "nom" })).textContent = P.titre;
    var pts = "";
    for (var q = 0; q < OBJECTIF_TRACES; q++) pts += '<i class="' + (q < nb ? "on" : "") + '"></i>';
    b.appendChild(el("span", { class: "bq-pts" }, dispo ? pts : icone("cadenas", "et cad")));
    gt.appendChild(b);
  });
  corps.appendChild(gt);
  corps.appendChild(el("h2", { class: "bq-h2" }, "Mes niveaux"));
  var liste = el("div", { class: "bq-perso" }), ps = perso();
  ps.forEach(function (lv, k) {
    var ligne = el("div", { class: "bq-ptuile" + (lv.ok ? " ok" : ""), "data-perso": lv.id });
    var jouerB = btn("bq-pjouer", "Jouer à " + lv.nom, (lv.ok ? icone("coche", "ic ok") : mini("P")), function () { jouerPerso(lv); });
    jouerB.appendChild(el("span", { class: "nom" })).textContent = lv.nom;
    ligne.appendChild(jouerB);
    ligne.appendChild(btn("bq-pbtn", "Modifier " + lv.nom, icone("crayon"), function () { createur(lv); }, { "data-action": "modifier" }));
    var sup = btn("bq-pbtn sup", "Supprimer " + lv.nom, icone("poubelle"), function () {
      if (sup.classList.contains("arme")) { ecrireJSON(clePerso(CTX.profil), perso().filter(function (x) { return x.id !== lv.id; })); menu(); return; }
      sup.classList.add("arme"); sup.innerHTML = "<span>Sûr ?</span>";
      setTimeout(function () { if (sup.isConnected) { sup.classList.remove("arme"); sup.innerHTML = icone("poubelle"); } }, 3000);
    }, { "data-action": "supprimer" });
    ligne.appendChild(sup);
    liste.appendChild(ligne);
  });
  if (ps.length < MAX_PERSO) {
    var cr = btn("bq-creer", "Créer un niveau", icone("plus"), function () { createur(null); }, { id: "bq-creer" });
    cr.appendChild(el("span")).textContent = "Créer un niveau";
    liste.appendChild(cr);
  }
  corps.appendChild(liste);
  if (CTX.phoque) { var m = CTX.phoque("coucou", "bq-mascotte"); corps.appendChild(m); }
  r.appendChild(corps);
}

/* ------------------------------------------------------------ plateau */
function plateauSVG() {
  var s = document.createElementNS(NS, "svg");
  s.setAttribute("viewBox", "0 0 800 800"); s.setAttribute("class", "bq-svg"); s.setAttribute("role", "img"); s.setAttribute("aria-label", "La banquise");
  var fond = '<rect x="0" y="0" width="800" height="800" rx="26" fill="#CDEAF8"/>';
  for (var y = 0; y < N; y++) for (var x = 0; x < N; x++)
    fond += '<rect x="' + (x * 100 + 4) + '" y="' + (y * 100 + 4) + '" width="92" height="92" rx="14" fill="' + ((x + y) % 2 ? "#EAF6FD" : "#F7FCFF") + '"/>';
  s.innerHTML = '<defs><pattern id="bq-hachures" width="18" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="18" fill="#8FA6B8" opacity=".45"/></pattern></defs>' +
    '<g class="fond">' + fond + '</g><g class="zones"></g><g class="traces"></g><g class="ents"></g><g class="numeros"></g><g class="fx"></g>';
  return s;
}
function ent(svg, type, x, y) {
  var g = document.createElementNS(NS, "g");
  g.setAttribute("class", "bq-ent e-" + type);
  g.innerHTML = '<g class="in">' + DESSIN[type] + "</g>";
  g.style.transform = "translate(" + (x * 100 + 50) + "px," + (y * 100 + 50) + "px)";
  svg.querySelector(".ents").appendChild(g);
  return { g: g, t: type, x: x, y: y };
}
function placer(e, x, y) { e.x = x; e.y = y; e.g.style.transform = "translate(" + (x * 100 + 50) + "px," + (y * 100 + 50) + "px)"; }
function placerPhoque(dx, dy) {
  var p = J.phoque;
  p.g.style.transform = "translate(" + (J.s.x * 100 + 50 + (dx || 0)) + "px," + (J.s.y * 100 + 50 + (dy || 0)) + "px) rotate(" + J.angle + "deg)";
}
/* zone rouge : les 8 cases autour de chaque ours (sur la banquise, pas sur l'eau ni les rochers) */
function dessinerZones() {
  var z = "", x, y, i, j, c;
  for (y = 0; y < N; y++) for (x = 0; x < N; x++) if (case_(J.s.g, x, y) === "O")
    for (j = -1; j <= 1; j++) for (i = -1; i <= 1; i++) {
      c = case_(J.s.g, x + i, y + j);
      if ((i || j) && c !== "#" && c !== "E" && c !== "R")
        z += '<rect x="' + ((x + i) * 100 + 6) + '" y="' + ((y + j) * 100 + 6) + '" width="88" height="88" rx="12" fill="#FF6B5B" fill-opacity=".22" stroke="#E5533F" stroke-width="3" stroke-dasharray="10 7"/>';
    }
  /* créateur : les cases libres inaccessibles sont hachurées (indice seulement, rien n'est modifié) */
  if (J.ecran === "createur") {
    J.inacc = inaccessibles(J.s);
    J.inacc.forEach(function (c) {
      z += '<rect class="bq-inacc" x="' + (c[0] * 100 + 4) + '" y="' + (c[1] * 100 + 4) + '" width="92" height="92" rx="14" fill="url(#bq-hachures)" stroke="#8FA6B8" stroke-width="2" opacity=".9"/>';
    });
  }
  J.svg.querySelector(".zones").innerHTML = z;
}
function dessinerEtat() {
  var ents = J.svg.querySelector(".ents"), fx = J.svg.querySelector(".fx");
  ents.innerHTML = ""; fx.innerHTML = ""; J.ents = [];
  dessinerZones();
  for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) { var c = case_(J.s.g, x, y); if (c !== ".") J.ents.push(ent(J.svg, c, x, y)); }
  if (J.s.x >= 0) {
    J.phoque = ent(J.svg, "phoque", J.s.x, J.s.y);
    J.phoque.g.classList.add("phq");
    J.angle = J.s.d * 90; placerPhoque();
  } else J.phoque = null;
}
function entA(x, y) { for (var i = 0; i < J.ents.length; i++) if (J.ents[i].x === x && J.ents[i].y === y && !J.ents[i].parti) return J.ents[i]; return null; }
function disparaitre(e, cls) { if (!e) return; e.parti = true; e.g.classList.add(cls); setTimeout(function () { if (e.g.parentNode) e.g.parentNode.removeChild(e.g); }, 600); }
function rayon(x, y) {
  var d = J.s.d, cx = J.s.x * 100 + 50, cy = J.s.y * 100 + 50;
  var ex = Math.max(0, Math.min(800, x * 100 + 50 - DX[d] * 40)), ey = Math.max(0, Math.min(800, y * 100 + 50 - DY[d] * 40));
  var sx = cx + DX[d] * 38, sy = cy + DY[d] * 38;
  var g = document.createElementNS(NS, "g");
  g.setAttribute("class", "bq-rayon");
  g.innerHTML = '<line x1="' + sx + '" y1="' + sy + '" x2="' + ex + '" y2="' + ey + '" stroke="#FF7043" stroke-width="16" stroke-linecap="round" opacity=".55"/>' +
    '<line x1="' + sx + '" y1="' + sy + '" x2="' + ex + '" y2="' + ey + '" stroke="#FFF3B0" stroke-width="6" stroke-linecap="round"/>';
  J.svg.querySelector(".fx").appendChild(g);
  setTimeout(function () { if (g.parentNode) g.parentNode.removeChild(g); }, 500);
}

/* ------------------------------------------------------------ partie */
function jouer(i) {
  var n = NIVEAUX[i];
  partie({ num: i + 1, titre: "Niveau " + (i + 1) + " : " + n.titre, consigne: n.consigne, carte: n.carte, cartes: n.cartes, limite: n.limite || null, opt: n.opt },
    { label: "Retour aux niveaux", fn: menu });
}
function jouerPerso(lv) {
  partie({ perso: lv.id, titre: lv.nom, consigne: "Fais manger tous les poissons au phoque.", carte: lv.carte, cartes: "AGDLF", limite: null },
    { label: "Retour aux niveaux", fn: menu });
}
function partie(niv, retour) {
  arreter();
  var garde = J && J.ecran === "partie" && J.niv.carte.join() === niv.carte.join() ? J : null; /* même niveau : on garde les cartes */
  var lireB = CTX.dire ? btn("bq-ibtn", "Lire la consigne", icone("lire"), function () { CTX.dire(niv.consigne); }, { id: "bq-lire" }) : null;
  var r = cadre(niv.titre, niv.consigne, retour, lireB ? [lireB] : []);
  J = { ecran: "partie", niv: niv, retour: retour, prog: garde ? garde.prog : [], f1: garde ? garde.f1 : [], cur: { row: "main", pos: garde ? garde.prog.length : 0 },
    s0: lire(niv.carte), exe: null, timer: null, court: false, fini: false };
  J.s = J.s0;
  r.classList.add("partie");
  var corps = el("div", { class: "bq-corps" });
  var pl = el("div", { class: "bq-plateau", id: "bq-plateau" });
  J.svg = plateauSVG(); pl.appendChild(J.svg);
  J.msg = el("div", { class: "bq-msg", id: "bq-msg" }); pl.appendChild(J.msg);
  corps.appendChild(pl);
  var pan = el("div", { class: "bq-panneau" });
  J.progs = el("div", { class: "bq-progs" });
  pan.appendChild(J.progs);
  J.compte = el("div", { class: "bq-compte", id: "bq-compte" });
  pan.appendChild(J.compte);
  J.dock = el("div", { class: "bq-dock", id: "bq-dock" });
  niv.cartes.split("").forEach(function (a) {
    var c = CARTES[a];
    var b = btn("bq-dcarte", c.nom, icone(a) + "<span>" + c.nom + "</span>", function () { ajouter(a); }, { "data-carte": a, style: "background:" + c.coul + ";box-shadow:0 4px 0 " + c.ombre });
    J.dock.appendChild(b);
  });
  pan.appendChild(J.dock);
  var ctrl = el("div", { class: "bq-ctrl" });
  ctrl.appendChild(btn("bq-cbtn", "BUG : tout remettre au départ", icone("bug") + "<span>BUG !</span>", bug, { id: "bq-bug" }));
  ctrl.appendChild(btn("bq-cbtn", "Pas à pas", icone("pas") + "<span>1 pas</span>", pasAPas, { id: "bq-pas" }));
  ctrl.appendChild(btn("bq-cbtn", "GO", icone("go") + "<span>GO</span>", go, { id: "bq-go" }));
  pan.appendChild(ctrl);
  corps.appendChild(pan);
  r.appendChild(corps);
  J.plateau = pl; J.panneau = pan; J.corps = corps;
  J.mise = miseEnPage;
  dessinerEtat();
  rangees();
  miseEnPage();
  if (CTX.direAuto) CTX.direAuto(niv.consigne);
}
function miseEnPage() {
  if (!racine || !J || !J.plateau) return;
  var W = racine.clientWidth - 16, H = racine.clientHeight - racine.querySelector(".bq-top").offsetHeight - 24;
  var paysage = W > H * 1.05;
  racine.classList.toggle("paysage", paysage);
  var cote = paysage ? Math.min(H, W - 440) : Math.min(W, H - 440);
  cote = Math.max(220, Math.floor(cote));
  J.plateau.style.width = cote + "px"; J.plateau.style.height = cote + "px";
  ajusterCartes();
}
/* la plus grande taille de carte qui fait tenir les rangées sans défilement */
function ajusterCartes() {
  if (!J || !J.progs) return;
  for (var c = 72; c >= 34; c -= 4) {
    racine.style.setProperty("--bqc", c + "px");
    if (J.progs.scrollHeight <= J.progs.clientHeight + 1) break;
  }
}
function rangees() {
  J.progs.innerHTML = "";
  J.progs.appendChild(rangee("main", J.prog, "Mon programme"));
  if (J.niv.cartes.indexOf("F") >= 0) J.progs.appendChild(rangee("f1", J.f1, "F1"));
  var nb = J.prog.length + J.f1.length;
  J.compte.textContent = J.niv.limite ? nb + " / " + J.niv.limite + " cartes" : nb + " carte" + (nb > 1 ? "s" : "");
  J.compte.classList.toggle("plein", !!J.niv.limite && nb >= J.niv.limite);
  etatBoutons();
  ajusterCartes();
}
function rangee(row, liste, titre) {
  var r = el("div", { class: "bq-rangee " + row, "data-row": row, role: "group", "aria-label": titre });
  r.appendChild(el("span", { class: "bq-etiq", "aria-hidden": "true" }, row === "f1" ? "F1" : icone("go")));
  function gap(i) {
    var on = J.cur.row === row && J.cur.pos === i;
    return btn("bq-gap" + (on ? " actif" : ""), "Placer ici", "", function () { if (occupe()) return; J.cur = { row: row, pos: i }; rangees(); }, { "data-pos": i });
  }
  liste.forEach(function (a, i) {
    r.appendChild(gap(i));
    var c = CARTES[a];
    r.appendChild(btn("bq-carte", "Enlever " + c.nom, icone(a), function () { retirer(row, i); }, { "data-i": i, "data-a": a, style: "background:" + c.coul }));
  });
  r.appendChild(gap(liste.length));
  r.addEventListener("click", function (ev) { if (ev.target === r && !occupe()) { J.cur = { row: row, pos: liste.length }; rangees(); } });
  return r;
}
function occupe() { return J.court; }
function pleinRow(row) {
  var nb = J.prog.length + J.f1.length;
  if (J.niv.limite && nb >= J.niv.limite) return true;
  return row === "f1" ? J.f1.length >= MAX_F1 : J.prog.length >= MAX_PROG;
}
function etatBoutons() {
  var row = J.cur.row, plein = pleinRow(row);
  Array.prototype.forEach.call(J.dock.children, function (b) {
    var a = b.getAttribute("data-carte");
    b.disabled = J.court || plein || (a === "F" && row === "f1");
  });
  document.getElementById("bq-go").disabled = J.court || J.fini === "gagne";
  document.getElementById("bq-pas").disabled = J.court || J.fini === "gagne";
  racine.classList.toggle("court", J.court);
}
function modif() { if (J.exe || J.fini) reinit(true); }
function ajouter(a) {
  if (J.court) return;
  var row = J.cur.row;
  if (pleinRow(row) || (a === "F" && row === "f1")) return;
  modif();
  var l = row === "f1" ? J.f1 : J.prog;
  l.splice(J.cur.pos, 0, a); J.cur.pos++;
  SON.jouer("ajout"); rangees();
}
function retirer(row, i) {
  if (J.court) return;
  modif();
  var l = row === "f1" ? J.f1 : J.prog;
  l.splice(i, 1);
  if (J.cur.row === row && J.cur.pos > i) J.cur.pos--;
  SON.jouer("retire"); rangees();
}
function effacerMsg() { J.msg.innerHTML = ""; J.msg.className = "bq-msg"; }
function message(cls, html, boutons) {
  effacerMsg();
  var f = el("div", { class: "feedback " + cls }, html);
  (boutons || []).forEach(function (b) { f.appendChild(b); });
  J.msg.appendChild(f); J.msg.classList.add("on");
}
function surligner() {
  Array.prototype.forEach.call(J.progs.querySelectorAll(".en-cours"), function (c) { c.classList.remove("en-cours"); });
  if (!J.exe || J.exe.k === 0) return;
  var x = J.exe.liste[J.exe.k - 1];
  if (!x) return;
  var c = J.progs.querySelector('.bq-rangee.main .bq-carte[data-i="' + x.i + '"]'); if (c) c.classList.add("en-cours");
  if (x.j >= 0) { var f = J.progs.querySelector('.bq-rangee.f1 .bq-carte[data-i="' + x.j + '"]'); if (f) f.classList.add("en-cours"); }
}
/* BUG : retour à l'état de départ du niveau, les cartes restent */
function reinit(silence) {
  arreter();
  J.s = J.s0; J.exe = null; J.fini = false;
  effacerMsg(); dessinerEtat(); surligner(); etatBoutons();
  if (!silence) SON.jouer("bug");
}
function bug() { reinit(false); }
function preparer() {
  if (J.fini) reinit(true);
  if (!J.exe) J.exe = { liste: derouler(J.prog, J.f1), k: 0 };
}
function go() {
  if (J.court || J.fini === "gagne") return;
  if (!J.prog.length) { message("again neutre", "Ajoute d'abord des cartes à ton programme."); return; }
  preparer(); effacerMsg();
  J.court = true; etatBoutons();
  (function boucle() {
    if (!J || !J.court) return;
    unPas();
    if (J.fini || !J.court) { J.court = false; etatBoutons(); return; }
    J.timer = setTimeout(boucle, PAS_MS);
  })();
}
function pasAPas() {
  if (J.court || J.fini === "gagne") return;
  if (!J.prog.length) { message("again neutre", "Ajoute d'abord des cartes à ton programme."); return; }
  preparer(); effacerMsg();
  unPas(); etatBoutons();
}
function unPas() {
  var e = J.exe, x = e.liste[e.k];
  if (!x) { fin(); return; }
  e.k++;
  surligner();
  var avant = J.s, r = pas(J.s, x.a), ev = r.ev;
  J.s = r.s;
  animer(avant, ev);
  if (ev.ours) { J.fini = "ours"; arreter(); setTimeout(function () { fuite(ev.ours); }, 330); return; }
  if (gagne(J.s)) { setTimeout(victoire, 380); J.fini = "gagne"; arreter(); return; }
  if (e.k >= e.liste.length) { J.fini = "rate"; arreter(); setTimeout(function () { if (J && J.fini === "rate") fin(); }, 380); }
}
/* dessine et fait entendre une instruction déjà jouée par le moteur (J.s est le nouvel état) */
function animer(avant, ev) {
  if (ev.t === "tourne") { J.angle += ev.sens * 90; placerPhoque(); SON.jouer("tourne"); }
  else if (ev.t === "pas") { placerPhoque(); SON.jouer("pas"); }
  else if (ev.t === "mange") { placerPhoque(); disparaitre(entA(ev.x, ev.y), "mange"); SON.jouer("mange"); }
  else if (ev.t === "pousse") { var c = entA(ev.de[0], ev.de[1]); if (c) placer(c, ev.vers[0], ev.vers[1]); placerPhoque(); SON.jouer("pousse"); }
  else if (ev.t === "bump") {
    J.phoque.g.classList.add("vite"); placerPhoque(DX[avant.d] * 24, DY[avant.d] * 24);
    setTimeout(function () { if (J && J.phoque) { placerPhoque(); setTimeout(function () { if (J && J.phoque) J.phoque.g.classList.remove("vite"); }, 160); } }, 110);
    SON.jouer(ev.cible === "E" ? "plouf" : "boing");
  } else if (ev.t === "laser") {
    rayon(ev.x, ev.y); SON.jouer("laser");
    if (ev.fond) { var gl = entA(ev.x, ev.y); setTimeout(function () { disparaitre(gl, "fond"); SON.jouer("fond"); }, 180); }
  }
}
/* l'ours a vu le phoque : il grogne, le phoque plonge pour s'enfuir, la partie est perdue */
function fuite(o) {
  if (!J || J.fini !== "ours") return;
  var u = entA(o[0], o[1]); if (u) u.g.classList.add("gronde");
  SON.jouer("grogne");
  setTimeout(function () {
    if (!J || J.fini !== "ours" || !J.phoque) return;
    J.phoque.g.classList.add("plonge"); SON.jouer("plouf");
    var cx = J.s.x * 100 + 50, cy = J.s.y * 100 + 50, g = document.createElementNS(NS, "g");
    g.setAttribute("class", "bq-plouf");
    g.innerHTML = '<circle cx="' + cx + '" cy="' + cy + '" r="20" fill="none" stroke="#2378B5" stroke-width="6"/><circle cx="' + cx + '" cy="' + cy + '" r="36" fill="none" stroke="#7CC4EC" stroke-width="4"/>';
    J.svg.querySelector(".fx").appendChild(g);
    message("again", "L'ours a vu le phoque ! Le phoque a plongé pour s'enfuir. Appuie sur BUG et évite la zone rouge.");
    etatBoutons();
  }, 550);
}
function fin() {
  J.fini = "rate";
  var n = nbPoissons(J.s.g);
  message("again", (n > 1 ? "Il reste " + n + " poissons." : "Il reste un poisson.") + " Appuie sur BUG, puis corrige tes cartes.");
  SON.jouer("rate"); etatBoutons();
}
function confettis() {
  var c = el("div", { class: "bq-confettis", "aria-hidden": "true" }), cols = ["#F4B400", "#2F6FED", "#E67E22", "#1E8E50", "#D63B3B", "#8E44AD", "#5FB8DD"];
  for (var i = 0; i < 28; i++) {
    var p = el("i", { class: "k" + (i % 3), style: "left:" + Math.round(Math.random() * 96) + "%;background:" + cols[i % cols.length] + ";animation-delay:" + Math.round(Math.random() * 500) + "ms" });
    c.appendChild(p);
  }
  J.plateau.appendChild(c);
  setTimeout(function () { if (c.parentNode) c.parentNode.removeChild(c); }, 2600);
}
function victoire() {
  if (!J || J.fini !== "gagne") return;
  var niv = J.niv, nb = J.prog.length + J.f1.length, html = "Bravo ! Le phoque a mangé tous les poissons.", bts = [];
  SON.jouer("victoire"); confettis();
  if (CTX.dire) CTX.dire("Bravo ! Le phoque a mangé tous les poissons !");
  if (niv.num) {
    var p = progression(), avant = p.ok[niv.num], et = etoiles(nb, niv.opt);
    p.ok[niv.num] = { etoiles: Math.max(et, avant ? avant.etoiles : 0), cartes: Math.min(nb, avant ? avant.cartes : 99), date: new Date().toISOString().slice(0, 10) };
    ecrireJSON(cleProg(CTX.profil), p);
    html += '<span class="bq-et">' + [1, 2, 3].map(function (k) { return icone(k <= et ? "etoile" : "etoileVide", "et"); }).join("") + "</span>" +
      "<span class=\"bq-detail\">" + nb + " carte" + (nb > 1 ? "s" : "") + (et < 3 ? ". On peut le faire avec moins de cartes !" : ".") + "</span>";
    if (niv.num < NIVEAUX.length) bts.push(btn("btn primary", "Niveau suivant", "Niveau suivant", function () { jouer(niv.num); }, { id: "bq-suivant" }));
    else bts.push(btn("btn primary", "Tous les niveaux sont réussis", "Retour aux niveaux", menu, { id: "bq-suivant" }));
  } else if (niv.perso) {
    var l = perso(); l.forEach(function (x) { if (x.id === niv.perso) x.ok = true; }); ecrireJSON(clePerso(CTX.profil), l);
  }
  bts.push(btn("btn", "Rejouer", "Rejouer", bug, { id: "bq-rejouer" }));
  message("good", html, bts);
  etatBoutons();
}

/* ------------------------------------------------------------ créateur de niveau */
var OUTILS = [["phoque", "Phoque"], ["P", "Poisson"], ["R", "Rocher"], ["G", "Glace"], ["C", "Caisse"], ["E", "Eau"], ["O", "Ours"], ["gomme", "Gomme"]];
function createur(lv, carte) {
  arreter();
  var r = cadre(lv ? "Modifier : " + lv.nom : "Créer un niveau", "Choisis un objet, puis touche les cases.", { label: "Retour aux niveaux", fn: menu });
  J = { ecran: "createur", lv: lv, s: lire(carte || (lv ? lv.carte : ["", "", "", "", "", "", "", ""])), outil: "phoque", timer: null };
  r.classList.add("createur");
  var corps = el("div", { class: "bq-corps" });
  var pl = el("div", { class: "bq-plateau", id: "bq-plateau" });
  J.svg = plateauSVG(); pl.appendChild(J.svg);
  J.svg.addEventListener("click", toucherCase);
  corps.appendChild(pl);
  var pan = el("div", { class: "bq-panneau" });
  var pal = el("div", { class: "bq-palette", id: "bq-palette" });
  OUTILS.forEach(function (o) {
    var b = btn("bq-outil", o[1], (o[0] === "gomme" ? icone("gomme") : mini(o[0])) + "<span>" + o[1] + "</span>", function () {
      J.outil = o[0]; Array.prototype.forEach.call(pal.children, function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
    }, { "data-outil": o[0], "aria-pressed": o[0] === J.outil ? "true" : "false" });
    pal.appendChild(b);
  });
  pan.appendChild(pal);
  J.info = el("div", { class: "bq-info", id: "bq-info", role: "status" });
  pan.appendChild(J.info);
  var act = el("div", { class: "bq-ctrl" });
  var effacer = btn("bq-cbtn", "Tout effacer", icone("poubelle") + "<span>Effacer</span>", function () {
    if (!effacer.classList.contains("arme")) { effacer.classList.add("arme"); effacer.querySelector("span").textContent = "Sûr ?"; setTimeout(function () { if (effacer.isConnected) { effacer.classList.remove("arme"); effacer.querySelector("span").textContent = "Effacer"; } }, 3000); return; }
    J.s = lire(["", "", "", "", "", "", "", ""]); effacer.classList.remove("arme"); effacer.querySelector("span").textContent = "Effacer"; majCreateur();
  }, { id: "bq-effacer" });
  act.appendChild(effacer);
  act.appendChild(btn("bq-cbtn", "Enregistrer", icone("coche") + "<span>Garder</span>", enregistrer, { id: "bq-garder" }));
  act.appendChild(btn("bq-cbtn", "Essayer", icone("go") + "<span>Essayer</span>", essayer, { id: "bq-essayer" }));
  pan.appendChild(act);
  corps.appendChild(pan);
  r.appendChild(corps);
  J.plateau = pl;
  J.mise = function () {
    var W = racine.clientWidth - 16, H = racine.clientHeight - racine.querySelector(".bq-top").offsetHeight - 24, paysage = W > H * 1.05;
    racine.classList.toggle("paysage", paysage);
    var cote = Math.max(220, Math.floor(paysage ? Math.min(H, W - 400) : Math.min(W, H - 330)));
    pl.style.width = cote + "px"; pl.style.height = cote + "px";
  };
  J.mise();
  majCreateur();
}
function toucherCase(ev) {
  var b = J.svg.getBoundingClientRect(), x = Math.floor((ev.clientX - b.left) / b.width * N), y = Math.floor((ev.clientY - b.top) / b.height * N);
  if (x < 0 || y < 0 || x >= N || y >= N) return;
  var s = J.s, o = J.outil, c = case_(s.g, x, y), surPhoque = s.x === x && s.y === y, t = { g: s.g, x: s.x, y: s.y, d: s.d };
  if (o === "phoque") {
    if (surPhoque) t.d = (s.d + 1) % 4;
    else { t.g = poser(s.g, x, y, "."); t.x = x; t.y = y; t.d = s.x >= 0 ? s.d : 1; }
    SON.jouer("tourne");
  } else if (o === "gomme") {
    if (surPhoque) t.x = t.y = -1; else t.g = poser(s.g, x, y, ".");
    SON.jouer("retire");
  } else {
    if (surPhoque) return;
    t.g = poser(s.g, x, y, c === o ? "." : o);
    SON.jouer(c === o ? "retire" : "ajout");
  }
  J.s = t; majCreateur();
}
function majCreateur() {
  dessinerEtat();
  clearTimeout(J.timer); J.res = null;
  J.info.className = "bq-info"; J.info.textContent = "…";
  J.timer = setTimeout(function () { if (J && J.ecran === "createur") verifier(); }, 120);
}
/* l'indicateur : le solveur cherche le chemin le plus court (au plus 60 000 positions, pour rester rapide sur la tablette) */
function verifier() {
  var r = resoudre(J.s, 60000);
  J.res = r;
  var t, cls;
  if (r.erreur === "phoque") { t = "Place le phoque."; cls = "attente"; }
  else if (r.erreur === "poisson") { t = "Ajoute au moins un poisson."; cls = "attente"; }
  else if (r.erreur === "ours") { t = "Le phoque est trop près de l'ours : éloigne-le."; cls = "impossible"; }
  else if (r.coups) { t = "Niveau faisable en " + r.coups + " coup" + (r.coups > 1 ? "s" : "") + "."; cls = "faisable"; }
  else if (r.impossible) { t = "Niveau impossible : le phoque ne peut pas manger tous les poissons."; cls = "impossible"; }
  else { t = "Trop compliqué pour vérifier. Essaie-le !"; cls = "attente"; }
  if (J.inacc && J.inacc.length && J.s.x >= 0) t += " Cases hachurées : le phoque ne peut pas y aller.";
  J.info.className = "bq-info " + cls; J.info.textContent = t;
  return r;
}
function enregistrer() {
  var r = J.res || verifier();
  if (r.erreur || r.impossible) { J.info.className = "bq-info impossible"; if (r.impossible) J.info.textContent = "Ce niveau est impossible : change-le avant de le garder."; SON.jouer("rate"); return; }
  var l = perso(), carte = ecrire(J.s), lv = J.lv;
  if (lv) l.forEach(function (x) { if (x.id === lv.id) { x.carte = carte; x.ok = false; } });
  else {
    if (l.length >= MAX_PERSO) { J.info.className = "bq-info impossible"; J.info.textContent = "Six niveaux au plus : supprimes-en un."; return; }
    var k = 1, noms = l.map(function (x) { return x.nom; });
    while (noms.indexOf("Mon niveau " + k) >= 0) k++;
    lv = { id: "n" + Date.now().toString(36), nom: "Mon niveau " + k, carte: carte, ok: false };
    l.push(lv); J.lv = lv;
  }
  ecrireJSON(clePerso(CTX.profil), l);
  SON.jouer("mange");
  J.info.className = "bq-info faisable"; J.info.textContent = "Niveau gardé : « " + lv.nom + " ».";
}
function essayer() {
  var r = J.res || verifier();
  if (r.erreur) { SON.jouer("rate"); return; }
  var lv = J.lv, carte = ecrire(J.s);
  partie({ titre: lv ? lv.nom : "Mon niveau (essai)", consigne: "Fais manger tous les poissons au phoque.", carte: carte, cartes: "AGDLF", limite: null, perso: lv && lv.carte.join() === carte.join() ? lv.id : null },
    { label: "Retour au créateur", fn: function () { createur(lv, carte); } });
}

/* ------------------------------------------------------------ Les traces du phoque (lot 13) */
var REGARDS = ["vers le haut", "vers la droite", "vers le bas", "vers la gauche"];
var CAUSES = { virage: "après un virage", rebond: "sur un rebond", f1: "dans la fonction F1", objet: "avec la glace ou la caisse", avancer: "en comptant les pas", regard: "sur le regard final" };
function cleTraces(pid) { return "tortue:traces:" + pid; }
function statsTraces(pid) { var t = lireJSON(cleTraces(pid || CTX.profil), {}); if (!t.p) t.p = {}; if (!t.err) t.err = {}; return t; }
function palierOuvert(i) { return i === 0 || CTX.test || ((statsTraces().p[i] || {}).ok || 0) >= OBJECTIF_TRACES; }
/* résumé pour la Zone parent */
function resumeTraces(pid) {
  var t = statsTraces(pid), ok = 0, essais = 0, pal = 0, k, err = [];
  for (k in t.p) { ok += t.p[k].ok || 0; essais += t.p[k].essais || 0; }
  /* palier atteint : le plus haut palier ouvert */
  for (pal = 1; pal < PALIERS.length && ((t.p[pal] || {}).ok || 0) >= OBJECTIF_TRACES; pal++);
  for (k in t.err) if (t.err[k]) err.push([k, t.err[k]]);
  err.sort(function (a, b) { return b[1] - a[1]; });
  return { ok: ok, essais: essais, palier: pal, erreurs: err.map(function (e) { return { cause: e[0], libelle: CAUSES[e[0]] || e[0], nb: e[1] }; }) };
}
function flecheSVG(d) { return '<svg class="ic" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><g transform="rotate(' + d * 90 + ' 24 24)"><path d="M24 5 L41 23 H30 V43 H18 V23 H7 Z" fill="currentColor"/></g></svg>'; }
/* une partie = une série de SERIE programmes, puis un bilan */
function traces(i, serie) {
  arreter();
  serie = serie || { n: 1, ok: 0, debloque: false };
  var P = PALIERS[i], t = genererTrace(i), consigne = "Touche les cases où passe le phoque, dans l'ordre. " + P.aide;
  var lireB = CTX.dire ? btn("bq-ibtn", "Lire la consigne", icone("lire"), function () { CTX.dire(consigne); }, { id: "bq-lire" }) : null;
  var r = cadre("Traces " + (i + 1) + " : " + P.titre + " (" + serie.n + " sur " + SERIE + ")", consigne, { label: "Retour aux niveaux", fn: menu }, lireB ? [lireB] : []);
  J = { ecran: "traces", pal: i, P: P, t: t, s0: lire(t.carte), trace: [], regard: null, verdict: null, court: false, timer: null, liste: derouler(t.prog, t.f1), serie: serie };
  J.s = J.s0;
  r.classList.add("partie"); r.classList.add("traces");
  var corps = el("div", { class: "bq-corps" });
  var pl = el("div", { class: "bq-plateau", id: "bq-plateau" });
  J.svg = plateauSVG(); pl.appendChild(J.svg);
  J.svg.addEventListener("click", toucherTrace);
  J.msg = el("div", { class: "bq-msg", id: "bq-msg" }); pl.appendChild(J.msg);
  corps.appendChild(pl);
  var pan = el("div", { class: "bq-panneau" });
  J.progs = el("div", { class: "bq-progs" });
  pan.appendChild(J.progs);
  J.astuce = el("div", { class: "bq-astuce", id: "bq-astuce", role: "status" });
  pan.appendChild(J.astuce);
  if (P.regard) {
    var lr = el("div", { class: "bq-regard-l", id: "bq-regards" });
    lr.appendChild(el("span", { class: "lbl" }, "À la fin, il regarde :"));
    [0, 1, 2, 3].forEach(function (d) {
      lr.appendChild(btn("bq-rbtn", "Le phoque regarde " + REGARDS[d], flecheSVG(d), function () {
        if (J.court || J.verdict) return;
        J.regard = J.regard === d ? null : d; SON.jouer("tourne"); majTrace();
      }, { "data-regard": d, "aria-pressed": "false" }));
    });
    pan.appendChild(lr);
  }
  J.ctrl = el("div", { class: "bq-ctrl" });
  pan.appendChild(J.ctrl);
  corps.appendChild(pan);
  r.appendChild(corps);
  J.plateau = pl; J.panneau = pan;
  J.mise = miseEnPage;
  dessinerEtat(); lignesProg(); boutonsSaisie(); majTrace();
  miseEnPage();
  if (CTX.direAuto) CTX.direAuto(consigne);
}
/* le programme à lire (cartes non modifiables) */
function lignesProg() {
  J.progs.innerHTML = "";
  function ligne(row, liste) {
    var r = el("div", { class: "bq-rangee lecture " + row, "data-row": row, role: "group", "aria-label": row === "f1" ? "F1" : "Le programme" });
    r.appendChild(el("span", { class: "bq-etiq", "aria-hidden": "true" }, row === "f1" ? "F1" : icone("go")));
    liste.forEach(function (a, k) {
      var c = CARTES[a];
      r.appendChild(el("div", { class: "bq-carte", "data-i": k, "data-a": a, role: "img", "aria-label": c.nom, style: "background:" + c.coul }, icone(a)));
    });
    return r;
  }
  J.progs.appendChild(ligne("main", J.t.prog));
  if (J.t.f1.length) J.progs.appendChild(ligne("f1", J.t.f1));
  ajusterCartes();
}
function boutonsSaisie() {
  J.ctrl.innerHTML = "";
  J.ctrl.appendChild(btn("bq-cbtn", "Enlever la dernière trace", icone("gomme") + "<span>Gomme</span>", function () {
    if (J.court || J.verdict || !J.trace.length) return;
    J.trace.pop(); SON.jouer("retire"); astuce(""); majTrace();
  }, { id: "bq-annuler" }));
  J.ctrl.appendChild(btn("bq-cbtn", "Vérifier", icone("coche") + "<span>Vérifier</span>", verifierTrace, { id: "bq-verifier" }));
}
function astuce(t, cls) { J.astuce.className = "bq-astuce" + (cls ? " " + cls : ""); J.astuce.textContent = t; }
function toucherTrace(ev) {
  if (J.court || J.verdict) return;
  var b = J.svg.getBoundingClientRect(), x = Math.floor((ev.clientX - b.left) / b.width * N), y = Math.floor((ev.clientY - b.top) / b.height * N);
  if (x < 0 || y < 0 || x >= N || y >= N) return;
  var der = J.trace.length ? J.trace[J.trace.length - 1] : [J.s0.x, J.s0.y], c = case_(J.s0.g, x, y);
  if (J.trace.length && x === der[0] && y === der[1]) { J.trace.pop(); SON.jouer("retire"); astuce(""); majTrace(); return; }
  var deja = (x === J.s0.x && y === J.s0.y) || J.trace.some(function (q) { return q[0] === x && q[1] === y; });
  var refus = deja ? "Le phoque ne repasse jamais par la même case."
    : Math.abs(x - der[0]) + Math.abs(y - der[1]) !== 1 ? "Le phoque avance d'une case à la fois : touche une case à côté de la dernière trace."
    : c === "R" || c === "E" ? "Le phoque ne peut pas aller sur un rocher."
    : J.trace.length >= 16 ? "Ça fait beaucoup de traces : vérifie ton chemin." : "";
  if (refus) { astuce(refus, "again"); SON.jouer("boing"); return; }
  J.trace.push([x, y]); SON.jouer("pas"); astuce(""); majTrace();
}
function centre(c) { return [c[0] * 100 + 50, c[1] * 100 + 50]; }
function dirEntre(a, b) { for (var d = 0; d < 4; d++) if (b[0] - a[0] === DX[d] && b[1] - a[1] === DY[d]) return d; return 0; }
/* traces de pattes numérotées, flèche du regard final ; après la vérification : juste en vert, faux en rouge, vrai chemin en pointillés verts */
function majTrace() {
  var tr = "", nu = "", prec = [J.s0.x, J.s0.y], v = J.verdict;
  J.trace.forEach(function (c, k) {
    var p = centre(c), cls = v && v.k != null ? (k < v.k ? " juste" : " faux") : "";
    tr += '<g class="bq-pas' + cls + '" data-n="' + (k + 1) + '" transform="translate(' + p[0] + "," + p[1] + ") rotate(" + dirEntre(prec, c) * 90 + ')">' +
      '<ellipse cx="-12" cy="12" rx="9" ry="14" fill="#7FB2D6"/><ellipse cx="12" cy="-10" rx="9" ry="14" fill="#7FB2D6"/></g>';
    nu += '<g class="bq-num' + cls + '" transform="translate(' + (c[0] * 100 + 22) + "," + (c[1] * 100 + 24) + ')"><circle r="17" fill="#2F6FED"/>' +
      '<text y="7" text-anchor="middle" font-size="20" font-weight="700" fill="#FFFFFF" font-family="Andika,Verdana,sans-serif">' + (k + 1) + "</text></g>";
    prec = c;
  });
  if (v && v.k != null) {
    var pts = [centre([J.s0.x, J.s0.y])].concat(J.t.chemin.map(centre)).map(function (p) { return p.join(","); }).join(" ");
    tr += '<polyline class="bq-vrai" points="' + pts + '" fill="none" stroke="#1E8E50" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="2 22" opacity=".9"/>';
  }
  function fleche(c, d, coul, cls) {
    var p = centre(c);
    return '<g class="' + cls + '" transform="translate(' + p[0] + "," + p[1] + ") rotate(" + d * 90 + ')"><path d="M0 -48 L16 -28 H-16 Z" fill="' + coul + '" stroke="#FFFFFF" stroke-width="3"/></g>';
  }
  var fin = J.trace.length ? J.trace[J.trace.length - 1] : null;
  if (J.P.regard && J.regard != null && fin) nu += fleche(fin, J.regard, v ? (v.regardOk ? "#1E8E50" : "#D63B3B") : "#2F6FED", "bq-regard");
  if (v && J.P.regard && !v.regardOk) nu += fleche(J.t.chemin[J.t.chemin.length - 1], J.t.d, "#1E8E50", "bq-regard vrai");
  J.svg.querySelector(".traces").innerHTML = tr;
  J.svg.querySelector(".numeros").innerHTML = nu;
  Array.prototype.forEach.call(document.querySelectorAll("#bq-regards .bq-rbtn"), function (b) {
    b.setAttribute("aria-pressed", +b.getAttribute("data-regard") === J.regard ? "true" : "false"); b.disabled = J.court || !!J.verdict;
  });
  var vb = document.getElementById("bq-verifier"), gb = document.getElementById("bq-annuler");
  if (vb) vb.disabled = J.court || !!J.verdict || !J.trace.length || (J.P.regard && J.regard == null);
  if (gb) gb.disabled = J.court || !!J.verdict || !J.trace.length;
}
function verifierTrace() {
  if (J.court || J.verdict || !J.trace.length) return;
  if (J.P.regard && J.regard == null) { astuce("Montre d'abord où regarde le phoque à la fin.", "again"); return; }
  J.verdict = { attente: true };
  astuce("Regarde le phoque…");
  rejouerTrace(conclure);
}
/* le phoque joue le programme, carte par carte */
function rejouerTrace(fin) {
  arreter();
  Array.prototype.forEach.call(J.progs.querySelectorAll(".a-revoir"), function (c) { c.classList.remove("a-revoir"); });
  J.s = J.s0; dessinerEtat();
  J.court = true; majTrace();
  J.exe = { liste: J.liste, k: 0 };
  (function boucle() {
    if (!J || !J.court || J.ecran !== "traces") return;
    var e = J.exe, x = e.liste[e.k];
    if (!x) { J.court = false; J.exe = null; surligner(); J.timer = setTimeout(fin, 250); return; }
    e.k++; surligner();
    var avant = J.s, r = pas(J.s, x.a);
    J.s = r.s; animer(avant, r.ev);
    J.timer = setTimeout(boucle, PAS_MS);
  })();
}
function conclure() {
  if (!J || J.ecran !== "traces") return;
  var v = J.t.chemin, m = J.trace, k = 0, et = J.t.etapes, seg = [], avant, cause;
  while (k < v.length && k < m.length && v[k][0] === m[k][0] && v[k][1] === m[k][1]) k++;
  var cheminOk = k === v.length && k === m.length, regardOk = !J.P.regard || J.regard === J.t.d, ok = cheminOk && regardOk;
  /* les cartes à relire : celles jouées entre la dernière case juste et la première fausse (ou après le dernier pas, pour le regard) */
  if (!ok) {
    var depuis = cheminOk ? v.length : k;
    et.forEach(function (e, n) { avant = n ? et[n - 1].m : 0; if (avant === depuis) seg.push(e); });
    if (!seg.length) seg = et.filter(function (e) { return e.a === "G" || e.a === "D"; }).slice(-1);
    cause = !cheminOk ? (seg.some(function (e) { return e.j >= 0; }) ? "f1" : seg.some(function (e) { return e.t === "bump"; }) ? "rebond"
      : seg.some(function (e) { return e.a === "L" || e.t === "pousse"; }) ? "objet" : seg.some(function (e) { return e.a === "G" || e.a === "D"; }) ? "virage" : "avancer") : "regard";
  }
  J.verdict = { k: cheminOk ? m.length : k, ok: ok, cheminOk: cheminOk, regardOk: regardOk, cause: cause || null,
    revoir: seg.map(function (e) { return [e.i, e.j]; }) };
  entourer();
  /* statistiques par profil (Zone parent) */
  var st = statsTraces(), cle = J.pal + 1, p = st.p[cle] || { ok: 0, essais: 0 }, debloque = false, se = J.serie;
  p.essais++; if (ok) { p.ok++; debloque = p.ok === OBJECTIF_TRACES; se.ok++; }
  if (debloque) se.debloque = true;
  p.date = new Date().toISOString().slice(0, 10);
  st.p[cle] = p; if (cause) st.err[cause] = (st.err[cause] || 0) + 1;
  ecrireJSON(cleTraces(CTX.profil), st);
  majTrace();
  J.ctrl.innerHTML = "";
  var txt;
  if (ok) {
    txt = "Bravo ! C'est exactement le chemin du phoque." + (debloque ? (J.pal + 1 < PALIERS.length ? " Nouveau palier débloqué !" : " Dernier palier réussi !")
      : p.ok < OBJECTIF_TRACES ? " Encore " + (OBJECTIF_TRACES - p.ok) + " pour finir ce palier." : "");
    astuce(txt, "good"); SON.jouer("victoire"); confettis();
    if (CTX.dire) CTX.dire("Bravo ! C'est exactement le chemin du phoque !");
  } else {
    if (!cheminOk && k < v.length && k < m.length) txt = "Ton chemin s'écarte du vrai à la trace " + (k + 1) + ".";
    else if (!cheminOk && k === m.length) txt = "Il manque des traces : le phoque va plus loin.";
    else if (!cheminOk) txt = "Le phoque s'arrête à la trace " + v.length + " : il y en a en trop.";
    else txt = "Le chemin est juste ! Mais à la fin, le phoque regarde " + REGARDS[J.t.d] + ".";
    txt += (cheminOk ? "" : " Le vrai chemin est en vert.") + " Relis les cartes entourées en rouge.";
    astuce(txt, "again"); SON.jouer("rate");
    J.ctrl.appendChild(btn("bq-cbtn", "Revoir le phoque", icone("pas") + "<span>Revoir</span>", function () {
      if (J.court) return;
      rejouerTrace(entourer);
    }, { id: "bq-revoir" }));
  }
  if (se.n < SERIE) J.ctrl.appendChild(btn("bq-cbtn vert", "Programme suivant", icone("plus") + "<span>Suivant</span>", function () {
    traces(J.pal, { n: se.n + 1, ok: se.ok, debloque: se.debloque });
  }, { id: "bq-suivant" }));
  else J.ctrl.appendChild(btn("bq-cbtn vert", "Terminer la partie", icone("coche") + "<span>Terminer</span>", bilanSerie, { id: "bq-fin" }));
}
/* fin de la série : bilan, puis palier suivant, rejouer ou retour au menu */
function bilanSerie() {
  if (!J || J.ecran !== "traces" || J.court) return;
  var se = J.serie, i = J.pal, dernier = i + 1 >= PALIERS.length, suivantOuvert = !dernier && palierOuvert(i + 1), bts = [];
  var html = se.ok === SERIE ? "Parfait ! " : se.ok ? "Bien joué ! " : "Courage ! ";
  html += se.ok + " chemin" + (se.ok > 1 ? "s" : "") + " juste" + (se.ok > 1 ? "s" : "") + " sur " + SERIE + ".";
  if (se.debloque && dernier) html += '<span class="bq-detail">Tu as fini toutes les traces du phoque ! Bravo !</span>';
  else if (se.debloque) html += '<span class="bq-detail">Le palier ' + (i + 2) + " est ouvert.</span>";
  else if (!palierOuvert(i + 1) && !dernier) html += '<span class="bq-detail">Encore ' + (OBJECTIF_TRACES - ((statsTraces().p[i + 1] || {}).ok || 0)) + " chemin(s) juste(s) pour ouvrir le palier " + (i + 2) + ".</span>";
  J.ctrl.innerHTML = "";
  if (suivantOuvert) bts.push(btn("btn primary", "Palier suivant", "Palier suivant", function () { traces(i + 1); }, { id: "bq-palier" }));
  bts.push(btn("btn" + (suivantOuvert ? "" : " primary"), "Rejouer ce palier", "Rejouer", function () { traces(i); }, { id: "bq-rejouer-serie" }));
  bts.push(btn("btn", "Retour aux niveaux", "Retour", menu, { id: "bq-menu" }));
  if (se.ok === SERIE || (se.debloque && dernier)) { SON.jouer("victoire"); confettis(); }
  if (CTX.dire) CTX.dire((se.debloque && dernier) ? "Tu as fini toutes les traces du phoque ! Bravo !" : se.ok + " chemins justes sur " + SERIE + ".");
  message(se.ok ? "good" : "again", html, bts);
}
/* entoure en rouge les cartes à relire */
function entourer() {
  if (!J || J.ecran !== "traces" || !J.verdict || !J.verdict.revoir) return;
  J.verdict.revoir.forEach(function (q) {
    var c = J.progs.querySelector('.bq-rangee.main .bq-carte[data-i="' + q[0] + '"]'); if (c) c.classList.add("a-revoir");
    if (q[1] >= 0) { var f = J.progs.querySelector('.bq-rangee.f1 .bq-carte[data-i="' + q[1] + '"]'); if (f) f.classList.add("a-revoir"); }
  });
}

/* ------------------------------------------------------------ styles (injectés une fois) */
function injecterStyle() {
  if (document.getElementById("bq-style")) return;
  var css = [
    "body.jeu{overflow:hidden;overscroll-behavior:none}",
    "body.jeu .wrap{max-width:none;padding:0}",
    "body.jeu .next{display:none!important}",
    ".bq{height:100vh;height:var(--hjeu,100vh);display:flex;flex-direction:column;gap:8px;padding:8px;overflow:hidden;-webkit-user-select:none;user-select:none;--bqc:64px}",
    ".bq button{touch-action:manipulation;transition:transform .08s,box-shadow .08s}",
    ".bq button:active:not(:disabled){transform:scale(.93)}",
    ".bq button:disabled{opacity:.38}",
    ".bq .ic{width:1.6em;height:1.6em;display:block}",
    ".bq-top{display:flex;align-items:center;gap:8px;flex:0 0 auto}",
    ".bq-titre{flex:1;min-width:0}",
    ".bq-titre h1{font-size:1.05rem;margin:0;line-height:1.2}",
    ".bq-titre p{font-size:.78rem;margin:.1rem 0 0;color:var(--muted);line-height:1.25}",
    ".bq-ibtn{width:64px;height:64px;flex:0 0 64px;border-radius:18px;background:var(--card);box-shadow:0 3px 0 var(--line);color:var(--ink);display:flex;align-items:center;justify-content:center}",
    ".bq-ibtn .ic{width:36px;height:36px}",
    ".bq-corps{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;gap:10px}",
    ".bq.paysage .bq-corps{flex-direction:row;align-items:stretch}",
    ".bq-plateau{position:relative;flex:0 0 auto}",
    ".bq-svg{display:block;width:100%;height:100%}",
    ".bq-panneau{flex:1;min-height:0;min-width:0;width:100%;display:flex;flex-direction:column;gap:8px}",
    ".bq-ent{transition:transform .32s ease;transform-origin:0 0;transform-box:view-box}",
    ".bq-ent.vite{transition:transform .11s ease-out}",
    ".bq-ent .in{transition:transform .35s ease,opacity .35s ease;transform-origin:0 0}",
    ".bq-ent.mange .in{transform:scale(1.6);opacity:0}",
    ".bq-ent.fond .in{transform:scale(.2);opacity:0}",
    ".bq-ent.gronde .in{animation:bqgr .5s ease-in-out 2}",
    "@keyframes bqgr{50%{transform:scale(1.25)}}",
    ".bq-ent.plonge .in{transition:transform .5s ease-in,opacity .5s ease-in;transform:scale(.15) rotate(200deg);opacity:0}",
    ".bq-plouf{animation:bqray .7s ease-out forwards}",
    ".bq-fretille{animation:bqfr 1.6s ease-in-out infinite}",
    "@keyframes bqfr{50%{transform:translateY(-4px) rotate(-4deg)}}",
    ".bq-rayon{animation:bqray .45s ease-out forwards}",
    "@keyframes bqray{0%{opacity:0}20%{opacity:1}100%{opacity:0}}",
    ".bq-progs{flex:1;min-height:0;overflow:hidden;display:flex;flex-direction:column;gap:6px}",
    ".bq-rangee{display:flex;flex-wrap:wrap;align-items:center;align-content:flex-start;row-gap:6px;background:#FFFFFF;border-radius:18px;padding:6px;box-shadow:0 3px 0 var(--line);min-height:calc(var(--bqc) + 12px)}",
    ".bq-rangee.f1{background:#E6F6EC;box-shadow:0 3px 0 #BFE3CC}",
    ".bq-etiq{width:calc(var(--bqc) * .62);height:var(--bqc);display:flex;align-items:center;justify-content:center;font-weight:700;color:#1E8E50;font-size:.85rem}",
    ".bq-etiq .ic{width:70%;height:auto;color:#1E8E50}",
    ".bq-rangee.main .bq-etiq .ic path{fill:#1E8E50}",
    ".bq-carte{width:var(--bqc);height:var(--bqc);border-radius:14px;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 0 rgba(0,0,0,.22);padding:0}",
    ".bq-carte .ic{width:66%;height:66%}",
    ".bq-carte.en-cours{outline:5px solid #FFC400;outline-offset:1px;transform:scale(1.08)}",
    ".bq-gap{width:calc(var(--bqc) * .36);height:var(--bqc);border-radius:8px;background:transparent;position:relative;padding:0}",
    ".bq-gap.actif::after{content:'';position:absolute;left:50%;top:8%;bottom:8%;width:7px;margin-left:-3.5px;border-radius:4px;background:var(--primary);animation:bqcl 1s steps(2) infinite}",
    "@keyframes bqcl{50%{opacity:.25}}",
    ".bq-compte{flex:0 0 auto;text-align:right;font-size:.8rem;font-weight:700;color:var(--muted);margin-top:-4px}",
    ".bq-compte.plein{color:#D63B3B}",
    ".bq-dock{display:flex;gap:8px;flex:0 0 auto}",
    ".bq-dcarte{flex:1 1 0;min-width:0;min-height:72px;border-radius:16px;color:#FFFFFF;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-weight:700;font-size:.72rem;padding:4px}",
    ".bq-dcarte .ic{width:34px;height:34px}",
    ".bq-ctrl{display:flex;gap:8px;flex:0 0 auto}",
    ".bq-cbtn{flex:1 1 0;min-height:72px;border-radius:18px;display:flex;align-items:center;justify-content:center;gap:8px;font-weight:700;font-size:1rem;background:var(--card);color:var(--ink);box-shadow:0 4px 0 var(--line)}",
    ".bq-cbtn .ic{width:36px;height:36px}",
    "#bq-go{flex:1.5 1 0;background:#1E8E50;color:#FFFFFF;box-shadow:0 4px 0 #146B3B;font-size:1.3rem}",
    "#bq-bug{background:#D63B3B;color:#FFFFFF;box-shadow:0 4px 0 #A12626}",
    "#bq-essayer{background:#1E8E50;color:#FFFFFF;box-shadow:0 4px 0 #146B3B}",
    ".bq-cbtn.arme{background:#D63B3B;color:#FFFFFF}",
    ".bq.court .bq-carte,.bq.court .bq-gap{pointer-events:none}",
    ".bq-msg{position:absolute;left:4%;right:4%;bottom:3%;z-index:5;pointer-events:none}",
    ".bq-msg .feedback{margin:0;pointer-events:auto;box-shadow:0 6px 18px rgba(31,42,68,.25);font-size:.95rem}",
    ".bq-msg .btn{display:inline-block;width:auto;margin:.5rem .5rem 0 0;min-height:56px}",
    ".bq-et{display:flex;gap:4px;margin:.3rem 0}",
    ".bq-et .et{width:34px;height:34px}",
    ".bq-detail{display:block;font-weight:400;font-size:.85rem}",
    ".bq-confettis{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:4}",
    ".bq-confettis i{position:absolute;top:-6%;width:14px;height:20px;border-radius:3px;opacity:0;animation:bqk0 1.9s ease-in forwards}",
    ".bq-confettis i.k1{animation-name:bqk1;width:12px;height:12px;border-radius:50%}",
    ".bq-confettis i.k2{animation-name:bqk2}",
    "@keyframes bqk0{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:0;transform:translate(40px,105%) rotate(540deg)}}",
    "@keyframes bqk1{0%{opacity:1;transform:translate(0,0)}100%{opacity:0;transform:translate(-50px,110%)}}",
    "@keyframes bqk2{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:0;transform:translate(10px,100%) rotate(-400deg)}}",
    ".bq-confettis{height:100%}",
    ".bq-confettis i{will-change:transform,opacity}",
    ".bq-menu{flex:1;min-height:0;overflow:hidden;display:flex;flex-direction:column;gap:8px}",
    ".bq-h2{font-size:.85rem;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);margin:.4rem 0 0}",
    ".bq-niveaux{display:grid;grid-template-columns:repeat(6,1fr);gap:10px}",
    ".bq-tuile{background:var(--card);border-radius:18px;box-shadow:0 4px 0 var(--line);min-height:120px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:6px 4px}",
    ".bq-tuile .num{font-size:1.6rem;font-weight:700;color:var(--primary);line-height:1}",
    ".bq-tuile .nom{font-size:.66rem;font-weight:700;line-height:1.15;text-align:center;min-height:2.3em}",
    ".bq-tuile .etoiles{display:flex;gap:2px}",
    ".bq-tuile .et{width:22px;height:22px}",
    ".bq-tuile .cad{color:var(--muted)}",
    ".bq-tuile{position:relative}",
    ".bq-badge{position:absolute;top:6px;right:6px;background:#1E8E50;color:#FFFFFF;font-size:.62rem;font-weight:700;line-height:1;padding:4px 6px;border-radius:8px}",
    ".bq-tuile.ferme .bq-badge{background:#9DB8A8}",
    ".bq-badge-ours{position:absolute;top:4px;left:4px;width:32px;height:32px;border-radius:50%;background:#D7ECF8;box-shadow:0 0 0 2px #9CCBE8;display:flex;align-items:center;justify-content:center}",
    ".bq-badge-ours .ic{width:28px;height:28px}",
    ".bq-tuile.ferme .bq-badge-ours{opacity:.45}",
    ".bq-tuile.ok{background:#E3F6EA;box-shadow:0 4px 0 #A9DDBE}",
    ".bq-tuile.ferme .num{color:var(--muted)}",
    ".bq-perso{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}",
    ".bq.paysage .bq-perso{grid-template-columns:repeat(3,1fr)}",
    ".bq-ptuile{display:flex;gap:6px;align-items:stretch}",
    ".bq-pjouer{flex:1;min-width:0;min-height:64px;border-radius:16px;background:var(--card);box-shadow:0 4px 0 var(--line);display:flex;align-items:center;gap:8px;padding:4px 10px;font-weight:700;font-size:.85rem;text-align:left}",
    ".bq-pjouer .ic{width:40px;height:40px;flex:0 0 40px}",
    ".bq-pjouer .ic.ok{color:var(--ok)}",
    ".bq-pbtn{width:56px;min-height:64px;border-radius:16px;background:var(--card);box-shadow:0 4px 0 var(--line);color:var(--muted);display:flex;align-items:center;justify-content:center;font-size:.7rem;font-weight:700}",
    ".bq-pbtn .ic{width:28px;height:28px}",
    ".bq-pbtn.arme{background:#D63B3B;color:#FFFFFF}",
    ".bq-mascotte{display:block;width:150px;margin:auto auto 0;pointer-events:none}",
    ".bq-creer{min-height:64px;border-radius:16px;background:#E6F6EC;color:#1E8E50;box-shadow:0 4px 0 #BFE3CC;display:flex;align-items:center;justify-content:center;gap:8px;font-weight:700}",
    ".bq-creer .ic{width:30px;height:30px}",
    ".bq-palette{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;flex:0 0 auto}",
    ".bq-outil{min-height:72px;border-radius:16px;background:var(--card);box-shadow:0 4px 0 var(--line);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-weight:700;font-size:.75rem;color:var(--ink)}",
    ".bq-outil .ic{width:40px;height:40px}",
    ".bq-outil[aria-pressed=true]{background:#EEF3FF;box-shadow:0 0 0 4px var(--primary)}",
    ".bq-info{flex:1;min-height:56px;border-radius:16px;padding:.6rem .8rem;font-weight:700;background:#F3F3F3;color:var(--muted);display:flex;align-items:center}",
    ".bq-info.faisable{background:var(--okbg);color:var(--ok)}",
    ".bq-info.impossible{background:var(--softbg);color:var(--soft)}",
    ".createur .bq-svg{cursor:pointer}",
    ".bq-paliers .bq-tuile{min-height:96px}",
    ".bq-pts{display:flex;gap:5px;margin-top:3px;min-height:22px;align-items:center}",
    ".bq-pts i{width:14px;height:14px;border-radius:50%;background:#E9DFCB;display:block}",
    ".bq-pts i.on{background:#F4B400}",
    ".bq-pts .et{width:22px;height:22px}",
    ".bq-rangee.lecture{column-gap:8px;padding-left:4px}",
    ".bq-carte.a-revoir{outline:5px solid #D63B3B;outline-offset:2px}",
    ".bq-astuce{flex:0 0 auto;min-height:1.35em;font-size:.95rem;font-weight:700;color:var(--muted);line-height:1.3}",
    ".bq-astuce.good{color:var(--ok)}",
    ".bq-astuce.again{color:#C0392B}",
    ".bq-regard-l{display:flex;gap:8px;align-items:center;flex:0 0 auto}",
    ".bq-regard-l .lbl{font-weight:700;font-size:.85rem;color:var(--muted);flex:0 0 5.6em;line-height:1.2}",
    ".bq-rbtn{flex:1 1 0;min-width:0;min-height:64px;border-radius:16px;background:var(--card);box-shadow:0 4px 0 var(--line);color:var(--ink);display:flex;align-items:center;justify-content:center}",
    ".bq-rbtn .ic{width:36px;height:36px}",
    ".bq-rbtn[aria-pressed=true]{background:#2F6FED;color:#FFFFFF;box-shadow:0 4px 0 #1D4FB8}",
    "#bq-verifier,.bq-cbtn.vert{background:#1E8E50;color:#FFFFFF;box-shadow:0 4px 0 #146B3B}",
    ".bq-pas ellipse{transition:fill .3s}",
    ".bq-pas.juste ellipse{fill:#46C084}",
    ".bq-pas.faux ellipse{fill:#F28B7D}",
    ".bq-num.juste circle{fill:#1E8E50}",
    ".bq-num.faux circle{fill:#D63B3B}",
    ".traces .bq-svg{cursor:pointer}",
    "@media (prefers-reduced-motion:reduce){.bq-ent,.bq-ent .in{transition:none}}"
  ].join("\n");
  var st = document.createElement("style"); st.id = "bq-style"; st.textContent = css;
  document.head.appendChild(st);
}

window.BANQUISE = {
  MOTEUR: MOTEUR, NIVEAUX: NIVEAUX, ouvrir: ouvrir, fermer: function () { if (J) fermer(); },
  reussis: reussis, prochain: prochain, perso: perso, cleProg: cleProg, clePerso: clePerso,
  TRACES: TRACES, cleTraces: cleTraces, resumeTraces: function (pid) { return resumeTraces(pid); },
  etat: function () {
    if (!J) return null;
    var e = { ecran: J.ecran, s: J.s ? ecrire(J.s) : null, prog: J.prog, f1: J.f1, fini: J.fini, court: J.court, k: J.exe ? J.exe.k : 0, res: J.res || null };
    if (J.ecran === "traces") { e.pal = J.pal; e.serie = J.serie; e.prog = J.t.prog; e.f1 = J.t.f1; e.carte = J.t.carte; e.vrai = J.t.chemin; e.dvrai = J.t.d; e.trace = J.trace; e.regard = J.regard; e.verdict = J.verdict; }
    return e;
  }
};
})();
