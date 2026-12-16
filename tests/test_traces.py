"""Test du mode « Les traces du phoque » (lot 13, tortue.js), au format tablette Android.

Usage : python3 tests/test_traces.py http://localhost:8765/ MOT_DE_PASSE [dossier_captures]
Prérequis : node ; une copie jetable avec les 3 leçons d'exemple publiées (comme test_app.py).
Vérifie :
- le générateur (300 programmes par palier, sous Node) : programme rejoué par le moteur, phoque qui ne repasse jamais
  par la même case, au moins 3 pas, pas de virages inutiles (gauche puis droite, trois virages de suite), règles de
  chaque palier (départ vers le haut au palier 1, dernier coup = un pas aux paliers 1 et 2, 1 ou 2 rebonds au palier 4,
  F1 au palier 5, glace fondue et caisse poussée au palier 6 sans deux lasers de suite, aucun rebond ailleurs),
  tirage reproductible avec une graine ;
- menu : 6 paliers, palier 1 ouvert, les autres fermés ; 3 réussites ouvrent le palier suivant ;
- saisie : case trop loin, case déjà tracée et rocher refusés avec une explication ; toucher la dernière trace ou la gomme l'enlève ;
- vérification : rejeu animé, trace juste (verdict, pattes vertes), trace fausse (première trace fausse, vrai chemin en vert,
  cartes à relire entourées, cause comptée), bouton Revoir ; regard final obligatoire à partir du palier 3, regard faux ;
- profil test : les 6 paliers ouverts et jouables, rangée F1 au palier 5 ;
- Zone parent : résumé des traces et erreurs, remise à zéro ;
- aucun défilement ni débordement, en portrait et en paysage ; aucune erreur JavaScript.
"""
import json
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

URL, PW = sys.argv[1], sys.argv[2]
SHOTS = Path(sys.argv[3]) if len(sys.argv) > 3 else None
ROOT = Path(__file__).resolve().parent.parent
fails = []


def check(cond, msg):
    print(("  ok   " if cond else "  FAIL ") + msg)
    if not cond:
        fails.append(msg)


def shot(p, n):
    if SHOTS:
        SHOTS.mkdir(exist_ok=True)
        p.screenshot(path=str(SHOTS / n))


print("== Générateur (300 programmes par palier)")
GEN = r"""
var B = require(process.argv[1]), T = B.TRACES, M = B.MOTEUR, out = [];
T.PALIERS.forEach(function (P, i) {
  var o = { palier: i + 1, nb: 0, nul: 0, rejoue: 0, revisite: 0, court: 0, inutile: 0, nord: 0, finA: 0, rebonds: [], f1: 0, fonte: 0, pousse: 0, laserVide: 0, pasMax: 0, cartesMax: 0 };
  for (var k = 0; k < 300; k++) {
    var t = T.generer(i, 1000 * i + k);
    if (!t) { o.nul++; continue; }
    o.nb++;
    var r = T.suivre(t.carte, t.prog, t.f1), s0 = M.lire(t.carte), l = M.derouler(t.prog, t.f1);
    if (JSON.stringify(r.chemin) === JSON.stringify(t.chemin) && r.d === t.d) o.rejoue++;
    if (!r.ok) o.revisite++;
    if (r.chemin.length < 3) o.court++;
    for (var q = 1; q < l.length; q++) {
      var a = l[q - 1].a, b = l[q].a;
      if ((a === "G" && b === "D") || (a === "D" && b === "G") || (q > 1 && a !== "A" && a === b && b === l[q - 2].a)) { o.inutile++; break; }
    }
    if (s0.d === 0) o.nord++;
    var der = r.etapes[r.etapes.length - 1];
    if (der.t === "pas" || der.t === "pousse") o.finA++;
    o.rebonds.push(r.etapes.filter(function (e) { return e.t === "bump"; }).length);
    if (t.prog.indexOf("F") >= 0 && t.f1.length) o.f1++;
    if (r.etapes.some(function (e) { return e.fond; })) o.fonte++;
    if (r.etapes.some(function (e) { return e.t === "pousse"; })) o.pousse++;
    if (r.etapes.some(function (e) { return e.t === "laser" && !e.fond; })) o.laserVide++;
    o.pasMax = Math.max(o.pasMax, r.chemin.length); o.cartesMax = Math.max(o.cartesMax, t.prog.length + t.f1.length);
  }
  out.push(o);
});
var a = T.generer(3, 77), b = T.generer(3, 77);
console.log(JSON.stringify({ paliers: out, meme: JSON.stringify(a.carte) + a.prog.join("") === JSON.stringify(b.carte) + b.prog.join("") }));
"""
G = json.loads(subprocess.run(["node", "-e", GEN, str(ROOT / "tortue.js")], capture_output=True, text=True, check=True).stdout)
for o in G["paliers"]:
    n, pal = o["nb"], o["palier"]
    check(o["nul"] == 0 and n == 300, f"palier {pal} : 300 programmes produits ({o['nul']} échecs)")
    check(o["rejoue"] == n and o["revisite"] == 0 and o["court"] == 0, f"palier {pal} : chemin = moteur, jamais deux fois la même case, au moins 3 pas")
    check(o["inutile"] == 0, f"palier {pal} : aucun virage inutile")
    check(o["laserVide"] == 0, f"palier {pal} : aucun laser dans le vide")
    reb = o["rebonds"]
    if pal == 4:
        check(min(reb) >= 1 and max(reb) <= 2, f"palier 4 : 1 ou 2 rebonds ({min(reb)} à {max(reb)})")
    else:
        check(max(reb) == 0, f"palier {pal} : aucun rebond")
    if pal == 1:
        check(o["nord"] == n, "palier 1 : départ vers le haut")
    if pal in (1, 2):
        check(o["finA"] == n, f"palier {pal} : le dernier coup est un pas (pas de regard demandé)")
    if pal == 5:
        check(o["f1"] == n, "palier 5 : F1 dans chaque programme")
    if pal == 6:
        check(o["fonte"] == n and o["pousse"] == n, "palier 6 : glace fondue et caisse poussée dans chaque programme")
    check(o["cartesMax"] <= 12 and o["pasMax"] <= 12, f"palier {pal} : au plus 12 cartes et 12 pas ({o['cartesMax']} cartes, {o['pasMax']} pas)")
check(G["meme"], "même graine, même programme")

ANDROID_UA = "Mozilla/5.0 (Linux; Android 10; SM-T510) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"

with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required"])
    ctx = br.new_context(viewport={"width": 800, "height": 1280}, device_scale_factor=1, has_touch=True, user_agent=ANDROID_UA)
    p = ctx.new_page()
    errs = []
    p.on("pageerror", lambda e: errs.append(str(e)))
    p.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)

    def etat():
        return p.evaluate("window.BANQUISE.etat()")

    def parent():
        p.wait_for_selector("#btn-parent")
        b = p.locator("#btn-parent").bounding_box()
        p.mouse.move(b["x"] + 10, b["y"] + 10); p.mouse.down(); p.wait_for_timeout(2100); p.mouse.up()
        p.wait_for_selector("#carte-jeux")

    def accueil():
        p.click("#next-btn"); p.wait_for_selector(".theme-tile", timeout=20000)

    def sans_debordement(nom):
        d = p.evaluate("""() => { const de = document.documentElement, r = document.getElementById('banquise').getBoundingClientRect();
          const hors = [...document.querySelectorAll('#banquise button')].filter(b => { const q = b.getBoundingClientRect();
            return q.width && (q.right > innerWidth + 1 || q.bottom > innerHeight + 1 || q.left < -1 || q.top < -1); }).length;
          const progs = document.querySelector('.bq-progs'); const deb = progs ? progs.scrollHeight > progs.clientHeight + 1 : false;
          return { sh: de.scrollHeight, sw: de.scrollWidth, w: innerWidth, h: innerHeight, bas: r.bottom, hors: hors, cartes: deb }; }""")
        check(d["sh"] <= d["h"] and d["sw"] <= d["w"] and d["bas"] <= d["h"] + 1 and d["hors"] == 0 and not d["cartes"],
              f"{nom} : aucun défilement ni bouton hors écran ({d})")

    def case(x, y, attente=120):
        b = p.locator(".bq-svg").bounding_box()
        p.mouse.click(b["x"] + (x + 0.5) * b["width"] / 8, b["y"] + (y + 0.5) * b["height"] / 8)
        p.wait_for_timeout(attente)

    def tracer(chemin):
        for c in chemin:
            case(c[0], c[1], 60)

    def verifier():
        p.click("#bq-verifier")
        p.wait_for_function("window.BANQUISE.etat().verdict && window.BANQUISE.etat().verdict.k != null && !window.BANQUISE.etat().court", timeout=30000)
        p.wait_for_timeout(200)
        return etat()["verdict"]

    def stats():
        return p.evaluate("JSON.parse(localStorage.getItem('tortue:traces:enfant') || 'null')")

    def jouer_juste():
        e = etat()
        tracer(e["vrai"])
        if e["dvrai"] is not None and p.locator("#bq-regards").count():
            p.click(f"#bq-regards [data-regard='{e['dvrai']}']")
        return verifier()

    print("== Accès au mode")
    p.goto(URL); p.wait_for_selector("#mdp"); p.fill("#mdp", PW); p.click("#btn-ouvrir"); p.wait_for_selector(".theme-tile", timeout=20000)
    parent(); p.click("#btn-jeu-banquise")
    check(p.locator("#jeux-traces").count() == 0 or "pas encore" in p.inner_text("#jeux-traces"), "Zone parent : traces pas encore jouées")
    accueil()
    p.click("#btn-banquise"); p.wait_for_selector(".bq-paliers")
    check(p.locator(".bq-tuile[data-palier]").count() == 6, "6 paliers dans le menu")
    check(not p.locator("[data-palier='1']").is_disabled() and p.locator("[data-palier='2']").is_disabled(), "palier 1 ouvert, palier 2 fermé")
    sans_debordement("menu avec les traces (portrait)")
    shot(p, "t1_menu.png")

    print("== Palier 1 : saisie")
    p.click("[data-palier='1']"); p.wait_for_selector("#bq-verifier")
    e = etat()
    check(e["ecran"] == "traces" and e["pal"] == 0, "écran des traces, palier 1")
    check("dans l'ordre" in p.inner_text("#bq-consigne"), "consigne affichée")
    check(p.locator("#bq-verifier").is_disabled() and p.locator("#bq-annuler").is_disabled(), "Vérifier et Gomme grisés sans trace")
    check(p.locator(".bq-rangee.main .bq-carte").count() == len(e["prog"]), f"programme affiché ({''.join(e['prog'])})")
    check(p.locator("#bq-regards").count() == 0, "palier 1 : pas de regard demandé")
    s0 = next((x, y) for y, l in enumerate(e["carte"]) for x, c in enumerate(l) if c in "^>v<")
    loin = ((s0[0] + 3) % 8, (s0[1] + 3) % 8)
    case(*loin)
    check("une case à la fois" in p.inner_text("#bq-astuce") and not etat()["trace"], f"case trop loin refusée : {p.inner_text('#bq-astuce')}")
    v1 = e["vrai"][0]
    case(*v1)
    check(etat()["trace"] == [list(v1)], "première trace posée")
    check(p.locator(".bq-pas").count() == 1 and p.locator(".bq-num").count() == 1, "patte numérotée dessinée")
    case(*s0)
    check("même case" in p.inner_text("#bq-astuce"), "case de départ refusée (déjà occupée)")
    case(*v1)
    check(etat()["trace"] == [], "toucher la dernière trace l'enlève")
    case(*v1); p.click("#bq-annuler"); p.wait_for_timeout(100)
    check(etat()["trace"] == [], "la gomme enlève la dernière trace")

    print("== Palier 1 : trace juste")
    tracer(e["vrai"])
    sans_debordement("palier 1, trace posée (portrait)")
    shot(p, "t2_saisie.png")
    v = verifier()
    check(v["ok"] and v["cheminOk"], f"trace juste reconnue ({v})")
    check(p.locator(".bq-pas.juste").count() == len(e["vrai"]) and p.locator(".bq-pas.faux").count() == 0, "pattes en vert")
    check("Bravo" in p.inner_text("#bq-astuce"), "message de réussite")
    st = stats()
    check(st and st["p"]["1"]["ok"] == 1 and st["p"]["1"]["essais"] == 1, f"statistiques enregistrées ({st})")
    check(p.locator("#bq-palier").count() == 0 and p.locator("#bq-suivant").count() == 1, "bouton Programme suivant (palier pas encore fini)")
    shot(p, "t3_juste.png")

    print("== Palier 1 : trace fausse")
    p.click("#bq-suivant"); p.wait_for_selector("#bq-verifier")
    e = etat()
    vr = e["vrai"]
    s0 = next((x, y) for y, l in enumerate(e["carte"]) for x, c in enumerate(l) if c in "^>v<")
    tracer(vr[:1])
    # une case voisine de la première trace, hors du vrai chemin, sur la banquise et pas la case de départ
    voisins = [(vr[0][0] + dx, vr[0][1] + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))]
    faux = next(c for c in voisins if 0 <= c[0] < 8 and 0 <= c[1] < 8 and c != s0 and list(c) not in vr and e["carte"][c[1]][c[0]] == ".")
    case(*faux)
    v = verifier()
    check(not v["ok"] and v["k"] == 1, f"première trace fausse : la 2e ({v})")
    check(p.locator(".bq-pas.juste").count() == 1 and p.locator(".bq-pas.faux").count() == 1, "1 patte verte, 1 rouge")
    check(p.locator(".bq-vrai").count() == 1, "vrai chemin dessiné en vert")
    check(p.locator(".bq-carte.a-revoir").count() >= 1, f"cartes à relire entourées ({p.locator('.bq-carte.a-revoir').count()})")
    check("trace 2" in p.inner_text("#bq-astuce"), f"message : {p.inner_text('#bq-astuce')}")
    st = stats()
    check(st["p"]["1"]["essais"] == 2 and st["p"]["1"]["ok"] == 1 and sum(st["err"].values()) == 1, f"erreur comptée ({st['err']})")
    shot(p, "t4_faux.png")
    nb_revoir = p.locator(".bq-carte.a-revoir").count()
    p.click("#bq-revoir")
    p.wait_for_function("window.BANQUISE.etat().court", timeout=3000)
    p.wait_for_function("!window.BANQUISE.etat().court", timeout=30000); p.wait_for_timeout(400)
    check(p.locator(".bq-carte.a-revoir").count() == nb_revoir and p.locator(".bq-vrai").count() == 1, "Revoir : cartes entourées et vrai chemin remis")
    check(stats()["p"]["1"]["essais"] == 2, "Revoir ne compte pas un nouvel essai")

    print("== Fin de partie (série de 3) et déblocage du palier 2")
    p.click("#bq-suivant"); p.wait_for_selector("#bq-verifier")
    check("(3 sur 3)" in p.inner_text(".bq-titre h1"), f"3e programme de la série ({p.inner_text('.bq-titre h1')})")
    jouer_juste()
    check(p.locator("#bq-suivant").count() == 0 and p.locator("#bq-fin").count() == 1, "3e programme : bouton Terminer à la place de Suivant")
    p.click("#bq-fin"); p.wait_for_selector("#bq-rejouer-serie")
    t = p.inner_text("#bq-msg")
    check("2 chemins justes sur 3" in t and "Encore 1" in t and p.locator("#bq-palier").count() == 0, f"bilan de série : {t}")
    check(p.locator("#bq-menu").count() == 1, "bilan : bouton Retour")
    shot(p, "t3b_bilan.png")
    p.click("#bq-rejouer-serie"); p.wait_for_selector("#bq-verifier")
    check("(1 sur 3)" in p.inner_text(".bq-titre h1"), "Rejouer : nouvelle série")
    v = jouer_juste()
    check(v["ok"] and "Nouveau palier" in p.inner_text("#bq-astuce"), "3e réussite : palier suivant débloqué")
    for _ in range(2):
        p.click("#bq-suivant"); p.wait_for_selector("#bq-verifier"); jouer_juste()
    p.click("#bq-fin"); p.wait_for_selector("#bq-rejouer-serie")
    t = p.inner_text("#bq-msg")
    check("3 chemins justes sur 3" in t and "palier 2 est ouvert" in t and p.locator("#bq-palier").count() == 1, f"bilan : {t}")
    p.click("#bq-palier"); p.wait_for_selector("#bq-verifier")
    check(etat()["pal"] == 1, "palier 2 ouvert depuis le bouton")
    p.click("#bq-retour"); p.wait_for_selector(".bq-paliers")
    check(not p.locator("[data-palier='2']").is_disabled() and p.locator("[data-palier='3']").is_disabled(), "menu : palier 2 ouvert, palier 3 fermé")
    check(p.locator("[data-palier='1'].ok").count() == 1 and p.locator("[data-palier='1'] .bq-pts i.on").count() == 3, "palier 1 marqué fini (3 points)")

    print("== Profil test : les 6 paliers")
    p.click("#bq-retour"); p.wait_for_selector(".theme-tile")
    parent(); p.click("[data-profil=test]"); p.wait_for_selector("#carte-jeux"); p.click("#btn-jeu-banquise"); accueil()
    p.click("#btn-banquise"); p.wait_for_selector(".bq-paliers")
    check(p.locator(".bq-tuile[data-palier]:disabled").count() == 0, "profil test : 6 paliers ouverts")
    for pal in range(1, 7):
        p.click(f"[data-palier='{pal}']"); p.wait_for_selector("#bq-verifier")
        e = etat()
        regard = p.locator("#bq-regards").count() == 1
        check(regard == (pal >= 3), f"palier {pal} : regard final {'demandé' if pal >= 3 else 'non demandé'}")
        if pal == 5:
            check(p.locator(".bq-rangee.f1 .bq-carte").count() == len(e["f1"]) > 0, f"palier 5 : rangée F1 affichée ({''.join(e['f1'])})")
        if pal == 4:
            check(any(c == "R" for l in e["carte"] for c in l), "palier 4 : rochers sur la banquise")
        if pal == 6:
            check(any(c == "G" for l in e["carte"] for c in l) and any(c == "C" for l in e["carte"] for c in l), "palier 6 : glace et caisse")
        tracer(e["vrai"])
        if regard:
            check(p.locator("#bq-verifier").is_disabled(), f"palier {pal} : Vérifier grisé tant que le regard n'est pas choisi")
            p.click(f"#bq-regards [data-regard='{e['dvrai']}']")
            check(p.locator(".bq-regard").count() == 1, "flèche du regard dessinée")
        sans_debordement(f"palier {pal}, trace posée (portrait)")
        shot(p, f"t5_palier{pal}.png")
        v = verifier()
        check(v["ok"], f"palier {pal} : trace juste reconnue ({''.join(e['prog'])} {''.join(e['f1'])})")
        p.click("#bq-retour"); p.wait_for_selector(".bq-paliers")

    print("== Regard faux (palier 3)")
    p.click("[data-palier='3']"); p.wait_for_selector("#bq-verifier")
    e = etat(); tracer(e["vrai"])
    p.click(f"#bq-regards [data-regard='{(e['dvrai'] + 2) % 4}']")
    v = verifier()
    check(not v["ok"] and v["cheminOk"] and not v["regardOk"] and v["cause"] == "regard", f"regard faux détecté ({v})")
    check("Le chemin est juste" in p.inner_text("#bq-astuce") and p.locator(".bq-regard.vrai").count() == 1, "message et vrai regard en vert")
    check(p.locator(".bq-carte.a-revoir").count() >= 1, "cartes à relire entourées pour le regard")

    print("== Dernier palier : une vraie fin")
    p.click("#bq-retour"); p.wait_for_selector(".bq-paliers")
    p.click("[data-palier='6']"); p.wait_for_selector("#bq-verifier")
    for n in range(3):
        if n:
            p.click("#bq-suivant"); p.wait_for_selector("#bq-verifier")
        jouer_juste()
    p.click("#bq-fin"); p.wait_for_selector("#bq-rejouer-serie")
    t = p.inner_text("#bq-msg")
    check("toutes les traces" in t and p.locator("#bq-palier").count() == 0, f"palier 6 : fin de toutes les traces ({t})")
    sans_debordement("bilan du palier 6 (portrait)")
    shot(p, "t5b_fin.png")
    p.click("#bq-menu"); p.wait_for_selector(".bq-paliers")
    p.click("[data-palier='3']"); p.wait_for_selector("#bq-verifier")
    e = etat(); tracer(e["vrai"]); p.click(f"#bq-regards [data-regard='{(e['dvrai'] + 2) % 4}']"); verifier()

    print("== Paysage (1280 × 800)")
    p.set_viewport_size({"width": 1280, "height": 800}); p.wait_for_timeout(300)
    sans_debordement("traces, verdict (paysage)")
    shot(p, "t6_paysage.png")
    p.click("#bq-retour"); p.wait_for_selector(".bq-paliers")
    sans_debordement("menu avec les traces (paysage)")
    p.click("[data-palier='5']"); p.wait_for_selector("#bq-verifier")
    sans_debordement("palier 5 (paysage)")
    p.set_viewport_size({"width": 800, "height": 1280}); p.wait_for_timeout(300)
    p.click("#bq-retour"); p.wait_for_selector(".bq-paliers")
    p.click("#bq-retour"); p.wait_for_selector(".theme-tile")

    print("== Zone parent")
    parent(); p.click("[data-profil=enfant]"); p.wait_for_selector("#carte-jeux")
    t = p.inner_text("#jeux-traces")
    check("palier 2 atteint" in t and "5 programmes lus sans erreur sur 6" in t and "Erreurs surtout" in t, f"résumé : {t}")
    p.click("#btn-jeu-raz"); p.wait_for_timeout(200)
    check(stats() is None and "pas encore" in p.inner_text("#jeux-traces"), "remise à zéro : traces effacées")

    errs = [e for e in errs if "favicon" not in e]
    check(not errs, f"aucune erreur JS/console {errs[:5]}")
    br.close()

print("\nRÉSULTAT :", "PASS" if not fails else f"{len(fails)} ÉCHEC(S)")
sys.exit(1 if fails else 0)
