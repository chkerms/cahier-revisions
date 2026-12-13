/* Vérifie les niveaux du jeu « Le phoque sur la banquise » avec le moteur de tortue.js, et donne une solution par niveau.
   Usage : node tests/banquise_solveur.js  →  JSON sur la sortie standard (utilisé par tests/test_banquise.py).
   Pour les niveaux avec F1 : recherche du programme le plus court (rangée principale + F1, corps de 1 à 6 cartes). */
"use strict";
var B = require("../tortue.js"), M = B.MOTEUR;
function optF1(carte, maxCorps) {
  var s0 = M.lire(carte), best = null, ACT = "AGDL", corps = [""], tous = [];
  for (var L = 1; L <= maxCorps; L++) { var nv = []; corps.forEach(function (c) { for (var k = 0; k < 4; k++) nv.push(c + ACT[k]); }); corps = nv; tous = tous.concat(nv); }
  tous.forEach(function (b) {
    var lim = best ? best.total - b.length : 99;
    if (lim <= 0) return;
    var vus = {}, file = [[s0, ""]], t = 0, fini = false;
    vus[M.cle(s0)] = 1;
    while (t < file.length && !fini) {
      var s = file[t][0], prog = file[t][1]; t++;
      if (prog.length >= lim) break;
      for (var k = 0; k < 5 && !fini; k++) {
        var a = "AGDLF"[k], r = s, ok = false;
        if (a === "F") { for (var i = 0; i < b.length; i++) { r = M.pas(r, b[i]).s; if (r.perdu || M.gagne(r)) { ok = M.gagne(r); break; } } if (r.perdu) continue; }
        else { var q = M.pas(s, a); if (q.ev.t === "bump" || (q.ev.t === "laser" && !q.ev.fond) || q.s.perdu) continue; r = q.s; ok = M.gagne(r); }
        var ck = M.cle(r); if (vus[ck]) continue; vus[ck] = 1;
        var p2 = prog + a;
        if (ok) { if (p2.indexOf("F") >= 0 && (!best || p2.length + b.length < best.total)) best = { total: p2.length + b.length, main: p2, f1: b }; fini = true; }
        else file.push([r, p2]);
      }
    }
  });
  return best;
}
/* rejoue un programme avec le déroulé de l'appli (F appelle F1) : gagne-t-il ? */
function rejouer(carte, main, f1) {
  var s = M.lire(carte), l = M.derouler(main.split(""), f1.split(""));
  for (var i = 0; i < l.length; i++) { s = M.pas(s, l[i].a).s; if (s.perdu) return false; if (M.gagne(s)) return true; }
  return false;
}
var out = B.NIVEAUX.map(function (n, i) {
  var r = M.resoudre(n.carte), o = { num: i + 1, titre: n.titre, opt: n.opt, limite: n.limite || null, cartes: n.cartes, bfs: r.coups || null };
  /* niveau avec ours : chemin le plus court si l'ours était un simple rocher (sa zone ne compterait plus) */
  if (n.ours) { var sans = M.resoudre(n.carte.map(function (l) { return l.replace(/O/g, "R"); })); o.sansOurs = sans.coups || null; }
  o.ours = !!n.ours;
  if (n.limite) {
    var f = optF1(n.carte, 6);
    o.f1opt = f ? f.total : null; o.main = f ? f.main : null; o.f1 = f ? f.f1 : "";
  } else { o.main = r.chemin; o.f1 = ""; }
  o.rejoue = o.main ? rejouer(n.carte, o.main, o.f1) : false;
  return o;
});
console.log(JSON.stringify(out));
