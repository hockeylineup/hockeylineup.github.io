'use strict';
// /arret/?j=JETON : ne plus recevoir un courriel d'invitation ou de lineup. Le
// lien du courriel reste sur espaceligue.ca (un lien vers un autre domaine que
// l'expéditeur nuit à la livraison) ; la fonction invitation-courriel fait le reste.
// Rien ne part sans le bouton : les filtres de courriel ouvrent les liens pour
// les vérifier, et annulaient l'invitation (13 décembre 2026).
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
const SUPABASE = LOCAL ? 'https://supabase.lautmandam.mywire.org' : 'https://wkjyeyswlvdkaalhslvw.supabase.co';
const $ = (id) => document.getElementById(id);

const jeton = new URLSearchParams(location.search).get('j') || '';

async function arreter() {
  $('confirmer').disabled = true;
  try {
    const r = await fetch(`${SUPABASE}/functions/v1/invitation-courriel?arreter=${jeton}`, { method: 'POST' });
    if (!r.ok) throw new Error();
    $('confirmer').hidden = true;
    $('titre').textContent = tr('C\'est noté.');
    $('texte').textContent = tr('Tu ne recevras plus ces courriels.');
  } catch {
    $('confirmer').disabled = false;
    $('titre').textContent = tr('Oups');
    $('texte').textContent = tr('Le serveur ne répond pas. Réessaie dans un moment.');
  }
}

if (/^[0-9a-f]{32}$/.test(jeton)) {
  $('confirmer').hidden = false;
  $('confirmer').addEventListener('click', arreter);
} else {
  $('titre').textContent = tr('Lien invalide');
}
