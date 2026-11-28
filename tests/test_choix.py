"""Réponses par boutons (comparer des fractions) et multiplications à trou, au format tablette Android (Chrome headless).

Usage : python3 tests/test_choix.py http://localhost:8765/ MOT_DE_PASSE [id de leçon ...]
Prérequis : copie jetable avec tests/fixtures/essai_choix.json publiée (id par défaut : essai-choix).
On peut aussi passer les id de vraies leçons publiées dans la copie : chaque étape Calculs est jouée en entier.
La bonne réponse est recalculée à partir de ce qui est affiché (fractions, prénoms, nombres), jamais lue dans le code.
"""
import re
import sys
from fractions import Fraction

from playwright.sync_api import sync_playwright

URL, PW = sys.argv[1], sys.argv[2]
IDS = sys.argv[3:] or ["essai-choix"]
fails = []
ANDROID_UA = "Mozilla/5.0 (Linux; Android 10; SM-T510) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"


def check(cond, msg):
    print(("  ok   " if cond else "  FAIL ") + msg)
    if not cond:
        fails.append(msg)


def frac_js(sel):
    return f"""Array.from(document.querySelectorAll({sel!r})).map(e => e.querySelector('.fn') ? [+e.querySelector('.fn').textContent, +e.querySelector('.fd').textContent] : (e.textContent.trim() === '1' ? [1, 1] : null))"""


def attendu_choix(p):
    """Bonne réponse recalculée depuis l'écran : data-choix du bouton attendu."""
    q = p.inner_text(".czone .q")
    boutons = p.eval_on_selector_all(".ops.choix button", "bs => bs.map(b => b.dataset.choix)")
    fq = p.evaluate(f"""Array.from(document.querySelectorAll('.czone .q .frac')).map(e => [+e.querySelector('.fn').textContent, +e.querySelector('.fd').textContent])""")
    if boutons == ["<", "=", ">"]:
        if re.search(r"…\s*1\s*$", q):
            fq = fq + [[1, 1]]
        elif re.search(r"Compare :\s*1\s*…", q):
            fq = [[1, 1]] + fq
        a, b = (Fraction(*x) for x in fq)
        return "<" if a < b else ">" if a > b else "="
    if q.startswith("Quelle fraction"):
        fb = p.evaluate("""Array.from(document.querySelectorAll('.ops.choix button')).map(b => [+b.querySelector('.fn').textContent, +b.querySelector('.fd').textContent])""")
        v = [Fraction(*x) for x in fb]
        k = v.index(max(v) if "grande" in q else min(v))
        return boutons[k]
    # petite histoire : prénom 1 + fraction 1, prénom 2 + fraction 2
    a, b = (Fraction(*x) for x in fq)
    check(q.find(boutons[0]) < q.find(boutons[1]), f"histoire : prénoms dans l'ordre du texte ({boutons})")
    plus = "le plus" in q
    return boutons[0] if (a > b) == plus else boutons[1]


def attendu_pave(q):
    q = q.replace(" ", "").replace(" ", "")
    m = re.search(r"(\d+) = \((\?|\d+) × (\?|\d+)\) \+ (\?|\d+|reste)", q)
    if m:
        n, x, y, r = m.groups()
        if r == "?":
            return str(int(n) - int(x) * int(y))
        dv = int(y) if x == "?" else int(x)
        if r == "reste":
            return str(int(n) // dv)
        return str((int(n) - int(r)) // dv)
    m = re.search(r"(\?|\d+) × (\?|\d+) = (\d+)", q)
    if m:
        a, b, n = m.groups()
        return str(int(n) // int(b if a == "?" else a))
    m = re.search(r"(\d+) = (\?|\d+) × (\?|\d+)", q)
    if m:
        n, a, b = m.groups()
        return str(int(n) // int(b if a == "?" else a))
    return None


with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 800, "height": 1280}, device_scale_factor=1, has_touch=True, user_agent=ANDROID_UA)
    p = ctx.new_page()
    errs = []
    p.on("pageerror", lambda e: errs.append(str(e)))
    p.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    p.goto(URL); p.wait_for_selector("#mdp")
    p.fill("#mdp", PW); p.click("#btn-ouvrir"); p.wait_for_selector(".theme-tile", timeout=20000)

    def deborde():
        return p.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth + 1")

    def ouvrir(lid):
        p.goto(URL); p.wait_for_selector(".theme-tile", timeout=20000)
        for t in p.eval_on_selector_all(".theme-tile", "els => els.map(e => e.dataset.theme)"):
            p.goto(URL); p.wait_for_selector(".theme-tile", timeout=20000)
            p.click(f".theme-tile[data-theme={t}]"); p.wait_for_selector(".lecon-card")
            if p.locator(f".lecon-card[data-id='{lid}']").count():
                p.click(f".lecon-card[data-id='{lid}']"); p.wait_for_selector("[data-step=calculs]")
                return True
        return False

    for lid in IDS:
        print(f"== {lid} : leçon et calculs")
        if not ouvrir(lid):
            check(False, f"leçon {lid} introuvable"); continue
        check(not deborde(), "leçon : pas de débordement horizontal")
        p.screenshot(path=f"/tmp/choix_{lid}_lecon.png", full_page=True)
        p.click("[data-step=calculs]")
        n_choix = n_pave = premier_faux = 0
        for i in range(12):
            if p.locator(".czone .end").count():
                break
            if p.locator(".ops.choix button").count():
                n_choix += 1
                bons = attendu_choix(p)
                nb = p.locator(".ops.choix button").count()
                check(p.locator(".czone #saisie").count() == 0 and p.locator(".czone .pad").count() == 0, "boutons à la place du pavé")
                if n_choix == 1:
                    p.screenshot(path=f"/tmp/choix_{lid}_boutons.png")
                if not premier_faux and nb == 3:  # une erreur d'abord : indice, puis la bonne réponse
                    faux = [x for x in p.eval_on_selector_all(".ops.choix button", "bs => bs.map(b => b.dataset.choix)") if x != bons][0]
                    p.click(f".ops.choix button[data-choix='{faux}']")
                    check(p.locator(".czone .hintbox").count() == 1 and p.locator(f".ops.choix button[data-choix='{faux}']").is_disabled(), "erreur : indice et bouton grisé")
                    premier_faux = 1
                elif premier_faux == 1 and nb == 2:  # deux choix : une seule chance, puis la correction
                    faux = [x for x in p.eval_on_selector_all(".ops.choix button", "bs => bs.map(b => b.dataset.choix)") if x != bons][0]
                    p.click(f".ops.choix button[data-choix='{faux}']")
                    check("La bonne réponse était" in p.inner_text(".czone") and p.locator(f".ops.choix button.right[data-choix='{bons}']").count() == 1,
                          "deux choix : erreur, la bonne réponse est montrée")
                    check(p.locator(".czone .corrige").count() == 1, "correction expliquée")
                    premier_faux = 2
                    p.click("#next-btn"); continue
                p.click(f".ops.choix button[data-choix='{bons}']")
                ok = p.locator(".czone .feedback.good").count() == 1
                check(ok, f"choix {i + 1} : « {bons} » accepté ({p.inner_text('.czone .q')[:70]})")
                if not ok:
                    p.screenshot(path=f"/tmp/choix_{lid}_ko_{i}.png")
                    break
            else:
                n_pave += 1
                q = p.inner_text(".czone .q")
                r = attendu_pave(q)
                if r is None:  # autre générateur : on passe par la correction
                    for _ in range(3):
                        p.click(".padkey[data-k='0']"); p.click("#btn-valider")
                else:
                    for ch in r:
                        p.click(f".padkey[data-k='{ch}']")
                    p.click("#btn-valider")
                    check(p.locator(".czone .feedback.good").count() == 1, f"pavé {i + 1} : {q[:60]} → {r}")
            check(not deborde(), "pas de débordement horizontal")
            p.click("#next-btn")
        check(p.locator(".czone .end").count() == 1, f"fin des calculs ({n_choix} à boutons, {n_pave} au pavé)")

        print(f"== {lid} : défi chrono")
        p.goto(URL); p.wait_for_selector(".theme-tile", timeout=20000)
        for t in p.eval_on_selector_all(".theme-tile", "els => els.map(e => e.dataset.theme)"):
            p.goto(URL); p.wait_for_selector(".theme-tile", timeout=20000)
            p.click(f".theme-tile[data-theme={t}]"); p.wait_for_selector(".lecon-card")
            if p.locator(f"[data-defi='{lid}']").count():
                break
        if not p.locator(f"[data-defi='{lid}']").count():
            check(False, "bouton défi absent"); continue
        p.click(f"[data-defi='{lid}']"); p.click("#btn-partez"); p.wait_for_selector(".defi-q", timeout=6000)
        vus = 0
        for k in range(10):
            p.wait_for_function(f"document.querySelector('#defi-compteur') && document.querySelector('#defi-compteur').textContent.startsWith('{k + 1} /')")
            if p.locator("#defi-choix button").count():
                vus += 1
                if vus == 1:
                    check(p.locator("#saisie").is_hidden() and p.locator(".pad").is_hidden(), "défi : boutons, pavé masqué")
                    p.screenshot(path=f"/tmp/choix_{lid}_defi.png")
                p.click("#defi-choix button >> nth=0")
            else:
                q = p.inner_text(".defi-q .q")
                p.keyboard.type(attendu_pave(q) or "1"); p.keyboard.press("Enter")
        p.wait_for_selector("#defi-fin", timeout=8000)
        check(True, "défi terminé : " + p.inner_text("#defi-justes"))

    check(not errs, f"aucune erreur JavaScript ({errs[:3]})")
    br.close()

print("\nRÉSULTAT :", "PASS" if not fails else f"{len(fails)} ÉCHEC(S)")
sys.exit(1 if fails else 0)
