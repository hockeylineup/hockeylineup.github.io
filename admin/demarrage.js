'use strict';
// Administration ▸ Démarrage (Vincent, 20 décembre 2026) : l'aide aux
// gérants dont la ligue est encore vide — cartes du fil et courriels. Tout
// vit dans `parametres_systeme` (préfixe `demarrage_`) ; `admin_demarrage`
// lit les réglages, les ligues vides et les courriels partis.
// Chargé avant admin.js, qui fournit el, rpc, agir, dire, tableau et date.

const AIDE_DEMARRAGE = '{prenom}, {ligue} et {etape} sont remplacés. Une ligne vide commence un paragraphe.';
const ETAPES_DEMARRAGE = { saison: 'Aucune saison', joueurs: 'Aucun joueur', match: 'Aucun match' };

// Enregistre les champs modifiés d'un bloc.
async function enregistrerDemarrage(champs) {
  try {
    for (const { cle, champ, initial, entier } of champs) {
      const v = entier ? parseInt(champ.value, 10) : champ.value;
      if (entier && !Number.isFinite(v)) throw new Error('Un nombre de jours, s’il vous plaît.');
      if (v !== initial) await rpc('admin_changer_parametre', { p_cle: 'demarrage_' + cle, p_valeur: v });
    }
    dire('Enregistré.');
    await afficher();
  } catch (e) { dire(e.message, true); }
}

function blocDemarrage(p, titre, lignes) {
  const champs = lignes.map(([cle, libelle, genre]) => {
    const champ = genre === 'long'
      ? el('textarea', { classe: 'texte-demarrage', rows: 7 })
      : el('input', genre === 'entier' ? { inputmode: 'numeric' } : {});
    champ.value = p[cle] ?? '';
    return { cle, libelle, champ, initial: p[cle], entier: genre === 'entier' };
  });
  return el('div', { classe: 'fiche' }, el('h3', {}, titre),
    el('div', { classe: 'grille' }, champs.filter((c) => !(c.champ instanceof HTMLTextAreaElement))
      .map((c) => el('label', {}, c.libelle, c.champ))),
    champs.filter((c) => c.champ instanceof HTMLTextAreaElement).map((c) => el('label', { classe: 'large' }, c.libelle, c.champ)),
    el('div', { classe: 'actions' }, el('button', { onclick: () => enregistrerDemarrage(champs) }, 'Enregistrer')));
}

function interrupteurDemarrage(cle, actif, titre, detail) {
  return el('label', { classe: 'case' }, el('input', { type: 'checkbox', checked: actif,
    onchange: (ev) => agir('admin_changer_parametre', { p_cle: 'demarrage_' + cle, p_valeur: ev.target.checked },
      titre + (ev.target.checked ? ' : activé.' : ' : désactivé.')) }),
    el('strong', {}, titre), el('span', { classe: 'doux' }, ' : ' + detail));
}

async function vueDemarrage() {
  const d = await rpc('admin_demarrage');
  const p = d.parametres;
  return el('section', {}, el('h2', {}, 'Démarrage'),
    el('p', { classe: 'doux' }, 'Aide aux gérants dont la ligue est encore vide.'),
    el('div', { classe: 'fiche' },
      interrupteurDemarrage('cartes_actives', p.cartes_actives, 'Cartes du fil', 'une carte par ligue vide, pour son gérant'),
      interrupteurDemarrage('courriels_actifs', p.courriels_actifs, 'Courriels', 'au créateur d’une ligue vide')),

    blocDemarrage(p, 'Fréquence (jours)', [
      ['jours_premier', 'Premier courriel, après la création', 'entier'],
      ['jours_relance', 'Relance, après la création (0 : aucune)', 'entier'],
      ['jours_inactivite', 'Sans activité du gérant depuis', 'entier'],
      ['jours_carte', 'Retour d’une carte masquée', 'entier'],
    ]),
    blocDemarrage(p, 'Carte du fil', [['carte_fr', 'Texte'], ['carte_en', 'Texte (anglais)']]),
    el('p', { classe: 'doux' }, AIDE_DEMARRAGE),
    blocDemarrage(p, 'Premier courriel', [
      ['c1_sujet_fr', 'Sujet'], ['c1_sujet_en', 'Sujet (anglais)'],
      ['c1_corps_fr', 'Texte', 'long'], ['c1_corps_en', 'Texte (anglais)', 'long'],
    ]),
    blocDemarrage(p, 'Relance', [
      ['c2_sujet_fr', 'Sujet'], ['c2_sujet_en', 'Sujet (anglais)'],
      ['c2_corps_fr', 'Texte', 'long'], ['c2_corps_en', 'Texte (anglais)', 'long'],
    ]),
    el('p', { classe: 'doux' }, 'Le bouton « Écrire à l’équipe », info@espaceligue.ca et le lien de désabonnement s’ajoutent à chaque courriel.'),

    el('h3', {}, 'Ligues à démarrer'),
    d.ligues.length ? tableau(['Créée', 'Ligue', 'Gérant', 'Manque', 'Courriels'], d.ligues.map((l) => el('tr', {},
      el('td', {}, date(l.cree_le)), el('td', {}, l.ligue), el('td', {}, [l.gerant, l.courriel].filter(Boolean).join(' · ')),
      el('td', {}, ETAPES_DEMARRAGE[l.etape] || l.etape), el('td', {}, l.courriels))))
      : el('p', { classe: 'doux' }, 'Aucune.'),

    el('h3', {}, 'Courriels envoyés (30 jours)'),
    el('p', { classe: 'doux' }, d.en_attente + ' en attente d’envoi.'),
    d.envoyes.length ? tableau(['Envoyé', 'Ligue', 'Courriel', 'Destinataire'], d.envoyes.map((c) => el('tr', {},
      el('td', {}, date(c.quand, true)), el('td', {}, c.ligue), el('td', {}, c.rang === 1 ? 'Premier' : 'Relance'),
      el('td', {}, c.courriel))))
      : el('p', { classe: 'doux' }, 'Aucun.'));
}
