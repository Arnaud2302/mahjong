// Tests des règles et de la génération. Lancer depuis ce dossier : node --test moteur.test.mjs
// Le moteur est extrait d'index.html : c'est bien le code livré qui est testé.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
(0, eval)(html.match(/<script id="moteur">([\s\S]*?)<\/script>/)[1]);
const { petit, grand, telpetit, telgrand, vontEnsemble, hasard, famille, NIVEAUX, POINTS, valeurDuCoup, serieEnCours, score, rapidite } = globalThis.Mahjong;
const PLATEAUX = { petit, grand, telpetit, telgrand };

const plein = (M) => new Array(M.N).fill(true);
const seules = (M, ...idx) => { const p = new Array(M.N).fill(false); idx.forEach((i) => (p[i] = true)); return p; };
const a = (M, x, y, z) => {
  const i = M.places.findIndex((p) => p.x === x && p.y === y && p.z === z);
  assert.notEqual(i, -1, `pas d'emplacement en ${x},${y},${z}`);
  return i;
};
const compter = (liste) => liste.reduce((n, t) => ({ ...n, [t]: (n[t] || 0) + 1 }), {});
/* Rejoue une solution en vérifiant chaque coup avec les règles du jeu. */
function rejouer(M, faces, presentes, solution) {
  const p = presentes.slice();
  for (const [i, j] of solution) {
    assert.ok(i !== j && M.estLibre(i, p) && M.estLibre(j, p), 'tuile non libre');
    assert.ok(vontEnsemble(faces[i], faces[j]), `${faces[i]} et ${faces[j]} ne vont pas ensemble`);
    p[i] = p[j] = false;
  }
  return p.filter(Boolean).length;
}

test('plateaux : 72 tuiles en 2 couches, et 144 tuiles en 5 couches (87, 36, 16, 4, 1)', () => {
  const couches = (M) => [0, 1, 2, 3, 4].map((z) => M.places.filter((p) => p.z === z).length);
  assert.deepEqual(couches(petit), [43, 29, 0, 0, 0]);
  assert.deepEqual(couches(grand), [87, 36, 16, 4, 1]);
});

test('plateaux de téléphone : mêmes nombres de tuiles, plus hauts que larges', () => {
  for (const [M, N, colonnes, rangees] of [[telpetit, 72, 6, 6], [telgrand, 144, 7, 8]]) {
    assert.equal(M.N, N);
    assert.deepEqual([Math.max(...M.places.map((p) => p.x)) / 2 + 1, Math.max(...M.places.map((p) => p.y)) / 2 + 1], [colonnes, rangees]);
    assert.ok(100 * rangees > 80 * colonnes);
  }
});

for (const [nom, M] of Object.entries(PLATEAUX)) {
  test(`${nom} : emplacements distincts, sans chevauchement, et tuiles hautes soutenues`, () => {
    assert.equal(new Set(M.places.map((p) => `${p.x},${p.y},${p.z}`)).size, M.N);
    M.places.forEach((p, i) => {
      M.places.forEach((q, j) => {
        if (i < j && p.z === q.z) assert.ok(Math.abs(p.x - q.x) >= 2 || Math.abs(p.y - q.y) >= 2);
      });
      if (!p.z) return;
      const appui = M.places.filter((q) => q.z === p.z - 1).reduce((s, q) =>
        s + Math.max(0, 2 - Math.abs(p.x - q.x)) * Math.max(0, 2 - Math.abs(p.y - q.y)), 0);
      assert.equal(appui, 4);
    });
  });

  /* La difficulté est remesurée avec un autre hasard que celui de la génération. */
  test(`${nom} : 100 donnes par niveau, toutes gagnables, et des niveaux bien séparés`, () => {
    const chance = {};
    for (const niveau of NIVEAUX) {
      let total = 0;
      for (let g = 1; g <= 100; g++) {
        const d = M.nouvelleDonne(g, niveau);
        assert.equal(d.faces.filter(Boolean).length, M.N);
        assert.equal(rejouer(M, d.faces, plein(M), d.solution), 0, `donne ${g}`);
        assert.ok(Object.values(compter(d.faces.map(famille))).every((n) => n % 2 === 0));
        total += M.chanceAuHasard(d.faces, hasard(g * 31), 40);
      }
      chance[niveau] = total / 100;
      assert.deepEqual(M.nouvelleDonne(42, niveau), M.nouvelleDonne(42, niveau));
    }
    console.log(`${nom} : parties gagnées en jouant au hasard, sans mélange :`,
      NIVEAUX.map((n) => `${n} ${Math.round(100 * chance[n])} %`).join(', '));
    assert.ok(chance.facile > .62 && chance.moyen > .4 && chance.moyen < .6 && chance.difficile < .22);
  });

  test(`${nom} : 500 mélanges en cours de partie, mêmes tuiles et solution valable`, () => {
    let faits = 0;
    for (let g = 1; g <= 500; g++) {
      const { faces } = M.nouvelleDonne(g), p = plein(M), alea = hasard(g * 7);
      for (let coups = Math.floor(alea() * M.N / 2); coups > 0; coups--) {
        const l = M.pairesJouables(faces, p);
        if (!l.length) break;
        const [i, j] = l[Math.floor(alea() * l.length)];
        p[i] = p[j] = false;
      }
      const m = M.melanger(faces, p, g);
      if (!m) continue;
      const restantes = (f) => f.filter((_, i) => p[i]).sort();
      assert.deepEqual(restantes(m.faces), restantes(faces));
      assert.equal(rejouer(M, m.faces, p, m.solution), 0);
      faits++;
    }
    assert.ok(faits > 450, `${faits} mélanges sur 500`);
  });

  test(`${nom} : les indices sont jouables et mènent à la victoire`, () => {
    let trouvees = 0;
    for (let g = 1; g <= 50; g++) {
      const { faces } = M.nouvelleDonne(g), l = M.pairesJouables(faces, plein(M));
      for (const [i, j] of l) assert.ok(M.estLibre(i, plein(M)) && M.estLibre(j, plein(M)) && vontEnsemble(faces[i], faces[j]));
      const s = M.suiteGagnante(faces, plein(M), hasard(g), 400);
      if (s) { assert.equal(rejouer(M, faces, plein(M), s), 0); trouvees++; }
      const imposee = l[0], s2 = M.suiteGagnante(faces, plein(M), hasard(g), 100, imposee);
      if (s2) assert.deepEqual(s2[0], imposee);
    }
    assert.ok(trouvees >= 45, `${trouvees} sur 50`);
  });
}

test('paquets : vrai jeu de 144 tuiles ; en facile, moitié moins de dessins', () => {
  for (const [M, dessins] of [[petit, 16], [grand, 34], [telpetit, 16], [telgrand, 34]]) for (const niveau of NIVEAUX) {
    const c = compter(M.creerPaquet(niveau, hasard(1))), facile = niveau === 'facile';
    const autres = Object.keys(c).filter((t) => !'fs'.includes(t[0]));
    for (const l of 'fs') for (let n = 1; n <= 4; n++) assert.equal(c[l + n], 1);
    assert.equal(autres.length, facile ? dessins / 2 : dessins);
    assert.ok(autres.every((t) => c[t] === (facile ? 8 : 4)));
    assert.equal(Object.values(c).reduce((s, n) => s + n), M.N);
  }
});

test('associations : identiques, ou deux fleurs, ou deux saisons', () => {
  assert.ok(vontEnsemble('c5', 'c5') && vontEnsemble('f1', 'f3') && vontEnsemble('s2', 's4'));
  assert.ok(!vontEnsemble('c5', 'c6') && !vontEnsemble('c5', 'b5') && !vontEnsemble('v1', 'v2') && !vontEnsemble('f1', 's1'));
});

test('bonus de rapidité : 20 % au plus, en baisse régulière, jamais négatif', () => {
  const min = 60000;
  assert.deepEqual(rapidite(50000, 0, 144), { taux: 20, points: 10000 });
  assert.deepEqual(rapidite(50000, 9 * min, 144), { taux: 14, points: 7000 });
  assert.deepEqual(rapidite(50000, 15 * min, 144), { taux: 10, points: 5000 });
  assert.deepEqual(rapidite(10000, 7.5 * min, 72), { taux: 10, points: 1000 });   // moitié moins de tuiles, moitié moins de temps
  for (const N of [72, 144]) {
    let avant = 20;
    for (let t = 0; t <= 200; t++) {
      const { taux, points } = rapidite(40000, t * min / 2, N);
      assert.ok(taux <= avant && taux >= 0 && points === 400 * taux);
      avant = taux;
    }
    assert.equal(avant, 0);
  }
});

test('séries et points : famille × tuiles restantes × longueur de la série', () => {
  assert.deepEqual(POINTS, { m: 2, c: 4, b: 6, v: 8, d: 10, f: 12, s: 14 });
  const h = [];
  const jouer = (face, restantes) => { const v = valeurDuCoup(h, face, restantes); h.push({ a: 0, b: 1, ...v }); return [v.serie, v.points]; };
  assert.equal(serieEnCours(h), null);
  assert.deepEqual(jouer('m8', 144), [1, 288]);
  assert.deepEqual(jouer('m3', 142), [2, 568]);
  assert.equal(score(h), 856);
  assert.deepEqual(jouer('m1', 140), [3, 840]);
  h.push({ faces: [] });                                  // un mélange n'interrompt pas la série
  assert.deepEqual(serieEnCours(h), { cat: 'm', n: 3 });
  assert.deepEqual(jouer('b1', 138), [1, 828]);           // une autre famille en commence une nouvelle
  assert.deepEqual(jouer('v2', 136), [1, 1088]);          // vents et dragons : deux familles distinctes
  assert.deepEqual(jouer('d2', 134), [1, 1340]);
  assert.deepEqual(jouer('f1', 132), [1, 1584]);
  assert.deepEqual(jouer('f4', 130), [2, 3120]);
  assert.deepEqual(jouer('s2', 128), [1, 1792]);
  // Partie enregistrée par une version précédente, sans points : elle reste jouable.
  assert.equal(score([{ a: 1, b: 2 }]), 0);
  assert.equal(serieEnCours([{ a: 1, b: 2 }]), null);
});

test('tuile recouverte : même en partie, elle n’est pas libre', () => {
  const sommet = a(grand, 13, 7, 4);
  for (const [x, y] of [[12, 6], [14, 6], [12, 8], [14, 8]]) {
    const dessous = a(grand, x, y, 3);
    assert.equal(grand.etatTuile(dessous, seules(grand, dessous, sommet)).recouverte, true);
    assert.equal(grand.estLibre(dessous, seules(grand, dessous)), true);
  }
});

test('tuile coincée : bloquée des deux côtés seulement', () => {
  const g = a(grand, 4, 0, 0), m = a(grand, 6, 0, 0), d = a(grand, 8, 0, 0);
  assert.equal(grand.estLibre(m, seules(grand, g, m, d)), false);
  assert.equal(grand.estLibre(m, seules(grand, g, m)), true);
  assert.equal(grand.estLibre(m, seules(grand, m, d)), true);
});

test('tuiles décalées d’une demi-case : elles bloquent les deux rangées voisines', () => {
  const aile = a(grand, 0, 7, 0), droite = a(grand, 26, 7, 0), bout = a(grand, 28, 7, 0);
  for (const y of [6, 8]) {
    const t = a(grand, 2, y, 0), suivante = a(grand, 4, y, 0);
    assert.equal(grand.estLibre(t, seules(grand, t, suivante, aile)), false);
    assert.equal(grand.estLibre(t, seules(grand, t, suivante)), true);
  }
  assert.equal(grand.estLibre(droite, seules(grand, a(grand, 24, 6, 0), droite, bout)), false);
  assert.equal(grand.estLibre(droite, seules(grand, a(grand, 22, 6, 0), droite, bout)), true);
});

test('mélange impossible : deux tuiles empilées', () => {
  const haut = a(grand, 13, 7, 4), bas = a(grand, 12, 6, 3), faces = new Array(144).fill(null);
  faces[haut] = faces[bas] = 'c1';
  assert.equal(grand.melanger(faces, seules(grand, haut, bas), 1), null);
  assert.equal(grand.nombrePaires(faces, seules(grand, haut, bas)), 0);
});
