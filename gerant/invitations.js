// « Invitations » de l'Espace gérant (18 décembre 2026) : le pendant de
// VueInvitations dans l'app. Mêmes fonctions de la base (`invitations_ligue`,
// `inviter_contact`, `repondre_adhesion`, `annuler_*`), mêmes trois groupes :
// à trancher, en attente de réponse (replié), réponses récentes.
'use strict';

const inv = { liste: [], texte: '', ouvert: false };

function vueInvitations() {
  const boite = el('div');
  chargerInvitations(boite);
  return [formulaireInvitation(boite), boite];
}

async function chargerInvitations(boite) {
  boite.replaceChildren(el('p', { classe: 'doux' }, tr('Chargement…')));
  try {
    inv.liste = await rpc('invitations_ligue', { p_ligue: etat.ligue });
    rendreInvitations(boite);
  } catch (e) { boite.replaceChildren(); dire(e.message, true); }
}

function formulaireInvitation(boite) {
  const courriel = el('input', { type: 'email', required: true, placeholder: tr('Courriel'), 'aria-label': tr('Courriel') });
  return carte(tr('Inviter quelqu\'un'), el('form', { classe: 'filtres-banque', onsubmit: async (e) => {
    e.preventDefault();
    try {
      const r = await rpc('inviter_contact', { p_ligue: etat.ligue, p_courriel: courriel.value.trim(), p_telephone: null,
                                              p_saison: null, p_equipe: null, p_role: 'joueur' });
      // Un compte portait ce courriel : il est invité dans l'app, sans courriel.
      if (r && r.statut !== 'invite') {
        await fetch(SUPABASE + '/functions/v1/invitation-courriel', {
          method: 'POST', credentials: 'omit',
          headers: { apikey: CLE, Authorization: 'Bearer ' + await jetonFrais(), 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: r.id }) });
      }
      dire(r && r.statut === 'invite' ? tr('Invité dans l\'app.') : tr('Invitation envoyée.'), false, true);
      courriel.value = '';
      chargerInvitations(boite);
    } catch (x) { dire(x.message, true); }
  } }, courriel, el('button', { type: 'submit' }, tr('Inviter'))),
  el('p', { classe: 'doux' }, tr('Dans la banque de la ligue, comme remplaçant.')));
}

const titreInvitation = (i) => i.nom || i.contact || '';

function detailInvitation(i) {
  const quand = new Date(i.relance_le || i.cree_le).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' });
  if (i.genre === 'demande') return tr('Demande · %@', quand);
  const ou = i.role && i.role !== 'joueur' ? tr(i.role === 'arbitre' ? 'Arbitre' : 'Marqueur') : i.equipe_id ? tr('Équipe') : tr('Banque');
  return [i.nom && i.contact ? i.contact : null, ou, i.relance_le ? tr('relancé %@', quand) : quand].filter(Boolean).join(' · ');
}

async function agir(boite, appel) {
  try { await appel(); dire(tr('Enregistré.'), false, true); } catch (e) { dire(e.message, true); }
  chargerInvitations(boite);
}

function rangeeInvitation(boite, i) {
  const actions = [];
  if (i.genre === 'demande' && i.statut === 'en_attente') {
    actions.push(el('button', { type: 'button', onclick: () => agir(boite, () => rpc('repondre_adhesion', { p_adhesion: i.id, p_accepter: true })) }, tr('Accepter')),
                 el('button', { type: 'button', classe: 'danger', onclick: () => agir(boite, () => rpc('repondre_adhesion', { p_adhesion: i.id, p_accepter: false })) }, tr('Refuser')));
  } else if (i.statut === 'en_attente') {
    actions.push(el('button', { type: 'button', classe: 'danger', onclick: () => {
      if (!confirm(tr('Retirer l\'invitation de %@ ?', titreInvitation(i)))) return;
      agir(boite, () => i.genre === 'contact' ? rpc('annuler_invitation_contact', { p_id: i.id }) : rpc('annuler_adhesion', { p_adhesion: i.id }));
    } }, tr('Retirer')));
  } else {
    actions.push(el('span', { classe: i.statut === 'acceptee' ? 'succes' : 'doux' }, tr(i.statut === 'acceptee' ? 'Acceptée' : 'Refusée')));
  }
  return el('div', { classe: 'joueur-banque' },
    el('strong', null, titreInvitation(i), el('br'), el('small', { classe: 'doux' }, detailInvitation(i))), ...actions);
}

function rendreInvitations(boite) {
  const liste = el('div');
  const recherche = el('input', { type: 'search', valeur: inv.texte, placeholder: tr('Nom ou courriel'), 'aria-label': tr('Nom ou courriel'),
                                  oninput: (e) => { inv.texte = e.target.value; rendreGroupes(boite, liste); } });
  boite.replaceChildren(el('div', { classe: 'filtres-banque' }, recherche), liste);
  rendreGroupes(boite, liste);
}

function rendreGroupes(boite, liste) {
  const t = inv.texte.trim().toLocaleLowerCase(LOCALE);
  const vus = inv.liste.filter((i) => !t || titreInvitation(i).toLocaleLowerCase(LOCALE).includes(t) || (i.contact || '').toLocaleLowerCase(LOCALE).includes(t))
    .sort((a, b) => titreInvitation(a).localeCompare(titreInvitation(b), LOCALE));
  const attend = (i) => i.statut === 'en_attente';
  const aTrancher = vus.filter((i) => i.genre === 'demande' && attend(i));
  const enAttente = vus.filter((i) => i.genre !== 'demande' && attend(i));
  const reponses = vus.filter((i) => !attend(i));
  const blocs = [];
  if (aTrancher.length) blocs.push(carte(tr('À trancher (%@)', aTrancher.length), ...aTrancher.map((i) => rangeeInvitation(boite, i))));
  if (enAttente.length) {
    const d = el('details', { classe: 'carte-formulaire' }, el('summary', null, el('h3', null, tr('En attente de réponse (%@)', enAttente.length))),
      ...enAttente.map((i) => rangeeInvitation(boite, i)));
    d.open = inv.ouvert || !!t;
    d.addEventListener('toggle', () => { if (!t) inv.ouvert = d.open; });
    blocs.push(d);
  }
  if (reponses.length) blocs.push(carte(tr('Réponses récentes'), ...reponses.map((i) => rangeeInvitation(boite, i))));
  liste.replaceChildren(...(blocs.length ? blocs : [el('p', { classe: 'doux' }, inv.liste.length ? tr('Aucune invitation ne correspond.') : tr('Aucune invitation en cours.'))]));
}
