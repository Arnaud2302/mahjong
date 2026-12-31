// Joue dans un vrai Chrome, au doigt, aux dimensions d'une Galaxy Tab A7 (2000 × 1200, densité 1,5).
// Demande Playwright et Chrome. Lancer depuis ce dossier : node --test --test-force-exit navigateur.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const PAGE = new URL('../index.html', import.meta.url).href;
const MM = 25.4 * 1.5 / 224;   // un pixel CSS en millimètres sur la Tab A7 (224 points par pouce)
const tablette = (width = 1333, height = 800) => ({ viewport: { width, height }, deviceScaleFactor: 1.5, hasTouch: true, isMobile: true });
/* iPhone 16e : 390 × 844 points à 460 pixels par pouce, densité 3. */
const telephone = (width = 390, height = 844) => ({ viewport: { width, height }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
const MM_TEL = 25.4 * 3 / 460;
let nav;
before(async () => { nav = await chromium.launch({ channel: 'chrome' }); });
// Chrome met parfois plusieurs minutes à se fermer : on n'attend pas plus de 5 secondes.
after(() => Promise.race([nav.close(), new Promise((fin) => setTimeout(fin, 5000))]));

const bouton = (plateau, niveau) => `[data-plateau="${plateau}"][data-niveau="${niveau}"]`;
/* plateau : colonne à toucher sur l'accueil, ou null pour rester sur l'accueil. */
async function ouvrir({ plateau = 'petit', options = plateau?.startsWith('tel') ? telephone() : tablette(), niveau = 'facile', partie, preparer } = {}) {
  const contexte = await nav.newContext(options), page = await contexte.newPage();
  page.erreurs = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) page.erreurs.push(m.text()); });
  page.on('pageerror', (e) => page.erreurs.push(e.message));
  await page.addInitScript(() => { Element.prototype.requestFullscreen = async function () { window.pleinEcranDemande = true; }; });
  if (preparer) await page.addInitScript(preparer);
  if (partie) await page.addInitScript((p) => {
    if (sessionStorage.getItem('imposee')) return;
    sessionStorage.setItem('imposee', '1');
    localStorage.setItem('mahjong-solitaire:partie', JSON.stringify(p));
  }, partie);
  await page.goto(PAGE); await page.waitForTimeout(600);
  if (partie) await page.tap('#accueil-reprise [data-action="fermer"]');
  else if (plateau) await page.tap('#accueil-debut ' + bouton(plateau, niveau));
  await page.waitForTimeout(plateau && !partie ? 1300 : 300);
  page.cdp = await contexte.newCDPSession(page);
  return page;
}
const etat = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('mahjong-solitaire:partie')));
const texte = (page, sel) => page.locator(sel).innerText();
const points = async (page) => +(await texte(page, '#points')).replace(/\D/g, '');
const reste = async (page) => (await etat(page)).presentes.filter(Boolean).length;
const choisie = (page) => page.evaluate(() => { const t = document.querySelector('.t.choisie'); return t ? +t.dataset.i : null; });
const montrees = (page) => page.evaluate(() => [...document.querySelectorAll('.t.indice')].map((t) => +t.dataset.i));
const boite = (page, i) => page.evaluate((n) => {
  const r = document.querySelector(`.t[data-i="${n}"]`).getBoundingClientRect(), e = r.width / 90;
  return { x: r.x, y: r.y, l: 80 * e, h: 100 * e, cx: r.x + 40 * e, cy: r.y + 50 * e };
}, i);
async function toucher(page, i, dx = 0, dy = 0) {
  const b = await boite(page, i);
  await page.touchscreen.tap(b.cx + dx, b.cy + dy);
}
/* Geste au doigt, détaillé : appui, glissement éventuel, durée, relâchement. */
async function geste(page, x, y, { duree = 60, gx = 0, gy = 0 } = {}) {
  const envoi = (type, px, py) => page.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: px, y: py }] });
  await envoi('touchStart', x, y);
  if (gx || gy) for (let k = 1; k <= 4; k++) await envoi('touchMove', x + gx * k / 4, y + gy * k / 4);
  await page.waitForTimeout(duree);
  await envoi('touchEnd');
}
/* Deux paires de tuiles libres de dessins différents, et une tuile coincée. */
const reperes = (page) => page.evaluate(() => {
  const p = JSON.parse(localStorage.getItem('mahjong-solitaire:partie')), M = globalThis.Mahjong[p.plateau];
  const paires = M.pairesJouables(p.faces, p.presentes).filter(([i]) => !'fs'.includes(p.faces[i][0]));
  const [a, b] = paires[0];
  return {
    a, b, autre: M.libres(p.presentes).find((i) => !globalThis.Mahjong.vontEnsemble(p.faces[i], p.faces[a])),
    coincee: M.places.findIndex((q, i) => q.z === 1 && M.etatTuile(i, p.presentes).coincee)
  };
});
async function position(liste) {
  const page = await ouvrir({ plateau: null });
  const partie = await page.evaluate((l) => {
    const M = globalThis.Mahjong.grand, faces = new Array(M.N).fill('c1'), presentes = new Array(M.N).fill(false), historique = [];
    const lieu = (x, y, z) => M.places.findIndex((q) => q.x === x && q.y === y && q.z === z);
    for (const [x, y, z, f, ote] of l) { faces[lieu(x, y, z)] = f; presentes[lieu(x, y, z)] = !ote; }
    const otees = l.filter((q) => q[4]).map(([x, y, z]) => lieu(x, y, z));
    for (let k = 0; k < otees.length; k += 2) historique.push({ a: otees[k], b: otees[k + 1] });
    return { plateau: 'grand', niveau: 'moyen', graine: 5, faces, presentes, historique, temps: 1000, commencee: true, finie: false };
  }, liste);
  await page.context().close();
  return partie;
}

for (const plateau of ['petit', 'grand', 'telpetit', 'telgrand']) for (const niveau of ['facile', 'moyen', 'difficile']) {
  test(`partie entière, ${plateau} plateau, ${niveau} : au doigt, jusqu’à la victoire`, async () => {
    const page = await ouvrir({ plateau, niveau });
    const solution = await page.evaluate(() => {
      const p = JSON.parse(localStorage.getItem('mahjong-solitaire:partie'));
      return globalThis.Mahjong[p.plateau].nouvelleDonne(p.graine, p.niveau).solution;
    });
    // Une main met plus d'une demi-seconde à revenir au même endroit ; plus vite, c'est un rebond, ignoré.
    let avant = { cx: -999, cy: -999 };
    for (const i of solution.flat()) {
      const b = await boite(page, i);
      if (Math.hypot(b.cx - avant.cx, b.cy - avant.cy) < b.l * 50 / 80) await page.waitForTimeout(520);
      await toucher(page, i); avant = b;
    }
    await page.waitForSelector('#d-victoire[open]');
    assert.match(await texte(page, '#texte-victoire'), /première partie gagnée/);
    const [series, attendu] = await page.evaluate(() => {
      const p = JSON.parse(localStorage.getItem('mahjong-solitaire:partie')), n = globalThis.Mahjong.score(p.historique);
      return [n, n + globalThis.Mahjong.rapidite(n, p.temps, p.faces.length).points];
    });
    assert.ok(attendu > series && attendu <= 1.2 * series + 1, 'bonus de rapidité');
    assert.equal(+(await texte(page, '#bonus-victoire')).replace(/\D/g, ''), attendu - series);
    assert.equal(await points(page), attendu);
    assert.equal(+(await texte(page, '#points-victoire')).replace(/\D/g, ''), attendu);
    assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem('mahjong-solitaire:stats')).records))[`${plateau}-${niveau}`], attendu);
    await page.waitForTimeout(600);
    await page.tap('#d-victoire [data-action="rejouer"]'); await page.waitForTimeout(300);
    const suite = await etat(page);
    assert.deepEqual([suite.plateau, suite.niveau, suite.finie], [plateau, niveau, false]);
    assert.deepEqual(page.erreurs, []);
  });
}

test('gestes hésitants : appui long, doigt qui glisse, double appui, appui à côté', async () => {
  const page = await ouvrir();
  const { a, b } = await reperes(page), A = await boite(page, a), B = await boite(page, b);
  // Appui long : la tuile est choisie, et le reste après le relâchement.
  await geste(page, A.cx, A.cy, { duree: 1300 });
  assert.equal(await choisie(page), a, 'appui long');
  await page.waitForTimeout(600);
  await toucher(page, a); assert.equal(await choisie(page), null, 'un second appui, plus tard, la repose');
  await page.waitForTimeout(600);
  // Double appui, comme avec une souris : la tuile reste choisie.
  await geste(page, A.cx, A.cy); await page.waitForTimeout(120); await geste(page, A.cx + 6, A.cy + 4);
  assert.equal(await choisie(page), a, 'double appui');
  // Doigt qui glisse de 30 pixels pendant l'appui.
  await geste(page, B.cx, B.cy, { duree: 200, gx: 30, gy: 12 });
  assert.equal(await reste(page), 70, 'glissement');
  // Double appui sur la seconde tuile : rien d'autre n'est touché dessous.
  await geste(page, B.cx, B.cy);
  assert.equal(await choisie(page), null, 'rebond après une paire');
});

test('appui juste à côté d’une tuile libre : c’est elle qui est choisie', async () => {
  const page = await ouvrir();
  // Le bout gauche de la rangée centrale, touché dans le vide, 2 mm trop à gauche.
  const i = await page.evaluate(() => globalThis.Mahjong.petit.places.findIndex((q) => q.x === 0 && q.y === 4 && q.z === 0));
  const b = await boite(page, i);
  await page.touchscreen.tap(b.x - 2 / MM, b.cy);
  assert.equal(await choisie(page), i);
  // Dans le vide complet, il ne se passe rien.
  await page.waitForTimeout(600);
  await page.touchscreen.tap(4, 4);
  assert.equal(await choisie(page), i);
});

test('un pouce posé sur le bord n’empêche pas de jouer et ne déclenche rien', async () => {
  const page = await ouvrir();
  const { a } = await reperes(page), A = await boite(page, a);
  const m = await page.locator('#b-menu').boundingBox(), pouce = { x: m.x + m.width / 2, y: m.y + 20, id: 1 };
  await page.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pouce] });
  await page.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pouce, { x: A.cx, y: A.cy, id: 2 }] });
  assert.equal(await choisie(page), a);
  await page.waitForTimeout(4200);
  await page.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.ok(await page.locator('#d-menu').isHidden());
});

test('boutons : l’appui long marche, le double appui ne valide pas la fenêtre qui s’ouvre', async () => {
  const page = await ouvrir();
  const m = async (sel) => { const r = await page.locator(sel).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  await geste(page, ...(await m('#b-indice')), { duree: 1200 });
  assert.equal((await montrees(page)).length, 2);
  const avant = await etat(page);
  const [x, y] = await m('#b-nouvelle');
  await geste(page, x, y); await geste(page, x, y);
  // Second appui rapide, à l'endroit d'un bouton de la fenêtre.
  await geste(page, ...(await m('#d-nouvelle ' + bouton('petit', 'facile'))));
  assert.ok(await page.locator('#d-nouvelle').isVisible());
  await page.waitForTimeout(600);
  await page.tap('#garder button');
  assert.deepEqual((await etat(page)).faces, avant.faces);
});

test('consignes : tuile bloquée expliquée, tuiles différentes signalées', async () => {
  const page = await ouvrir();
  const { a, autre, coincee } = await reperes(page);
  assert.match(await texte(page, '#message'), /deux tuiles identiques/);
  await toucher(page, a);
  assert.match(await texte(page, '#message'), /la même tuile/);
  await toucher(page, coincee);
  assert.match(await texte(page, '#message'), /Bloquée à gauche et à droite/);
  assert.equal(await page.locator('.t.gene').count(), 2);
  assert.equal(await choisie(page), a, 'la tuile choisie le reste');
  await toucher(page, autre);
  assert.match(await texte(page, '#message'), /Pas la même/);
  assert.equal(await choisie(page), autre);
  assert.equal(await reste(page), 72);
});

test('« Montrer une paire » : montre la jumelle de la tuile choisie, puis une autre paire', async () => {
  const page = await ouvrir();
  const { a } = await reperes(page);
  await toucher(page, a);
  await page.tap('#b-indice');
  const paire = await montrees(page);
  assert.ok(paire.includes(a) && paire.length === 2);
  assert.match(await texte(page, '#message'), /l’autre cadre bleu/);
  await toucher(page, paire.find((i) => i !== a));
  assert.equal(await reste(page), 70);
  await page.tap('#b-indice'); const une = String(await montrees(page));
  await page.tap('#b-indice'); assert.notEqual(String(await montrees(page)), une);
});

for (const plateau of ['petit', 'grand', 'telpetit', 'telgrand']) for (const niveau of ['facile', 'moyen', 'difficile']) {
  test(`coups au hasard, ${plateau} plateau, ${niveau} : on finit toujours par gagner`, async () => {
    const page = await ouvrir({ plateau, niveau });
    let melanges = 0;
    for (let tour = 0; tour < 600 && !(await etat(page)).finie; tour++) {
      if (await page.locator('#d-blocage').isVisible()) {
        await page.waitForTimeout(550);
        await page.tap('#d-blocage [data-action="melanger"]'); melanges++;
        await page.waitForTimeout(350); continue;
      }
      const paire = await page.evaluate(() => {
        const p = JSON.parse(localStorage.getItem('mahjong-solitaire:partie'));
        const l = globalThis.Mahjong[p.plateau].pairesJouables(p.faces, p.presentes);
        return l[Math.floor(Math.random() * l.length)];
      });
      if (!paire) { await page.waitForTimeout(300); continue; }
      const g = () => (Math.random() - .5) * 24;
      await toucher(page, paire[0], g(), g()); await toucher(page, paire[1], g(), g());
      if (await choisie(page) !== null) { await page.waitForTimeout(520); await toucher(page, await choisie(page)); }
    }
    await page.waitForSelector('#d-victoire[open]');
    console.log(`${plateau} plateau, ${niveau}, coups au hasard : gagné après ${melanges} mélange(s)`);
    assert.deepEqual(page.erreurs, []);
    await page.context().close();
  });
}

test('aucune tuile jouable n’est mise en avant, sauf si on le demande dans le menu', async () => {
  const page = await ouvrir({ plateau: 'grand', niveau: 'moyen' });
  // Même couche, même dessin attendu : une tuile libre et une tuile bloquée ne doivent différer en rien.
  const aspects = () => page.evaluate(() => [true, false].map((bloquee) => [...new Set([...document.querySelectorAll('.t')]
    .filter((t) => t.classList.contains('bloquee') === bloquee)
    .map((t) => { const v = getComputedStyle(t.querySelector('.voile')), c = getComputedStyle(t); return [v.fill, v.stroke, c.opacity, c.filter, c.transform].join(); }))]));
  const [bloquees, libres] = await aspects();
  assert.deepEqual(bloquees, libres);
  assert.equal(libres.length, 1);
  await page.tap('#b-menu'); await page.waitForTimeout(600);
  await page.tap('[data-reglage="voile"]');
  assert.notDeepEqual(...(await aspects()));
});

test('temps : masqué au départ, réglable dans le menu, arrêté pendant le menu, et gardé en mémoire', async () => {
  const page = await ouvrir({ plateau: 'grand', niveau: 'moyen' });
  const secondes = async () => { const [m, s] = (await texte(page, '#temps')).match(/^Temps : (\d+):(\d\d)$/).slice(1); return 60 * m + +s; };
  const basculer = async () => { await page.tap('#b-menu'); await page.waitForTimeout(600); await page.tap('[data-reglage="chrono"]'); };
  const fermer = async () => { await page.tap('#d-menu [data-action="fermer"]'); await page.waitForTimeout(300); };
  assert.ok(await page.locator('#temps').isHidden());
  await page.tap('#b-indice'); for (const i of await montrees(page)) await toucher(page, i);   // le temps démarre
  await basculer();
  assert.equal(await page.locator('[data-reglage="chrono"] b').innerText(), 'Oui');
  const t = await secondes();
  await page.waitForTimeout(2200);
  assert.equal(await secondes(), t, 'arrêté quand le menu est ouvert');
  await fermer(); await page.waitForTimeout(2600);
  const u = await secondes();
  assert.ok(u >= t + 2 && u <= t + 5, `${t} puis ${u}`);
  await page.reload(); await page.waitForTimeout(700);
  assert.ok(await page.locator('#temps').isVisible(), 'réglage gardé');
  assert.ok(await secondes() >= u, 'temps gardé');
  await page.tap('#accueil-reprise [data-action="fermer"]'); await page.waitForTimeout(600);
  await basculer(); await fermer();
  assert.ok(await page.locator('#temps').isHidden());
  assert.deepEqual(page.erreurs, []);
});

/* Une partie à un coup de la fin : deux tuiles c5, dernière paire à 4 × 2 points. */
const finDePartie = () => position([[2, 0, 0, 'c5'], [24, 0, 0, 'c5'], [4, 4, 0, 'd1', true], [22, 4, 0, 'd1', true]]);
async function gagnerVite(scores) {
  const partie = await finDePartie();
  partie.historique[0] = { ...partie.historique[0], cat: 'd', serie: 1, points: 4992 };   // 5 000 points, et 20 % de rapidité
  const page = await ouvrir({ partie, preparer: scores && `if (!localStorage['mahjong-solitaire:scores']) localStorage['mahjong-solitaire:scores'] = ${JSON.stringify(JSON.stringify(scores))}` });
  for (const i of partie.presentes.flatMap((v, k) => (v ? [k] : []))) await toucher(page, i);
  await page.waitForSelector('#d-victoire[open]'); await page.waitForTimeout(600);
  return page;
}
const tableau = (page, colonne) => page.locator(`#tableaux > div:nth-child(${colonne}) li`).evaluateAll((l) => l.map((e) => [e.querySelector('span').firstChild.textContent, +e.querySelector('b').textContent.replace(/\D/g, '')]));

test('tableau des scores : inscrit d’office au nom prérempli, nom modifiable, gardé après fermeture', async () => {
  const page = await gagnerVite();
  assert.equal(await page.inputValue('#nom'), 'Eve-line');
  assert.notEqual(await page.evaluate(() => document.activeElement.id), 'nom', 'le clavier ne s’ouvre pas tout seul');
  await page.tap('#d-victoire [data-action="scores"]'); await page.waitForTimeout(600);
  assert.deepEqual(await tableau(page, 1), [['Eve-line', 6000]]);
  assert.match(await texte(page, '#tableaux'), /niveau moyen/);
  assert.match(await texte(page, '#tableaux > div:nth-child(2)'), /Pas encore de score/);
  await page.tap('#d-scores [data-action="quitterScores"]'); await page.waitForTimeout(600);
  // Un autre joueur touche le champ et écrit son nom.
  await page.tap('#nom'); await page.waitForTimeout(100);
  const champ = await page.locator('#nom').boundingBox();
  assert.ok(champ.y + champ.height < 330, `champ caché par le clavier (${champ.y + champ.height})`);
  await page.keyboard.type('Zoé <b>'); await page.keyboard.press('Enter');
  assert.notEqual(await page.evaluate(() => document.activeElement.id), 'nom', 'Entrée ferme le clavier');
  await page.tap('#d-victoire [data-action="scores"]'); await page.waitForTimeout(600);
  assert.deepEqual(await tableau(page, 1), [['Zoé <b>', 6000]]);
  await page.reload(); await page.waitForTimeout(700);
  await page.tap('#accueil-debut ' + bouton('grand', 'facile')); await page.waitForTimeout(1300);
  await page.tap('#b-menu'); await page.waitForTimeout(600);
  await page.tap('#d-menu [data-action="scores"]'); await page.waitForTimeout(600);
  assert.deepEqual(await tableau(page, 1), [['Zoé <b>', 6000]]);
  await page.tap('#d-scores [data-action="quitterScores"]'); await page.waitForTimeout(300);
  assert.equal(await page.locator('dialog[open]').count(), 0);
  assert.deepEqual(page.erreurs, []);
});

test('tableau des scores : cinq places, bien classées, nom vide remplacé', async () => {
  const s = (nom, points) => ({ nom, points, niveau: 'facile', date: 1 });
  const page = await gagnerVite({ grand: [s('A', 9000), s('B', 7000), s('C', 6000), s('D', 3000), s('E', 1000)], petit: [] });
  assert.equal(await page.inputValue('#nom'), 'Eve-line');
  await page.tap('#nom'); await page.waitForTimeout(100); await page.keyboard.press('Backspace'); await page.keyboard.press('Enter');
  assert.equal(await page.inputValue('#nom'), 'Eve-line');
  await page.tap('#d-victoire [data-action="scores"]'); await page.waitForTimeout(600);
  assert.deepEqual(await tableau(page, 1), [['A', 9000], ['B', 7000], ['C', 6000], ['Eve-line', 6000], ['D', 3000]]);
  assert.equal(await page.locator('#tableaux li.nouveau').count(), 1);
  const page2 = await gagnerVite({ grand: [9, 8, 7, 6.5, 6.2].map((n) => s('A', n * 1000)), petit: [] });
  assert.ok(await page2.locator('#form-nom').isHidden(), 'hors du tableau : pas de nom à saisir');
  await page2.tap('#d-victoire [data-action="rejouer"]'); await page2.waitForTimeout(300);
  assert.equal((await etat(page2)).presentes.filter(Boolean).length, 144);
});

/* Deux paires à jouer, à l'instant voulu, avec la limite de 10 minutes. */
async function avecLimite(temps, limite = true) {
  const partie = await position([[2, 0, 0, 'c5'], [24, 0, 0, 'c5'], [6, 2, 0, 'b7'], [20, 2, 0, 'b7'], [4, 4, 0, 'd1', true], [22, 4, 0, 'd1', true]]);
  Object.assign(partie, { temps });
  Object.assign(partie.historique[0], { cat: 'd', serie: 1, points: 4960 });
  const page = await ouvrir({ partie, preparer: limite && "if (!localStorage['mahjong-solitaire:reglages']) localStorage['mahjong-solitaire:reglages'] = '{\"limite\":true}'" });
  page.paire = async (f) => { for (const i of partie.faces.flatMap((g, k) => (g === f && partie.presentes[k] ? [k] : []))) await toucher(page, i); };
  return page;
}

test('bonus de rapidité : ajouté à la victoire, montré à part, et partie rejouable', async () => {
  const page = await avecLimite(538000);
  assert.match(await texte(page, '#temps'), /^Fin dans 1:0[0-2]$/, 'temps restant affiché, même sans « Afficher le temps »');
  await page.waitForTimeout(4200);
  assert.equal(await texte(page, '#message'), 'Plus qu’une minute !');
  assert.match(await texte(page, '#temps'), /^Fin dans 0:5\d$/);
  await page.paire('c5');
  assert.equal(await points(page), 4960 + 16);
  await page.paire('b7'); await page.waitForSelector('#d-victoire[open]'); await page.waitForTimeout(600);
  const n = 4960 + 16 + 12;   // 9 minutes : 14 %
  assert.deepEqual([await texte(page, '#t-victoire'), +(await texte(page, '#points-victoire')).replace(/\D/g, ''), +(await texte(page, '#bonus-victoire')).replace(/\D/g, '')],
    ['Bravo, vous avez gagné !', n + Math.round(.14 * n), Math.round(.14 * n)]);
  // Fenêtre fermée par le bouton retour de la tablette, puis « Recommencer cette partie ».
  await page.evaluate(() => document.getElementById('d-victoire').close()); await page.waitForTimeout(300);
  await page.tap('#b-menu'); await page.waitForTimeout(600);
  await page.tap('#b-recommencer'); await page.waitForTimeout(600);
  await page.tap('[data-action="redepart"]'); await page.waitForTimeout(1300);
  assert.equal(await points(page), 0);
  assert.equal(await texte(page, '#temps'), 'Fin dans 10:00');
  await page.tap('#b-indice'); const [a, b] = await montrees(page);
  await toucher(page, a); await toucher(page, b);
  assert.ok(await points(page) > 0, 'la partie se rejoue');
  assert.deepEqual(page.erreurs, []);
});

test('limite de 10 minutes : la partie s’arrête, compte au tableau, et peut être finie sans limite', async () => {
  const page = await avecLimite(597500);
  await page.waitForSelector('#d-victoire[open]', { timeout: 6000 }); await page.waitForTimeout(600);
  assert.equal(await texte(page, '#t-victoire'), 'Les 10 minutes sont passées');
  assert.equal((await texte(page, '#points-victoire')).replace(/\D/g, ''), '4960');
  assert.equal(await texte(page, '#bonus-victoire'), '', 'pas de bonus sans victoire');
  assert.match(await texte(page, '#texte-victoire'), /Il restait 4 tuiles/);
  await page.tap('#suite-limite [data-action="scores"]'); await page.waitForTimeout(600);
  assert.deepEqual(await tableau(page, 1), [['Eve-line', 4960]]);
  await page.tap('#d-scores [data-action="quitterScores"]'); await page.waitForTimeout(600);
  // Fenêtre fermée par mégarde : toucher une tuile la rouvre.
  await page.evaluate(() => document.getElementById('d-victoire').close()); await page.waitForTimeout(300);
  await toucher(page, (await etat(page)).presentes.indexOf(true)); await page.waitForTimeout(600);
  await page.tap('#suite-limite [data-action="finir"]'); await page.waitForTimeout(1500);
  assert.equal(await page.locator('dialog[open]').count(), 0);
  assert.ok(await page.locator('#temps').isHidden(), 'plus de compte à rebours');
  await page.paire('c5'); await page.paire('b7');
  await page.waitForSelector('#d-victoire[open]'); await page.waitForTimeout(600);
  const total = 4988 + Math.round(.13 * 4988);   // 10 minutes : 13 %
  await page.tap('#suite-victoire [data-action="scores"]'); await page.waitForTimeout(600);
  assert.deepEqual(await tableau(page, 1), [['Eve-line', total]], 'une seule ligne');
  assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem('mahjong-solitaire:stats')))).gagnees, 1);
  assert.deepEqual(page.erreurs, []);
});

test('limite de 10 minutes : éteinte au départ, réglable en cours de partie, et sans effet au-delà', async () => {
  const page = await avecLimite(700000, false), regle = page.locator('[data-reglage="limite"] b');
  assert.ok(await page.locator('#temps').isHidden());
  await page.tap('#b-menu'); await page.waitForTimeout(600);
  assert.equal(await regle.innerText(), 'Non');
  await page.tap('[data-reglage="limite"]'); assert.equal(await regle.innerText(), 'Oui');
  await page.tap('#d-menu [data-action="fermer"]'); await page.waitForTimeout(1500);
  assert.equal(await texte(page, '#message'), 'Limite dès la prochaine partie.');
  assert.equal(await page.locator('dialog[open]').count(), 0, 'la partie déjà longue continue');
  assert.ok(await page.locator('#temps').isHidden());
  await page.tap('#b-nouvelle'); await page.waitForTimeout(600);
  await page.tap('#d-nouvelle ' + bouton('petit', 'facile')); await page.waitForTimeout(1500);
  assert.equal(await texte(page, '#temps'), 'Fin dans 10:00', 'le décompte attend le premier appui');
  await page.tap('#b-indice'); await page.waitForTimeout(1700);
  assert.match(await texte(page, '#temps'), /^Fin dans 9:5\d$/);
  await page.tap('#b-menu'); await page.waitForTimeout(600);
  await page.tap('[data-reglage="limite"]'); assert.ok(await page.locator('#temps').isHidden());
  assert.deepEqual(page.erreurs, []);
});

test('série : elle grandit dans la même famille, résiste à l’attente, et suit le retour en arrière', async () => {
  // Quatre lignes de deux tuiles : bambous, bambous, cercles, bambous.
  const partie = await position([[2, 0, 0, 'b2'], [24, 0, 0, 'b2'], [6, 2, 0, 'b7'], [20, 2, 0, 'b7'], [2, 14, 0, 'c4'], [24, 14, 0, 'c4'], [4, 10, 0, 'b9'], [22, 10, 0, 'b9'],
    [4, 4, 0, 'c5', true], [22, 4, 0, 'c5', true]]);
  const page = await ouvrir({ partie }), avant = await points(page);
  const paire = async (f) => { for (const i of await page.evaluate((x) => { const p = JSON.parse(localStorage.getItem('mahjong-solitaire:partie')); return p.faces.flatMap((g, k) => (g === x && p.presentes[k] ? [k] : [])); }, f)) await toucher(page, i); };
  await paire('b2');
  assert.deepEqual([await texte(page, '#serie-n'), await texte(page, '#serie-nom'), await points(page) - avant], ['×1', 'Bambous', 6 * 8]);
  await page.waitForTimeout(3000);
  await paire('b7');
  assert.equal(await texte(page, '.annonce'), 'Série ×2');
  assert.match(await texte(page, '#message'), /Série de bambous ×2/);
  assert.equal(await points(page) - avant, 6 * 8 + 6 * 6 * 2);
  await paire('c4');
  assert.deepEqual([await texte(page, '#serie-n'), await texte(page, '#serie-nom')], ['×1', 'Cercles']);
  await page.tap('#b-annuler');
  assert.deepEqual([await texte(page, '#serie-n'), await texte(page, '#serie-nom'), await points(page) - avant], ['×2', 'Bambous', 6 * 8 + 6 * 6 * 2]);
  // L'aide propose d'abord de continuer la série.
  await page.tap('#b-indice');
  assert.deepEqual(await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('mahjong-solitaire:partie')); return [...document.querySelectorAll('.t.indice')].map((t) => p.faces[t.dataset.i]); }), ['b9', 'b9']);
  await page.reload(); await page.waitForTimeout(700);
  await page.tap('#accueil-reprise [data-action="fermer"]');
  assert.equal(await texte(page, '#serie-n'), '×2');
  assert.deepEqual(page.erreurs, []);
});

test('fleurs et saisons : la consigne rappelle la règle, et deux fleurs différentes partent', async () => {
  const partie = await position([[2, 0, 0, 'f1'], [24, 0, 0, 'f3'], [2, 14, 0, 's2'], [24, 14, 0, 's4'], [4, 10, 0, 'c5', true], [22, 10, 0, 'c5', true]]);
  const page = await ouvrir({ partie });
  const lieu = (f) => page.evaluate((x) => { const p = JSON.parse(localStorage.getItem('mahjong-solitaire:partie')); return p.faces.findIndex((g, i) => g === x && p.presentes[i]); }, f);
  await toucher(page, await lieu('f1'));
  assert.match(await texte(page, '#message'), /une autre fleur/);
  await toucher(page, await lieu('s2'));
  assert.match(await texte(page, '#message'), /Pas la même.*une autre saison/);
  await toucher(page, await lieu('s4'));
  assert.equal(await reste(page), 2);
  await page.tap('#b-indice');
  assert.match(await texte(page, '#message'), /Ces deux fleurs vont ensemble/);
});

test('recommencer cette partie : même donne, même après un mélange', async () => {
  const page = await ouvrir({ niveau: 'difficile' }), debut = await etat(page);
  await page.tap('#b-indice'); for (const i of await montrees(page)) await toucher(page, i);
  await page.tap('#b-menu'); await page.waitForTimeout(600);
  assert.match(await texte(page, '#texte-stats'), /grandes tuiles, niveau difficile/);
  await page.tap('#b-melanger'); await page.waitForTimeout(400);
  await page.tap('#b-menu'); await page.waitForTimeout(600);
  await page.tap('#b-recommencer'); await page.waitForTimeout(600);
  await page.tap('#d-recommencer [data-action="redepart"]'); await page.waitForTimeout(300);
  const fin = await etat(page);
  assert.deepEqual([fin.faces, fin.niveau, fin.historique.length, fin.presentes.every(Boolean)], [debut.faces, 'difficile', 0, true]);
});

test('attente : une nouvelle partie se prépare vite, même sur un processeur six fois plus lent', async () => {
  const page = await ouvrir();
  await page.cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  for (const [plateau, niveau] of [['petit', 'difficile'], ['grand', 'facile'], ['grand', 'difficile']]) {
    const t = await page.evaluate(([n, v]) => Array.from({ length: 12 }, (_, g) => {
      const t0 = performance.now(); globalThis.Mahjong[n].nouvelleDonne(g + 1, v); return performance.now() - t0;
    }).sort((a, b) => a - b), [plateau, niveau]);
    console.log(`${plateau} plateau, ${niveau} : ${Math.round(t[6])} ms en général, ${Math.round(t[11])} ms au pire`);
    assert.ok(t[11] < 2500);
  }
});

test('dernières tuiles empilées : « Mélanger et continuer » marche quand même', async () => {
  const partie = await position([[12, 6, 3, 'c1'], [13, 7, 4, 'c1'], [2, 14, 0, 'c5', true], [24, 14, 0, 'c5', true]]);
  const page = await ouvrir({ partie });
  await page.waitForSelector('#d-blocage[open]'); await page.waitForTimeout(600);
  await page.tap('#d-blocage [data-action="melanger"]'); await page.waitForTimeout(400);
  assert.match(await texte(page, '#message'), /remis 2 tuiles/);
  assert.equal(await reste(page), 4);
  await page.tap('#b-indice');
  assert.equal((await montrees(page)).length, 2);
});

test('revenir en arrière, puis reprise après fermeture', async () => {
  const page = await ouvrir();
  const debut = await etat(page);
  for (let k = 0; k < 3; k++) { await page.tap('#b-indice'); for (const i of await montrees(page)) await toucher(page, i); }
  await page.tap('#b-menu'); await page.waitForTimeout(600);
  await page.tap('#b-melanger'); await page.waitForTimeout(400);
  const avant = await etat(page);
  assert.notDeepEqual(avant.faces, debut.faces);
  await page.reload(); await page.waitForTimeout(700);
  assert.match(await texte(page, '#texte-reprise'), /il reste 66 tuiles/);
  await page.tap('#accueil-reprise [data-action="fermer"]');
  assert.deepEqual((await etat(page)).faces, avant.faces);
  for (let k = 0; k < 4; k++) await page.tap('#b-annuler');
  const retour = await etat(page);
  assert.deepEqual(retour.faces, debut.faces);
  assert.ok(retour.presentes.every(Boolean));
});

test('le premier appui demande le plein écran sur tablette, jamais sur ordinateur', async () => {
  const page = await ouvrir(), pc = await ouvrir({ options: { viewport: { width: 1280, height: 720 }, hasTouch: false }, plateau: null });
  assert.equal(await page.evaluate(() => window.pleinEcranDemande), true);
  await pc.click('#accueil-debut ' + bouton('petit', 'facile'));
  assert.equal(await pc.evaluate(() => window.pleinEcranDemande), undefined);
  await pc.waitForTimeout(1300);
  await pc.keyboard.press('ArrowRight'); await pc.keyboard.press('Enter');
  assert.equal(await pc.locator('.t.choisie').count(), 1);
  await pc.keyboard.press('i');
  assert.equal(await pc.locator('.t.indice').count() , 2);
});

test('lisible partout : tailles, consignes entières, fenêtres sans défilement', async () => {
  const cas = [
    ['couchée, plein écran', 1333, 800, 11.4], ['couchée, barres de Chrome', 1333, 630, 9.5],
    ['debout, plein écran', 800, 1333, 8], ['debout, barres de Chrome', 800, 1160, 8],
    ['couchée, zoom 125 %', 1066, 640, 0], ['couchée, zoom 150 %', 889, 533, 0], ['petite A7 Lite', 1005, 600, 0],
    ['iPhone 16e, installé', 390, 844, 8.2, [47, 34]], ['iPhone 16e, Safari', 390, 664, 6.4, [0, 0]],
    ['iPhone 16e, Safari sous iOS 27', 390, 699, 7, [0, 0]], ['iPhone 16e couché, installé', 844, 390, 0, [0, 21]],
    ['iPhone 16e couché, Safari', 844, 326, 0, [0, 20]]
  ];
  const messages = ['Touchez deux tuiles identiques.', 'Touchez maintenant la même tuile.', 'Touchez maintenant une autre saison.', 'Bien vu ! Série de caractères ×12.',
    'Pas la même. Cherchez plutôt celle-ci.', 'Pas la même. Cherchez une autre saison.', 'Bloquée : une autre est posée dessus.', 'Bloquée à gauche et à droite.',
    'Touchez les deux cadres bleus.', 'Touchez l’autre cadre bleu.', 'Sa pareille est bloquée. Voici une autre paire.', 'Ces deux saisons vont ensemble.',
    'Le mélange est annulé.', 'Les deux tuiles sont revenues.', 'J’ai remis 4 tuiles et tout mélangé.',
    'Plus qu’une minute !', 'Le temps est écoulé.', 'Limite dès la prochaine partie.'];
  await Promise.all(cas.map(async ([nom, width, height, mini, tel]) => { for (const plateau of tel ? ['telpetit', 'telgrand'] : ['petit', 'grand']) {
    const page = await ouvrir({ options: (tel ? telephone : tablette)(width, height), plateau, preparer: () => {
      const l = Array.from({ length: 5 }, () => ({ nom: 'Marie-Antoinette', points: 123456, niveau: 'difficile', date: Date.UTC(2026, 8, 28) }));
      localStorage.setItem('mahjong-solitaire:scores', JSON.stringify({ grand: l, petit: l, telgrand: l, telpetit: l }));
    } });
    // Encoche et barre d'accueil de l'iPhone.
    if (tel) await page.cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: tel[0], bottom: tel[1], left: width > height ? 47 : 0, right: width > height ? 47 : 0 } });
    await page.waitForTimeout(100);
    const m = await page.evaluate((messages) => {
      const boites = (s) => [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect());
      const t = document.querySelector('#table').getBoundingClientRect(), b = boites('.panneau .bouton');
      const debords = [], c = document.querySelector('.consigne'), msg = document.querySelector('#message');
      // Panneau au plus rempli : grand score, longue série au nom le plus long.
      document.querySelector('#points b').textContent = '123 456';
      document.querySelector('#possibles').textContent = '12 paires possibles';
      document.querySelector('#temps').hidden = false; document.querySelector('#temps').textContent = 'Fin dans 10:00'; document.querySelector('#temps').classList.add('bientot');
      document.querySelector('#serie').classList.remove('vide');
      document.querySelector('#serie-image').innerHTML = globalThis.Tuiles.image('m3');
      document.querySelector('#serie-n').textContent = '×12'; document.querySelector('#serie-nom').textContent = 'Caractères';
      for (const s of ['#points', '#temps', '#compte', '#possibles', '#serie']) {
        const e = document.querySelector(s);
        // Sur téléphone, le temps prend la place des paires possibles : on regarde alors l'un puis l'autre.
        document.querySelector('#temps').hidden = s === '#possibles' && getComputedStyle(e).display === 'none';
        const q = e.getBoundingClientRect();
        if (e.scrollWidth > e.clientWidth || q.top < 0 || q.right > innerWidth || q.height < 10) debords.push(s);
      }
      const essai = (texte) => {
        msg.textContent = texte;
        const z = c.getBoundingClientRect(), q = msg.getBoundingClientRect();
        if (q.bottom > z.bottom + 1 || q.top < z.top - 1 || q.right > innerWidth || msg.scrollWidth > msg.clientWidth) debords.push(texte);
      };
      document.querySelector('#temps').hidden = false;
      messages.forEach(essai);
      return {
        debords, tuile: boites('.t')[0].width * 80 / 90,
        dedans: boites('.t').every((q) => q.left >= t.left && q.right <= t.right && q.top >= t.top && q.bottom <= t.bottom),
        boutons: b.every((q) => q.left >= 0 && q.right <= innerWidth && q.top >= 0 && q.bottom <= innerHeight && q.height >= 48),
        ecart: Math.min(...b.flatMap((p, i) => b.slice(i + 1).map((q) => Math.max(q.top - p.bottom, p.top - q.bottom, q.left - p.right, p.left - q.right)))),
        police: Math.min(...['#message', '#compte', '#possibles', '#serie-nom', '#b-indice', '#b-menu'].map((s) => parseFloat(getComputedStyle(document.querySelector(s)).fontSize)))
      };
    }, tel ? (width > height ? [...messages, 'Tenez le téléphone debout : les tuiles seront plus grandes.'] : messages)
      : height > width ? [...messages, 'Couchez la tablette : les tuiles seront plus grandes.'] : messages);
    const ou = `${nom}, ${plateau} plateau`, mm = m.tuile * (tel ? MM_TEL : MM);
    assert.deepEqual(m.debords, [], `${ou} : consigne qui déborde`);
    assert.ok(m.dedans, `${ou} : tuiles hors de la table`);
    assert.ok(m.boutons, `${ou} : boutons`);
    assert.ok(m.ecart >= 8, `${ou} : boutons trop proches (${m.ecart})`);
    assert.ok(m.police >= (tel ? 17 : 19), `${ou} : texte de ${m.police}px`);
    assert.ok(mm >= mini, `${ou} : tuiles de ${mm.toFixed(1)} mm`);
    if (mini) console.log(`${ou} : tuiles de ${mm.toFixed(1)} × ${(mm * 1.25).toFixed(1)} mm`);
    if (plateau.endsWith('petit')) for (const d of ['d-accueil', 'd-nouvelle', 'd-blocage', 'd-victoire', 'd-limite', 'd-scores', 'd-menu', 'd-regles', 'd-familles', 'd-recommencer']) {
      const f = await page.evaluate((id) => {
        document.querySelectorAll('dialog[open]').forEach((x) => x.close());
        const limite = id === 'd-limite', e = document.getElementById(limite ? 'd-victoire' : id);
        if (id === 'd-menu') document.getElementById('texte-stats').textContent = 'Partie en cours : plateau classique, niveau difficile. Parties gagnées : 128.';
        if (id === 'd-nouvelle') document.getElementById('texte-nouvelle').hidden = document.getElementById('garder').hidden = false;
        if (id === 'd-victoire' || limite) {
          document.getElementById('suite-victoire').hidden = limite; document.getElementById('suite-limite').hidden = !limite;
          document.getElementById('bonus-victoire').textContent = limite ? '' : 'dont 20 576 de rapidité';
          document.getElementById('points-victoire').textContent = '123 456 points';
          document.getElementById('texte-victoire').textContent = 'Votre plus longue série : ×12. Votre record au niveau difficile : 123 456 points. C’est votre 128e partie gagnée. Temps : 1:12:34.';
        }
        if (limite) {
          document.getElementById('t-victoire').textContent = 'Les 10 minutes sont passées';
          document.getElementById('texte-victoire').textContent = 'Il restait 142 tuiles. Votre plus longue série : ×12. Votre record au niveau difficile : 123 456 points.';
        }
        e.showModal();
        return [e.scrollHeight - e.clientHeight, e.scrollWidth - e.clientWidth];
      }, d);
      assert.ok(f[0] <= 1 && f[1] <= 1, `${nom} : ${d} défile de ${f}`);
    }
    await page.context().close();
  } }));
});

test('téléphone : ses propres plateaux, sans plein écran, et la consigne suit le sens de l’appareil', async () => {
  const proposes = (page) => page.evaluate(() => [...new Set([...document.querySelectorAll('#d-accueil [data-plateau]')].map((b) => b.dataset.plateau))]);
  const tab = await ouvrir({ plateau: null }), page = await ouvrir({ plateau: null, options: telephone() });
  // L'iPhone corrigerait « Eve-line » de lui-même.
  assert.equal(await page.getAttribute('#nom', 'autocorrect'), 'off');
  assert.deepEqual(await proposes(tab), ['grand', 'petit']);
  assert.deepEqual(await proposes(page), ['telpetit', 'telgrand']);
  await page.tap('#accueil-debut ' + bouton('telpetit', 'moyen')); await page.waitForTimeout(1300);
  assert.equal(await texte(page, '#message'), 'Touchez deux tuiles identiques.');
  await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(400);
  assert.equal(await texte(page, '#message'), 'Tenez le téléphone debout : les tuiles seront plus grandes.');
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(400);
  assert.equal(await texte(page, '#message'), 'Touchez deux tuiles identiques.');
  await page.tap('#b-indice'); for (const i of await montrees(page)) await toucher(page, i);
  assert.equal(await reste(page), 70);
  await page.reload(); await page.waitForTimeout(700);
  assert.match(await texte(page, '#texte-reprise'), /il reste 70 tuiles/);
  await page.tap('#accueil-reprise [data-action="fermer"]'); await page.waitForTimeout(400);
  assert.equal(await page.locator('.t:not(.otee)').count(), 70);
  assert.deepEqual([...tab.erreurs, ...page.erreurs], []);
});

test('mémoire du navigateur bloquée : le jeu marche et prévient', async () => {
  const page = await ouvrir({ preparer: () => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('refusé', 'SecurityError'); } }) });
  await page.tap('#b-indice');
  for (const i of await montrees(page)) await toucher(page, i);
  assert.match(await texte(page, '#compte'), /70/);
  await page.tap('#b-menu');
  assert.ok(await page.locator('#sans-memoire').isVisible());
  assert.deepEqual(page.erreurs, []);
});

test('installation : Chrome la propose, puis le jeu s’ouvre sans connexion et garde la partie', async () => {
  const types = { html: 'text/html; charset=utf-8', js: 'text/javascript', webmanifest: 'application/manifest+json', png: 'image/png' };
  const serveur = createServer((q, r) => {
    const f = q.url === '/' ? 'index.html' : q.url.slice(1);
    try { const d = readFileSync(new URL('../' + f, import.meta.url)); r.setHeader('content-type', types[f.split('.').pop()]); r.end(d); }
    catch { r.statusCode = 404; r.end(); }
  });
  await new Promise((ok) => serveur.listen(0, 'localhost', ok));
  const contexte = await nav.newContext(tablette()), page = await contexte.newPage(), erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  try {
    await page.goto(`http://localhost:${serveur.address().port}/`);
    await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(800);
    const cdp = await contexte.newCDPSession(page);
    const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
    assert.deepEqual(installabilityErrors.filter((e) => e.errorId !== 'in-incognito'), []);
    await page.tap('#accueil-debut ' + bouton('petit', 'facile')); await page.waitForTimeout(1300);
    await page.tap('#b-indice');
    for (const i of await montrees(page)) await toucher(page, i);
    serveur.close(); serveur.closeAllConnections();
    await contexte.setOffline(true);
    await page.reload(); await page.waitForTimeout(700);
    assert.match(await texte(page, '#texte-reprise'), /il reste 70 tuiles/);
    assert.deepEqual(erreurs, []);
  } finally { serveur.close(); await contexte.close(); }
});
