'use strict';
// Une liste de l'Administration : un clic sur le titre d'une colonne la classe
// (un second inverse l'ordre), une ligne de filtres dessous. Le tri et les
// filtres se gardent quand on ouvre une ligne puis revient.
// Chargé avant admin.js, qui fournit el, date et tableau.

// Par liste : { tri, inverse, filtres }, le temps de la page.
const reglagesListes = {};

// Peu de choix : un menu les montre tous. Au-delà, on tape.
const CHOIX_MAX = 20;

const collation = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });
const sansAccent = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Le vide va toujours à la fin, dans les deux sens.
function comparerValeurs(a, b, inverse) {
  const vide = (v) => v === null || v === undefined || v === '';
  if (vide(a) || vide(b)) return vide(a) - vide(b);
  const sens = typeof a === 'number' && typeof b === 'number' ? a - b : collation.compare(String(a), String(b));
  return inverse ? -sens : sens;
}

// `colonnes` : { titre, valeur(x), montre(x)?, filtre? }. `valeur` classe la
// ligne ; `montre` rend la cellule si elle diffère. `filtre` : 'texte',
// 'choix' (`valeur` peut alors rendre une liste de choix), ou rien.
function listeTriable(cle, colonnes, donnees, ouvrir) {
  const reglage = reglagesListes[cle] ??= { tri: null, inverse: false, filtres: {} };
  const corps = el('tbody', {});
  const compte = el('p', { classe: 'doux', role: 'status' });
  const enListe = (c, x) => [c.valeur(x)].flat().filter((v) => v !== null && v !== undefined && v !== '');
  const texteDe = (c, x) => {
    const montre = c.montre ? c.montre(x) : c.valeur(x);
    return montre instanceof Node || Array.isArray(montre) ? enListe(c, x).join(' ') : String(montre ?? '');
  };
  const passe = (c, i, x) => {
    const f = reglage.filtres[i];
    if (!f) return true;
    return c.filtre === 'choix' ? enListe(c, x).map(String).includes(f) : sansAccent(texteDe(c, x)).includes(sansAccent(f));
  };
  const rendre = () => {
    const vues = donnees.filter((x) => colonnes.every((c, i) => passe(c, i, x)));
    const c = colonnes[reglage.tri];
    const cleTri = (x) => { const v = c.valeur(x); return Array.isArray(v) ? v.join(' ') : v; };
    if (c) vues.sort((a, b) => comparerValeurs(cleTri(a), cleTri(b), reglage.inverse));
    corps.replaceChildren(...vues.map((x) => el('tr', ouvrir ? { classe: 'cliquable', onclick: () => ouvrir(x) } : {},
      colonnes.map((col) => el('td', {}, [col.montre ? col.montre(x) : col.valeur(x)].flat())))));
    compte.textContent = vues.length === donnees.length ? '' : vues.length + ' sur ' + donnees.length;
    entetes.forEach((th, i) => th.setAttribute('aria-sort',
      reglage.tri !== i ? 'none' : reglage.inverse ? 'descending' : 'ascending'));
  };
  const trier = (i) => {
    reglage.inverse = reglage.tri === i && !reglage.inverse;
    reglage.tri = i;
    rendre();
  };
  const filtrer = (i) => (ev) => { reglage.filtres[i] = ev.target.value.trim(); rendre(); };
  const entetes = colonnes.map((c, i) => el('th', { scope: 'col' },
    el('button', { type: 'button', classe: 'tri', onclick: () => trier(i) }, c.titre)));
  const champFiltre = (c, i) => {
    if (!c.filtre) return null;
    const nom = { 'aria-label': 'Filtrer : ' + c.titre };
    const choix = c.filtre === 'choix' ? [...new Set(donnees.flatMap((x) => enListe(c, x).map(String)))].sort(collation.compare) : [];
    if (c.filtre === 'choix' && choix.length <= CHOIX_MAX) {
      // Le choix gardé peut ne plus exister dans la nouvelle liste.
      if (!choix.includes(reglage.filtres[i])) reglage.filtres[i] = '';
      return el('select', { ...nom, onchange: filtrer(i) }, el('option', { value: '' }, 'Tous'),
        choix.map((v) => el('option', { value: v, selected: v === reglage.filtres[i] }, v)));
    }
    return el('input', { ...nom, type: 'search', placeholder: 'Filtrer', value: reglage.filtres[i] || '', oninput: filtrer(i) });
  };
  const filtres = el('tr', { classe: 'filtres' }, colonnes.map((c, i) => el('td', {}, champFiltre(c, i))));
  rendre();
  return el('div', {}, compte, el('div', { classe: 'table triable' },
    el('table', {}, el('thead', {}, el('tr', {}, entetes), filtres), corps)));
}
