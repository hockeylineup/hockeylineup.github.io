'use strict';
// Une liste de l'Administration : un clic sur le titre d'une colonne la classe
// (un second inverse l'ordre), une ligne de filtres dessous. Le tri et les
// filtres se retiennent dans ce navigateur, d'une visite à l'autre.
// Chargé avant admin.js, qui fournit el, date et tableau.

const CLE_FILTRES = 'admin-filtres';

function lireFiltresRetenus() {
  try {
    const lus = JSON.parse(localStorage.getItem(CLE_FILTRES));
    return lus && typeof lus === 'object' ? lus : {};
  } catch (e) { return {}; }
}

// Par liste : { tri, inverse, filtres }, tri et filtres au titre de leur
// colonne, pour survivre à une colonne ajoutée. Les Finances y ont les leurs.
const filtresRetenus = lireFiltresRetenus();

function retenirFiltres() {
  try { localStorage.setItem(CLE_FILTRES, JSON.stringify(filtresRetenus)); } catch (e) { /* bloqué */ }
}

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
// `epinglee(x)` : toujours en haut, même si un filtre l'écarterait.
function listeTriable(cle, colonnes, donnees, ouvrir, epinglee = () => false) {
  const reglage = filtresRetenus[cle] ??= { tri: null, inverse: false, filtres: {} };
  const corps = el('tbody', {});
  const compte = el('p', { classe: 'doux', role: 'status' });
  const enListe = (c, x) => [c.valeur(x)].flat().filter((v) => v !== null && v !== undefined && v !== '');
  const texteDe = (c, x) => {
    const montre = c.montre ? c.montre(x) : c.valeur(x);
    return montre instanceof Node || Array.isArray(montre) ? enListe(c, x).join(' ') : String(montre ?? '');
  };
  const passe = (c, x) => {
    const f = reglage.filtres[c.titre];
    if (!f) return true;
    return c.filtre === 'choix' ? enListe(c, x).map(String).includes(f) : sansAccent(texteDe(c, x)).includes(sansAccent(f));
  };
  const rendre = () => {
    const vues = donnees.filter((x) => epinglee(x) || colonnes.every((c) => passe(c, x)));
    const c = colonnes.find((col) => col.titre === reglage.tri);
    const cleTri = (x) => { const v = c.valeur(x); return Array.isArray(v) ? v.join(' ') : v; };
    if (c) vues.sort((a, b) => comparerValeurs(cleTri(a), cleTri(b), reglage.inverse));
    vues.sort((a, b) => epinglee(b) - epinglee(a));
    corps.replaceChildren(...vues.map((x) => el('tr', ouvrir ? { classe: 'cliquable', onclick: () => ouvrir(x) } : {},
      colonnes.map((col) => el('td', {}, [col.montre ? col.montre(x) : col.valeur(x)].flat())))));
    compte.textContent = vues.length === donnees.length ? '' : vues.length + ' sur ' + donnees.length;
    entetes.forEach((th, i) => th.setAttribute('aria-sort',
      reglage.tri !== colonnes[i].titre ? 'none' : reglage.inverse ? 'descending' : 'ascending'));
  };
  const trier = (c) => {
    reglage.inverse = reglage.tri === c.titre && !reglage.inverse;
    reglage.tri = c.titre;
    retenirFiltres();
    rendre();
  };
  const filtrer = (c) => (ev) => {
    reglage.filtres[c.titre] = ev.target.value.trim();
    retenirFiltres();
    rendre();
  };
  const entetes = colonnes.map((c) => el('th', { scope: 'col' },
    el('button', { type: 'button', classe: 'tri', onclick: () => trier(c) }, c.titre)));
  const champFiltre = (c) => {
    if (!c.filtre) return null;
    const nom = { 'aria-label': 'Filtrer : ' + c.titre };
    const choix = c.filtre === 'choix' ? [...new Set(donnees.flatMap((x) => enListe(c, x).map(String)))].sort(collation.compare) : [];
    if (c.filtre === 'choix' && choix.length <= CHOIX_MAX) {
      // Le choix gardé peut ne plus exister dans la nouvelle liste.
      if (!choix.includes(reglage.filtres[c.titre])) reglage.filtres[c.titre] = '';
      return el('select', { ...nom, onchange: filtrer(c) }, el('option', { value: '' }, 'Tous'),
        choix.map((v) => el('option', { value: v, selected: v === reglage.filtres[c.titre] }, v)));
    }
    return el('input', { ...nom, type: 'search', placeholder: 'Filtrer', value: reglage.filtres[c.titre] || '', oninput: filtrer(c) });
  };
  const filtres = el('tr', { classe: 'filtres' }, colonnes.map((c) => el('td', {}, champFiltre(c))));
  rendre();
  return el('div', {}, compte, el('div', { classe: 'table triable' },
    el('table', {}, el('thead', {}, el('tr', {}, entetes), filtres), corps)));
}
