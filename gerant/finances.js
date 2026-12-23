// « Finances » de l'Espace gérant : tout l'argent d'une saison, pour le gérant
// titulaire (20 novembre 2026). Pendant de VueFinancesLigue (iOS) : la base
// fait tout (`finances_ligue`, `enregistrer_ecriture_ligue`,
// `supprimer_ecriture_ligue`) et refuse les autres comptes.
'use strict';

const CATEGORIES_DEPENSES = [['glace', tr('Glace')], ['arbitres', tr('Arbitres')], ['equipement', tr('Équipement')], ['autre', tr('Autre')]];
const fin = { saison: null };
const argent = (c) => (c / 100).toLocaleString(LOCALE, { style: 'currency', currency: 'CAD' });
const motif = (d) => d.motif === 'frais_saison' ? tr('Frais de saison')
  : d.motif === 'remplacement' ? tr('Remplacement') : (d.description || tr('Autre'));

function vueFinances() {
  const boite = el('div');
  if (!etat.saisons.length) return [carte(tr('Finances'), el('p', { classe: 'doux' }, tr('Aucune saison.')))];
  if (!etat.saisons.some((s) => s.id === fin.saison)) fin.saison = etat.saisons[0].id;
  const choixSaison = el('select', { onchange: (e) => { fin.saison = e.target.value; chargerFinances(boite); } },
    etat.saisons.map((s) => el('option', { value: s.id }, s.nom)));
  choixSaison.value = fin.saison;
  chargerFinances(boite);
  return [el('label', null, tr('Saison'), choixSaison), boite];
}

async function chargerFinances(boite) {
  boite.replaceChildren(el('p', { classe: 'doux' }, tr('Chargement…')));
  try {
    const f = await rpc('finances_ligue', { p_ligue: etat.ligue, p_saison: fin.saison });
    boite.replaceChildren(...rendreFinances(f, boite).filter(Boolean));
  } catch (e) {
    boite.replaceChildren();
    dire(e.message, true);
  }
}

function rendreFinances(f, boite) {
  const t = f.totaux;
  const solde = t.encaisse_cents - t.depense_cents;
  const ligne = (a, b) => el('tr', null, el('td', null, a), el('td', { classe: 'montant' }, b));
  const totaux = carte(tr('Sommaire'), el('table', { classe: 'tableau-gerant' }, el('tbody', null,
    ligne(tr('Encaissé'), argent(t.encaisse_cents)), ligne(tr('À recevoir'), argent(t.a_recevoir_cents)),
    ligne(tr('Dépensé'), argent(t.depense_cents)), ligne(tr('À payer'), argent(t.a_payer_cents)),
    ligne(el('strong', null, tr('Solde')), el('strong', null, argent(solde))))));

  const tableDus = (titre, dus) => carte(titre, dus.length ? el('table', { classe: 'tableau-gerant' },
    el('thead', null, el('tr', null, ...[tr('Nom'), tr('Motif'), tr('Échéance'), tr('Montant'), tr('Reste'), ''].map((x) => el('th', null, x)))),
    el('tbody', null, dus.map((d) => el('tr', null,
      el('td', null, d.nom || tr('Compte supprimé')), el('td', null, motif(d)),
      el('td', { classe: d.reste_cents && d.echeance && d.echeance < new Date().toLocaleDateString('en-CA') ? 'retard' : '' },
         d.echeance || ''),
      el('td', { classe: 'montant' }, argent(d.montant_cents)),
      el('td', { classe: 'montant' }, d.reste_cents ? argent(d.reste_cents) : tr('Réglé')),
      el('td', null, f.paiement_manuel && d.reste_cents
        ? el('button', { type: 'button', onclick: () => noterPaiement(d, boite) }, tr('Noter un paiement')) : null)))))
    : el('p', { classe: 'doux' }, tr('Rien pour cette saison.')));

  const joueurs = f.dus.filter((d) => d.motif !== 'remplacement');
  const remplacements = f.dus.filter((d) => d.motif === 'remplacement');
  return [totaux, f.plan && (f.plan.frais_cents || f.plan.frais_gardien_cents) ? cartePlan(f, boite) : null, tableJoueurs(f, joueurs, boite), tableDus(tr('Remplacements'), remplacements),
    carte(tr('Dépenses et revenus'), formulaireEcriture(null, boite),
      f.ecritures.length ? el('table', { classe: 'tableau-gerant' }, el('tbody', null, f.ecritures.map((e) => el('tr', null,
        el('td', null, e.jour), el('td', null, (CATEGORIES_DEPENSES.find(([c]) => c === e.categorie) || [, ''])[1]),
        el('td', null, e.note || ''),
        el('td', { classe: 'montant' }, (e.sens === 'revenu' ? '+' : '−') + argent(e.montant_cents)),
        el('td', null, el('button', { type: 'button', onclick: () => supprimerEcriture(e, boite) }, tr('Supprimer')))))))
      : el('p', { classe: 'doux' }, tr('Aucune dépense.'))),
    el('p', null, el('button', { type: 'button', onclick: () => exporterCsv(f) }, tr('Exporter (CSV)')))];
}

function formulaireEcriture(e, boite) {
  const sens = el('select', null, el('option', { value: 'depense' }, tr('Dépense')), el('option', { value: 'revenu' }, tr('Revenu')));
  const cat = el('select', null, CATEGORIES_DEPENSES.map(([v, x]) => el('option', { value: v }, x)));
  const jour = el('input', { type: 'date', valeur: new Date().toLocaleDateString('en-CA'), 'aria-label': tr('Date') });
  const montant = el('input', { type: 'number', min: 0, step: '0.01', inputmode: 'decimal', placeholder: tr('Montant ($)') });
  const note = el('input', { type: 'text', maxlength: 300, placeholder: tr('Note') });
  return el('form', { classe: 'en-ligne', onsubmit: async (ev) => {
    ev.preventDefault();
    const cents = Math.round(Number(montant.value) * 100);
    if (!(cents > 0)) { dire(tr('Entre un montant.'), true); return; }
    try {
      await rpc('enregistrer_ecriture_ligue', { p_id: null, p_ligue: etat.ligue, p_saison: fin.saison, p_jour: jour.value || null,
        p_sens: sens.value, p_categorie: cat.value, p_montant_cents: cents, p_note: note.value });
      dire(tr('Enregistré.'), false, true);
      chargerFinances(boite);
    } catch (err) { dire(err.message, true); }
  } }, sens, cat, jour, montant, note, el('button', { type: 'submit' }, tr('Ajouter')));
}

async function supprimerEcriture(e, boite) {
  if (!confirm(tr('Supprimer cette entrée ?'))) return;
  try { await rpc('supprimer_ecriture_ligue', { p_id: e.id }); chargerFinances(boite); } catch (err) { dire(err.message, true); }
}

// Un paiement reçu, réparti sur les versements impayés, du plus ancien au
// plus récent : 500 $ d'un coup soldent 4 versements de 125 $ (21 novembre 2026).
async function noterPaiement(d, boite, versements) {
  const liste = (versements || [d]).filter((x) => x.reste_cents > 0);
  const total = liste.reduce((n, x) => n + x.reste_cents, 0);
  const saisi = prompt(tr('Montant reçu ($) de %@ :', d.nom || ''), (total / 100).toFixed(2));
  if (saisi == null) return;
  let cents = Math.min(Math.round(Number(saisi.replace(',', '.')) * 100), total);
  if (!(cents > 0)) { dire(tr('Entre un montant.'), true); return; }
  const methode = confirm(tr('Payé par Interac ? (Annuler = comptant)')) ? 'interac' : 'comptant';
  try {
    for (const x of liste) {
      if (cents <= 0) break;
      const part = Math.min(cents, x.reste_cents);
      await rest('POST', 'paiements', { du_id: x.id, ligue_id: etat.ligue, montant_cents: part, methode },
                 { Prefer: 'return=minimal' });
      cents -= part;
    }
    dire(tr('Paiement noté.'), false, true);
  } catch (err) { dire(err.message, true); }
  chargerFinances(boite);
}

function exporterCsv(f) {
  const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const lignes = [['Type', 'Date', 'Nom ou catégorie', 'Motif ou note', 'Montant', 'Reste'].map(q).join(',')];
  f.dus.forEach((d) => lignes.push([d.sens === 'entree' ? 'À recevoir' : 'À payer', d.cree_le.slice(0, 10), d.nom,
    motif(d), (d.montant_cents / 100).toFixed(2), (d.reste_cents / 100).toFixed(2)].map(q).join(',')));
  f.ecritures.forEach((e) => lignes.push([e.sens === 'revenu' ? 'Revenu' : 'Dépense', e.jour, e.categorie, e.note,
    (e.montant_cents / 100).toFixed(2), ''].map(q).join(',')));
  const lien = el('a', { href: URL.createObjectURL(new Blob(['﻿' + lignes.join('\n')], { type: 'text/csv' })),
                         download: 'finances.csv' });
  document.body.append(lien); lien.click(); lien.remove();
}

const MODALITES = [['unique', tr('Un paiement')], ['versements', tr('Versements')], ['mensuel', tr('Au mois')]];

// La modalité de la saison et ses dates, puis l'exception de chaque joueur.
function cartePlan(f, boite) {
  const p = f.plan;
  const modalite = el('select', null, MODALITES.map(([v, t]) => el('option', { value: v }, t)));
  modalite.value = p.modalite;
  const nb = el('input', { type: 'number', min: 2, max: 12, step: 1, valeur: p.nb_versements, 'aria-label': tr('Versements') });
  const choisir = el('input', { type: 'checkbox', checked: p.dates_choisies });
  const dates = el('div', { classe: 'en-ligne' });
  const remplirDates = () => {
    const n = modalite.value === 'versements' ? Number(nb.value) || 2 : p.dates.length;
    const vues = [...dates.querySelectorAll('input')].map((x) => x.value);
    dates.replaceChildren(...Array.from({ length: n }, (_, i) =>
      el('input', { type: 'date', valeur: vues[i] || p.dates[i] || p.dates[p.dates.length - 1] || '', 'aria-label': tr('Versement %@', i + 1) })));
    dates.hidden = !choisir.checked || modalite.value === 'unique';
    nb.hidden = modalite.value !== 'versements';
  };
  [modalite, nb, choisir].forEach((x) => x.addEventListener('change', remplirDates));
  remplirDates();
  const joueurs = el('table', { classe: 'tableau-gerant' }, el('tbody', null, f.joueurs.map((j) => {
    const m = el('select', null, el('option', { value: '' }, tr('Comme la saison')), MODALITES.map(([v, t]) => el('option', { value: v }, t)));
    m.value = j.modalite || '';
    const n = el('input', { type: 'number', min: 2, max: 12, step: 1, valeur: j.nb_versements || 2, 'aria-label': tr('Versements') });
    n.hidden = m.value !== 'versements';
    const changer = async () => {
      n.hidden = m.value !== 'versements';
      try {
        await rpc('regler_paiement_joueur', { p_saison: fin.saison, p_profil: j.profil_id, p_modalite: m.value || null,
                                              p_nb: m.value ? Number(n.value) || 2 : null });
        dire(tr('Enregistré.'), false, true);
        chargerFinances(boite);
      } catch (e) { dire(e.message, true); }
    };
    m.addEventListener('change', changer); n.addEventListener('change', changer);
    // Cas spécial : un montant choisi à la main (joueur arrivé en cours de saison).
    const sp = el('input', { type: 'checkbox', checked: j.special, 'aria-label': tr('Cas spécial') });
    const montant = el('input', { type: 'number', min: 0, step: '0.01', inputmode: 'decimal', placeholder: tr('Montant ($)'),
                                  valeur: j.montant_special_cents != null ? (j.montant_special_cents / 100).toFixed(2) : '' });
    montant.hidden = !j.special;
    const special = async () => {
      montant.hidden = !sp.checked;
      const cents = montant.value === '' ? null : Math.round(Number(montant.value) * 100);
      try {
        await rpc('regler_cas_special', { p_saison: fin.saison, p_profil: j.profil_id, p_special: sp.checked, p_montant_cents: cents });
        dire(tr('Enregistré.'), false, true);
        if (!sp.checked || cents != null) chargerFinances(boite);
      } catch (e) { dire(e.message, true); }
    };
    sp.addEventListener('change', special); montant.addEventListener('change', special);
    return el('tr', null, el('td', null, j.nom || tr('Compte supprimé'),
        j.special && j.montant_special_cents == null ? el('div', { classe: 'retard' }, tr('Montant à fixer')) : null),
      el('td', null, m, ' ', n),
      el('td', null, el('label', { classe: 'case' }, sp, tr('Cas spécial')), montant));
  })));
  return carte(tr('Paiement des frais'),
    el('form', { classe: 'champs', onsubmit: async (ev) => {
      ev.preventDefault();
      const choisies = choisir.checked && modalite.value !== 'unique' ? [...dates.querySelectorAll('input')].map((x) => x.value).filter(Boolean) : null;
      try {
        await rpc('regler_paiement_saison', { p_saison: fin.saison, p_modalite: modalite.value,
                                              p_nb: Number(nb.value) || 2, p_dates: choisies });
        dire(tr('Enregistré.'), false, true);
        chargerFinances(boite);
      } catch (e) { dire(e.message, true); }
    } }, el('label', null, tr('Modalité'), modalite), nb,
       el('label', { classe: 'case' }, choisir, tr('Choisir les dates')), dates,
       el('button', { type: 'submit' }, tr('Enregistrer'))),
    f.joueurs.length ? el('details', { open: f.joueurs.some((j) => j.special && j.montant_special_cents == null) },
      el('summary', null, tr('Modalité par joueur'), (() => {
        const n = f.joueurs.filter((j) => j.special && j.montant_special_cents == null).length;
        return n ? el('span', { classe: 'retard' }, ' · ' + tr('%@ cas spécial à régler', n)) : null;
      })()), joueurs) : null);
}

// Les frais d'un joueur sur une ligne : payé sur total, prochaine échéance,
// puis chaque versement (payé, à venir, en retard). « Noter un paiement »
// vise le plus ancien versement impayé.
function tableJoueurs(f, dus, boite) {
  const auj = new Date().toLocaleDateString('en-CA');
  const parJoueur = new Map();
  dus.forEach((d) => {
    const cle = d.profil_id || d.id;
    if (!parJoueur.has(cle)) parJoueur.set(cle, []);
    parJoueur.get(cle).push(d);
  });
  const lignes = [...parJoueur.values()].map((liste) => {
    liste.sort((a, b) => (a.echeance || '').localeCompare(b.echeance || ''));
    const total = liste.reduce((n, d) => n + d.montant_cents, 0);
    const reste = liste.reduce((n, d) => n + d.reste_cents, 0);
    const prochain = liste.find((d) => d.reste_cents);
    return { nom: liste[0].nom || tr('Compte supprimé'), liste, total, reste, prochain };
  }).sort((a, b) => (b.reste > 0) - (a.reste > 0) || a.nom.localeCompare(b.nom, LOCALE));
  const pastille = (d, i, n) => {
    const etat = !d.reste_cents ? 'paye' : d.echeance && d.echeance < auj ? 'retard' : 'avenir';
    // Le prix d'un tournoi (« Inscription », « Équipe Loups ») n'est pas un versement.
    const quoi = d.tournoi ? (d.description || '').split(' — ')[0] : n > 1 ? (i + 1) + '/' + n : '';
    const texte = (quoi ? quoi + ' · ' : '') + argent(d.montant_cents)
      + (d.echeance ? ' · ' + d.echeance : '');
    return el('span', { classe: 'versement ' + etat, title: { paye: tr('Payé'), retard: tr('En retard'), avenir: tr('À venir') }[etat] }, texte);
  };
  return carte(tr('Joueurs'), lignes.length ? el('table', { classe: 'tableau-gerant' },
    el('thead', null, el('tr', null, ...[tr('Nom'), tr('Payé'), tr('Versements'), ''].map((x) => el('th', null, x)))),
    el('tbody', null, lignes.map((j) => el('tr', null,
      el('td', null, el('strong', null, j.nom)),
      el('td', { classe: 'montant' + (j.reste ? '' : ' regle') }, argent(j.total - j.reste) + ' / ' + argent(j.total)),
      el('td', null, el('div', { classe: 'versements' }, j.liste.map((d, i) => pastille(d, i, j.liste.length)))),
      el('td', null, f.paiement_manuel && j.prochain && j.prochain.sens === 'entree'
        ? el('button', { type: 'button', onclick: () => noterPaiement(j.prochain, boite, j.liste) }, tr('Noter un paiement')) : null)))))
    : el('p', { classe: 'doux' }, tr('Rien pour cette saison.')));
}
