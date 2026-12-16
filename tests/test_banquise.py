"""Test du jeu « Le phoque sur la banquise » (lot 12), au format tablette Android.

Usage : python3 tests/test_banquise.py http://localhost:8765/ MOT_DE_PASSE [dossier_captures]
Prérequis : node (solveur) ; une copie jetable avec les 3 leçons d'exemple publiées (comme test_app.py).
Vérifie :
- les 12 niveaux avec le solveur (tests/banquise_solveur.js) : chemin le plus court = opt annoncé ; niveaux 9 et 10 :
  programme le plus court avec F1 = opt, limite de cartes >= opt et < chemin sans F1 (F1 obligatoire) ; niveaux avec ours :
  l'ours impose un détour ; niveaux 9 et 10 : plus aucune case libre inaccessible (eau libre) ;
- règles : le laser passe au-dessus de l'eau, la caisse ne va pas dans l'eau, l'ours voit les 8 cases autour de lui ;
- réglage parent (désactivé par défaut, par profil), rubrique Jeux sur l'accueil ;
- séquenceur : curseur d'insertion, suppression d'une carte, limite de cartes, F1 interdite dans F1 ;
- GO, pas à pas avec surlignage (y compris dans F1), rebond, échec, BUG qui garde les cartes, victoire et étoiles ;
- badges F1 et ours sur les tuiles ; l'ours qui voit le phoque fait perdre la partie ;
- les 12 niveaux joués dans l'interface avec la solution du solveur, déblocage progressif, profil test tout ouvert ;
- créateur : indicateur (phoque, poisson, faisable, impossible), sauvegarde, essai, niveau perso réussi, suppression ;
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


print("== Solveur : les 12 niveaux")
SOL = json.loads(subprocess.run(["node", str(ROOT / "tests" / "banquise_solveur.js")], capture_output=True, text=True, check=True).stdout)
NB = 12
check(len(SOL) == NB, f"{NB} niveaux")
for n in SOL:
    if n["limite"]:
        check(n["f1opt"] == n["opt"] and n["opt"] <= n["limite"] < n["bfs"] and "F" in n["main"],
              f"niveau {n['num']} : F1 obligatoire (avec F1 : {n['f1opt']} cartes, limite {n['limite']}, sans F1 : {n['bfs']})")
    else:
        check(n["bfs"] == n["opt"], f"niveau {n['num']} « {n['titre']} » : faisable en {n['bfs']} coups (annoncé {n['opt']})")
    check(n["rejoue"], f"niveau {n['num']} : la solution rejouée gagne")
check(all(10 <= n["bfs"] <= 15 for n in SOL[5:8]), "niveaux 6 à 8 : 10 à 15 coups")
for n in SOL:
    if n["ours"]:
        check(n["sansOurs"] and n["bfs"] > n["sansOurs"], f"niveau {n['num']} : l'ours impose un détour ({n['sansOurs']} coups sans sa zone, {n['bfs']} avec)")
check([n["num"] for n in SOL if n["ours"]] == [6, 7, 8, 11, 12], "ours aux niveaux 6, 7, 8, 11 et 12")

print("== Règles du moteur (eau, ours)")
REGLES = r"""
var M = require(process.argv[1]).MOTEUR, out = {};
function joue(c, p) { var s = M.lire(c), ev = []; p.split("").forEach(function (a) { var r = M.pas(s, a); s = r.s; ev.push(r.ev); }); return { s: M.ecrire(s), ev: ev, perdu: !!s.perdu }; }
var vide = ["........", "........", "........", "........", "........", "........", "........"];
out.laserEau = joue([">EEG...."].concat(vide), "L").s[0];
out.eauBloque = joue([">E......"].concat(vide), "A").ev[0].t;
out.caisseEau = joue([">CE....."].concat(vide), "A").ev[0].t;
out.laserOurs = joue([">.O.G..."].concat(vide), "L").s[0];
out.diag = joue([">.......", "..O....."].concat(vide.slice(1)), "A").perdu;
out.loin = joue([">.......", "...O...."].concat(vide.slice(1)), "A").perdu;
out.tourne = joue(["^.......", ".O......"].concat(vide.slice(1)), "DDGG").perdu;
out.depart = M.resoudre([">.......", ".O.....P"].concat(vide.slice(1))).erreur || null;
console.log(JSON.stringify(out));
"""
R = json.loads(subprocess.run(["node", "-e", REGLES, str(ROOT / "tortue.js")], capture_output=True, text=True, check=True).stdout)
check(R["laserEau"] == ">EE.....", f"le laser passe au-dessus de l'eau et fait fondre la glace ({R['laserEau']})")
check(R["eauBloque"] == "bump" and R["caisseEau"] == "bump", "l'eau bloque le phoque et la caisse")
check(R["laserOurs"] == ">.O.G...", "l'ours arrête le laser")
check(R["diag"] is True and R["loin"] is False, "l'ours voit en diagonale, pas à 2 cases")
check(R["tourne"] is False, "tourner sur place près de l'ours ne fait pas perdre")
check(R["depart"] == "ours", "phoque posé dans la zone de l'ours : signalé par le solveur")

def inaccessibles(carte):
    g = [list(r) for r in carte]
    sx, sy = next((x, y) for y in range(8) for x in range(8) if g[y][x] in "^>v<")
    vu, pile = {(sx, sy)}, [(sx, sy)]
    while pile:
        x, y = pile.pop()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            X, Y = x + dx, y + dy
            if 0 <= X < 8 and 0 <= Y < 8 and (X, Y) not in vu and g[Y][X] in ".GPC":
                vu.add((X, Y)); pile.append((X, Y))
    return [(x, y) for y in range(8) for x in range(8) if g[y][x] == "." and (x, y) not in vu]

NIV = json.loads(subprocess.run(["node", "-e", "console.log(JSON.stringify(require(process.argv[1]).NIVEAUX))", str(ROOT / "tortue.js")], capture_output=True, text=True, check=True).stdout)
for k, n in enumerate(NIV, 1):
    check(not inaccessibles(n["carte"]), f"niveau {k} : aucune case libre inaccessible (eau libre à la place)")
check(all("E" in "".join(NIV[k - 1]["carte"]) for k in (3, 9, 10)), "eau libre aux niveaux 3, 9 et 10")
RI = json.loads(subprocess.run(["node", "-e", "var M=require(process.argv[1]).MOTEUR;console.log(JSON.stringify(M.inaccessibles(M.lire(process.argv[2].split(',')))))",
                                str(ROOT / "tortue.js"), ".R......,R.......,.>G.....,........,RRRRRRRR,........,........,........"], capture_output=True, text=True, check=True).stdout)
check(len(RI) == 25 and [0, 0] in RI and [1, 2] not in RI, f"moteur : cases inaccessibles (coin fermé, rangées sous le mur ; glace franchissable) : {len(RI)}")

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
          return { sh: de.scrollHeight, sw: de.scrollWidth, w: innerWidth, h: innerHeight, bas: r.bottom, hors: hors }; }""")
        check(d["sh"] <= d["h"] and d["sw"] <= d["w"] and d["bas"] <= d["h"] + 1 and d["hors"] == 0,
              f"{nom} : aucun défilement ni bouton hors écran ({d})")

    def poser(cartes, row="main"):
        if row == "f1":
            p.click(".bq-rangee.f1 .bq-gap[data-pos='0']")
        for c in cartes:
            p.click(f".bq-dock [data-carte={c}]")

    def attendre_fin(timeout=40000):
        p.wait_for_function("window.BANQUISE.etat() && window.BANQUISE.etat().fini && !window.BANQUISE.etat().court", timeout=timeout)
        p.wait_for_timeout(500)
        return etat()["fini"]

    print("== Accueil et réglage parent")
    p.goto(URL); p.wait_for_selector("#mdp"); p.fill("#mdp", PW); p.click("#btn-ouvrir"); p.wait_for_selector(".theme-tile", timeout=20000)
    check(p.locator("#btn-banquise").count() == 0, "jeu masqué par défaut")
    parent()
    check(p.get_attribute("#btn-jeu-banquise", "aria-pressed") == "false", "réglage désactivé par défaut")
    p.click("#btn-jeu-banquise")
    check(p.get_attribute("#btn-jeu-banquise", "aria-pressed") == "true", "réglage activé (profil Enfant)")
    check(f"0 niveau réussi sur {NB}" in p.inner_text("#jeux-etat"), f"état du jeu dans la Zone parent ({p.inner_text('#jeux-etat')})")
    accueil()
    rub = [t.strip() for t in p.locator("h2.matiere").all_inner_texts()]
    check(rub and rub[-1] == "Jeux", f"rubrique Jeux en fin d'accueil ({rub})")
    check(f"Niveau 1 sur {NB}" in p.inner_text("#btn-banquise"), f"tuile : niveau 1 sur {NB}")
    shot(p, "b1_accueil.png")

    print("== Menu du jeu")
    p.click("#btn-banquise"); p.wait_for_selector("#banquise .bq-niveaux")
    check(p.evaluate("document.body.classList.contains('jeu')"), "plein écran du jeu")
    check(p.locator(".bq-tuile[data-niveau]").count() == NB, f"{NB} niveaux")
    f1 = p.eval_on_selector_all(".bq-tuile:has(.bq-badge)", "els => els.map(e => +e.dataset.niveau)")
    ou = p.eval_on_selector_all(".bq-tuile:has(.bq-badge-ours)", "els => els.map(e => +e.dataset.niveau)")
    check(f1 == [9, 10, 11, 12] and ou == [6, 7, 8, 11, 12], f"badges F1 {f1} et ours {ou}")
    check(p.locator(".bq-tuile[data-niveau='2']").is_disabled(), "niveau 2 fermé tant que le 1 n'est pas réussi")
    sans_debordement("menu")
    shot(p, "b2_menu.png")

    print("== Niveau 1 : séquenceur, échec, BUG, pas à pas, victoire")
    p.click(".bq-tuile[data-niveau='1']"); p.wait_for_selector("#bq-dock")
    dock = p.eval_on_selector_all(".bq-dock [data-carte]", "els => els.map(e => e.dataset.carte).join('')")
    check(dock == "AGD", f"cartes du niveau 1 : {dock}")
    depart = etat()["s"]
    poser("AAD")
    p.click(".bq-rangee.main .bq-gap[data-pos='0']"); poser("G")
    check("".join(etat()["prog"]) == "GAAD", f"curseur d'insertion : carte ajoutée en tête ({''.join(etat()['prog'])})")
    p.click(".bq-rangee.main .bq-carte[data-i='0']")
    p.click(".bq-rangee.main .bq-carte[data-i='2']")
    check("".join(etat()["prog"]) == "AA", f"une carte touchée est enlevée ({''.join(etat()['prog'])})")
    p.click("#bq-go")
    check(attendre_fin() == "rate", "programme trop court : échec")
    p.wait_for_selector(".bq-msg .feedback.again")
    check("Il reste un poisson" in p.inner_text(".bq-msg") and p.locator(".bq-msg .phoque").count() == 1, "message d'échec avec le phoque")
    shot(p, "b3_echec.png")
    p.click("#bq-bug"); p.wait_for_timeout(300)
    e = etat()
    check(e["s"] == depart and "".join(e["prog"]) == "AA" and p.locator(".bq-msg .feedback").count() == 0, "BUG : phoque au départ, cartes gardées")
    p.click(".bq-rangee.main .bq-gap[data-pos='2']"); poser("A")
    p.click("#bq-pas"); p.wait_for_timeout(500)
    e = etat()
    check(e["k"] == 1 and e["s"] != depart and p.locator(".bq-rangee.main .bq-carte[data-i='0'].en-cours").count() == 1, "pas à pas : 1 instruction, carte surlignée")
    p.click("#bq-pas"); p.wait_for_timeout(500); p.click("#bq-pas")
    check(attendre_fin() == "gagne", "3 pas : victoire")
    p.wait_for_selector(".bq-msg .feedback.good")
    check(p.locator(".bq-msg .feedback.good .et").count() == 3 and p.locator(".bq-msg .phoque").count() == 1, "victoire : 3 étoiles et le phoque")
    prog = p.evaluate("JSON.parse(localStorage.getItem('tortue:enfant'))")
    check(prog and prog["ok"]["1"]["etoiles"] == 3 and prog["ok"]["1"]["cartes"] == 3, f"progression enregistrée ({prog})")
    check(p.locator("#bq-go").is_disabled(), "GO inactif après la victoire")
    shot(p, "b4_victoire.png")

    print("== Rebond contre la glace (niveau 3, profil test plus loin)")
    p.click("#bq-suivant"); p.wait_for_selector("#bq-dock")
    check("Niveau 2" in p.inner_text(".bq-titre h1"), "niveau suivant")
    p.evaluate("localStorage.setItem('tortue:enfant', JSON.stringify({ok:{'1':{etoiles:3,cartes:3},'2':{etoiles:3,cartes:6}}}))")
    p.click("#bq-retour"); p.wait_for_selector(".bq-niveaux")
    check(not p.locator(".bq-tuile[data-niveau='3']").is_disabled(), "niveau 3 ouvert après le 2")
    p.click(".bq-tuile[data-niveau='3']"); p.wait_for_selector("#bq-dock")
    poser("AA"); p.click("#bq-go"); attendre_fin()
    check(etat()["s"][3] == "..>G..P.", f"le phoque rebondit sur la glace et reste devant ({etat()['s'][3]})")
    p.click("#bq-bug"); p.wait_for_timeout(200)
    p.click(".bq-rangee.main .bq-carte[data-i='1']"); poser("L"); p.wait_for_timeout(100)
    p.click("#bq-go"); attendre_fin()
    check(etat()["s"][3] == "..>...P.", f"laser : la glace a fondu ({etat()['s'][3]})")
    p.click("#bq-retour"); p.wait_for_selector(".bq-niveaux")

    print("== Les 12 niveaux, joués avec la solution du solveur")
    p.evaluate("localStorage.removeItem('tortue:enfant')")
    p.click("#bq-retour"); p.wait_for_selector(".theme-tile"); p.click("#btn-banquise"); p.wait_for_selector(".bq-niveaux")
    for n in SOL:
        tuile = f".bq-tuile[data-niveau='{n['num']}']"
        check(not p.locator(tuile).is_disabled(), f"niveau {n['num']} ouvert")
        p.click(tuile); p.wait_for_selector("#bq-dock")
        dock = p.eval_on_selector_all(".bq-dock [data-carte]", "els => els.map(e => e.dataset.carte).join('')")
        check(dock == n["cartes"], f"niveau {n['num']} : cartes {dock}")
        if n["num"] == 6:
            check(p.locator(".bq-svg .zones rect").count() == 3, "zone rouge de l'ours dessinée (3 cases sur la banquise)")
            poser("AAAA"); p.click("#bq-go")
            check(attendre_fin() == "ours", "le phoque passe près de l'ours : partie perdue")
            p.wait_for_selector(".bq-msg .feedback.again", timeout=5000)
            check("L'ours a vu le phoque" in p.inner_text(".bq-msg") and p.locator(".bq-ent.plonge").count() == 1 and p.locator(".bq-ent.gronde").count() == 1,
                  "l'ours grogne, le phoque plonge, message")
            shot(p, "b8_ours.png")
            p.click("#bq-bug"); p.wait_for_timeout(300)
            check(etat()["fini"] is False and "".join(etat()["prog"]) == "AAAA", "BUG après l'ours : départ, cartes gardées")
            for _ in range(4):
                p.click(".bq-rangee.main .bq-carte[data-i='0']")
        poser(n["main"])
        if n["f1"]:
            poser(n["f1"], "f1")
            check(p.locator(".bq-dock [data-carte=F]").is_disabled(), "F1 interdite dans la rangée F1")
        if n["limite"]:
            reste = n["limite"] - len(n["main"]) - len(n["f1"])
            p.click(f".bq-rangee.main .bq-gap[data-pos='{len(n['main'])}']")
            for _ in range(reste):
                p.click(".bq-dock [data-carte=G]")
            check(p.locator(".bq-dock [data-carte=A]").is_disabled() and "plein" in (p.get_attribute("#bq-compte", "class") or ""),
                  f"niveau {n['num']} : limite de {n['limite']} cartes atteinte ({p.inner_text('#bq-compte')})")
            for _ in range(reste):
                p.click(f".bq-rangee.main .bq-carte[data-i='{len(n['main'])}']")
        sans_debordement(f"niveau {n['num']} (portrait)")
        if n["num"] in (6, 9):
            shot(p, f"b5_niveau{n['num']}.png")
        p.click("#bq-go")
        if n["f1"]:
            p.wait_for_selector(".bq-rangee.f1 .bq-carte.en-cours", timeout=8000)
            check(p.locator(".bq-rangee.main .bq-carte.en-cours").count() == 1, f"niveau {n['num']} : la carte F1 et la carte de F1 sont surlignées")
        res = attendre_fin(60000)
        check(res == "gagne", f"niveau {n['num']} « {n['titre']} » réussi avec {len(n['main']) + len(n['f1'])} cartes")
        p.click("#bq-retour"); p.wait_for_selector(".bq-niveaux")
    prog = p.evaluate("JSON.parse(localStorage.getItem('tortue:enfant'))")
    check(len(prog["ok"]) == NB and all(v["etoiles"] == 3 for v in prog["ok"].values()), f"{NB} niveaux réussis, 3 étoiles chacun")
    sans_debordement("menu complet")

    print("== Créateur de niveau")
    p.click("#bq-creer"); p.wait_for_selector("#bq-palette")
    p.wait_for_timeout(300)

    def case(x, y):
        b = p.locator(".bq-svg").bounding_box()
        p.mouse.click(b["x"] + (x + 0.5) * b["width"] / 8, b["y"] + (y + 0.5) * b["height"] / 8)
        p.wait_for_timeout(250)

    def info():
        return p.inner_text("#bq-info")

    check("Place le phoque" in info(), f"indicateur : {info()}")
    case(1, 1)
    check("au moins un poisson" in info(), f"indicateur : {info()}")
    p.click("[data-outil=P]"); case(4, 1)
    check("faisable en 3 coups" in info(), f"indicateur : {info()}")
    p.click("[data-outil=R]")
    for xy in ((3, 1), (5, 1), (4, 0), (4, 2)):
        case(*xy)
    check("impossible" in info(), f"poisson entouré de rochers : {info()}")
    p.click("#bq-garder"); p.wait_for_timeout(200)
    check("impossible" in info() and not p.evaluate("localStorage.getItem('tortue:custom:enfant')"), "un niveau impossible n'est pas gardé")
    p.click("[data-outil=G]"); case(3, 1)
    check("faisable en 4 coups" in info(), f"glace à la place d'un rocher : {info()}")
    p.click("[data-outil=phoque]"); case(1, 1); case(1, 1); case(1, 1); case(1, 1)
    check(etat()["s"][1][1] == ">", "toucher le phoque le fait tourner (4 fois = retour à l'est)")
    p.click("[data-outil=C]"); case(2, 3); p.click("[data-outil=gomme]"); case(2, 3)
    check(etat()["s"][3][2] == ".", "gomme")
    p.click("[data-outil=R]"); case(1, 0); case(0, 1)
    check(p.locator(".bq-svg .bq-inacc").count() == 1 and "Cases hachurées" in info(), "coin fermé par deux rochers : case hachurée, indice affiché")
    check(etat()["s"][0][0] == ".", "l'indice ne modifie pas le niveau")
    shot(p, "b9_hachures.png")
    p.click("[data-outil=gomme]"); case(1, 0); case(0, 1)
    check(p.locator(".bq-svg .bq-inacc").count() == 0, "passage rouvert : plus de hachures")
    p.click("[data-outil=E]"); case(6, 6)
    check(etat()["s"][6][6] == "E", "eau libre posée")
    p.click("[data-outil=O]"); case(2, 2)
    check("trop près de l'ours" in info(), f"ours à côté du phoque : {info()}")
    p.click("#bq-garder"); p.wait_for_timeout(200)
    check(not p.evaluate("localStorage.getItem('tortue:custom:enfant')"), "phoque dans la zone de l'ours : niveau pas gardé")
    p.click("[data-outil=gomme]"); case(2, 2); case(6, 6)
    sans_debordement("créateur (portrait)")
    shot(p, "b6_createur.png")
    p.click("#bq-garder"); p.wait_for_timeout(200)
    perso = p.evaluate("JSON.parse(localStorage.getItem('tortue:custom:enfant'))")
    check(perso and len(perso) == 1 and perso[0]["nom"] == "Mon niveau 1", f"niveau gardé ({perso and perso[0]['nom']})")
    p.click("#bq-essayer"); p.wait_for_selector("#bq-dock")
    sol = p.evaluate("window.BANQUISE.MOTEUR.resoudre(window.BANQUISE.etat().s).chemin")
    poser(sol); p.click("#bq-go")
    check(attendre_fin() == "gagne", f"niveau perso réussi ({sol})")
    check(p.evaluate("JSON.parse(localStorage.getItem('tortue:custom:enfant'))[0].ok") is True, "niveau perso marqué réussi")
    p.click("#bq-retour"); p.wait_for_selector("#bq-palette")
    check(etat()["ecran"] == "createur" and etat()["s"][1] == ".>.GPR..", f"retour au créateur, niveau intact ({etat()['s'][1]})")
    p.click("#bq-retour"); p.wait_for_selector(".bq-perso")
    check(p.locator(".bq-ptuile.ok").count() == 1, "menu : le niveau perso apparaît, réussi")
    p.click(".bq-ptuile [data-action=supprimer]"); p.click(".bq-ptuile [data-action=supprimer]"); p.wait_for_timeout(200)
    check(p.locator(".bq-ptuile").count() == 0, "suppression en deux appuis")

    print("== Paysage (1280 × 800)")
    p.set_viewport_size({"width": 1280, "height": 800}); p.wait_for_timeout(300)
    sans_debordement("menu (paysage)")
    p.click(".bq-tuile[data-niveau='6']"); p.wait_for_selector("#bq-dock")
    poser(SOL[5]["main"] + "ADGL" * 2); p.wait_for_timeout(200)
    check(p.evaluate("document.getElementById('banquise').classList.contains('paysage')"), "disposition paysage")
    sans_debordement("niveau 6 avec 23 cartes (paysage)")
    shot(p, "b7_paysage.png")
    p.click("#bq-retour"); p.click("#bq-creer"); p.wait_for_selector("#bq-palette")
    sans_debordement("créateur (paysage)")
    p.set_viewport_size({"width": 800, "height": 1280}); p.wait_for_timeout(300)
    p.click("#bq-retour"); p.wait_for_selector(".bq-niveaux")

    print("== Retour à l'accueil, profil test, remise à zéro")
    p.click("#bq-retour"); p.wait_for_selector(".theme-tile")
    check(not p.evaluate("document.body.classList.contains('jeu')"), "accueil : plein écran du jeu quitté")
    check("Tous les niveaux réussis" in p.inner_text("#btn-banquise"), "tuile : tous les niveaux réussis")
    parent()
    check(f"{NB} niveaux réussis sur {NB}" in p.inner_text("#jeux-etat"), f"Zone parent : {p.inner_text('#jeux-etat')}")
    p.click("[data-profil=test]"); p.wait_for_selector("#carte-jeux")
    check(p.get_attribute("#btn-jeu-banquise", "aria-pressed") == "false", "réglage propre au profil test (désactivé)")
    p.click("#btn-jeu-banquise"); accueil()
    p.click("#btn-banquise"); p.wait_for_selector(".bq-niveaux")
    check(p.locator(".bq-tuile:disabled").count() == 0, "profil test : tous les niveaux ouverts")
    p.click("#bq-retour"); p.wait_for_selector(".theme-tile")
    parent(); p.click("[data-profil=enfant]"); p.wait_for_selector("#carte-jeux")
    p.click("#btn-jeu-raz")
    check(p.evaluate("localStorage.getItem('tortue:enfant')") is None and "0 niveau réussi" in p.inner_text("#jeux-etat"), "remise à zéro des niveaux du profil Enfant")
    p.click("#btn-jeu-banquise"); accueil()
    check(p.locator("#btn-banquise").count() == 0, "réglage désactivé : jeu retiré de l'accueil")

    errs = [e for e in errs if "favicon" not in e]
    check(not errs, f"aucune erreur JS/console {errs[:5]}")
    br.close()

print("\nRÉSULTAT :", "PASS" if not fails else f"{len(fails)} ÉCHEC(S)")
sys.exit(1 if fails else 0)
