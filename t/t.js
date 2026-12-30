'use strict';
// La page du lien d'inscription d'un tournoi : /t/?c=CODE (Vincent, 22 décembre
// 2026). Avec l'app installée, le téléphone ne vient jamais ici. Sans elle : le
// tournoi (`tournoi_public`, ouvert sans compte) et les magasins.
// /t/?e=CODE : le lien d'une équipe, que son capitaine donne à ses joueurs
// (`equipe_par_code`, 29 décembre 2026).

// Servie depuis le Mac (`lancer-site.sh` du dépôt lineup), la page parle à la
// base de développement du M1 ; en ligne, à la production.
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
const SUPABASE = LOCAL ? 'https://supabase.lautmandam.mywire.org' : 'https://wkjyeyswlvdkaalhslvw.supabase.co';
// La clé publiable : faite pour vivre dans une page, RLS fait le reste.
const CLE = LOCAL ? 'sb_publishable_sHSVbbwMhsDTqjYb93S1md_P0EIsxy4' : 'sb_publishable_aDtOKUHIXbnSLWX6qPBpuQ_bixLx_ft';
const APP_STORE = 'https://apps.apple.com/ca/app/id6812944212';
const PLAY_STORE = 'https://play.google.com/store/apps/details?id=com.lineup.mandam';

const $ = (id) => document.getElementById(id);
const code = (new URLSearchParams(location.search).get('c') || '').trim().toLowerCase();

const codeEquipe = (new URLSearchParams(location.search).get('e') || '').trim().toLowerCase();

// Le jeton d'une invitation par courriel ou SMS : il suit le lien jusque dans l'app.
const brut = (new URLSearchParams(location.search).get('i') || '').trim();
const jeton = /^[0-9a-f]{32}$/.test(brut) ? brut : null;

const MECANIQUES = { ronde: 'À la ronde', elimination: 'Élimination simple', poules: 'Groupes puis élimination' };

function introuvable() {
  $('titre').textContent = tr('Tournoi introuvable');
  $('texte').textContent = tr('Ce lien n\'existe pas ou l\'inscription est fermée. Demande-le de nouveau au gérant.');
}

function argent(cents) {
  return (cents / 100).toLocaleString(LOCALE, { style: 'currency', currency: 'CAD' });
}

function jour(texte) {
  return new Date(texte + 'T12:00:00').toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' });
}

function details(t) {
  const lignes = [[tr('Formule'), tr(MECANIQUES[t.mecanique] || t.mecanique)]];
  if (t.format_jeu === '3c3') lignes.push([tr('Format de jeu'), tr('3 contre 3')]);
  if (t.debut) lignes.push([tr('Dates'), t.fin && t.fin !== t.debut ? jour(t.debut) + ' – ' + jour(t.fin) : jour(t.debut)]);
  if (t.inscrits_par === 'equipes') {
    lignes.push([tr('Par équipe'), t.prix_equipe_cents ? argent(t.prix_equipe_cents) : tr('Gratuite')]);
  } else {
    lignes.push([tr('Inscription'), t.prix_joueur_cents ? argent(t.prix_joueur_cents) : tr('Gratuite')]);
    if (t.prix_equipe_cents) lignes.push([tr('Par équipe'), argent(t.prix_equipe_cents)]);
    lignes.push([tr('Inscrits'), String(t.inscrits)]);
  }
  montrer(lignes);
}

function montrer(lignes) {
  $('details').replaceChildren(...lignes.flatMap(([dt, dd]) => {
    const a = document.createElement('dt'); a.textContent = dt;
    const b = document.createElement('dd'); b.textContent = dd;
    return [a, b];
  }));
  $('details').hidden = false;
}

// Une fonction ouverte de la base ; undefined si elle ne répond pas (c'est dit).
async function lire(fonction, corps) {
  let t;
  try {
    const r = await fetch(SUPABASE + '/rest/v1/rpc/' + fonction, {
      method: 'POST', credentials: 'omit', cache: 'no-store',
      headers: { apikey: CLE, 'Content-Type': 'application/json' },
      body: JSON.stringify(corps),
    });
    t = r.ok ? await r.json() : undefined;
  } catch { t = undefined; }
  if (t === undefined) $('texte').textContent = tr('Le serveur ne répond pas. Réessaie dans un moment.');
  return t;
}

// Un lien du même domaine n'ouvre pas l'app sur iOS : le schéma lineup://.
function magasins(lien, bouton) {
  $('ouvrir').href = lien;
  $('ouvrir').textContent = bouton;
  $('ios').href = APP_STORE;
  $('android').href = PLAY_STORE;
  $('magasins').hidden = false;
}

async function equipe() {
  if (!/^[0-9a-f]{12}$/.test(codeEquipe)) return lienMort();
  const e = await lire('equipe_par_code', { p_code: codeEquipe });
  if (e === undefined) return;
  if (!e) return lienMort();
  document.title = 'EspaceLigue · ' + e.equipe;
  $('titre').textContent = e.equipe;
  const lignes = [[tr('Tournoi'), e.nom]];
  if (e.debut) lignes.push([tr('Dates'), e.fin && e.fin !== e.debut ? jour(e.debut) + ' – ' + jour(e.fin) : jour(e.debut)]);
  lignes.push([tr('Joueurs'), e.joueurs_max ? e.joueurs + ' / ' + e.joueurs_max : String(e.joueurs)]);
  montrer(lignes);
  if (!e.ouvert) { $('texte').textContent = tr('Les inscriptions sont fermées.'); return; }
  if (e.complet) { $('texte').textContent = tr('L\'équipe est complète.'); return; }
  $('texte').textContent = tr('Rejoins l\'équipe dans l\'app EspaceLigue.');
  magasins('lineup://equipe?code=' + encodeURIComponent(codeEquipe), tr('J\'ai l\'app : rejoindre l\'équipe'));
}

function lienMort() {
  $('titre').textContent = tr('Équipe introuvable');
  $('texte').textContent = tr('Ce lien n\'est plus bon. Demande-le de nouveau au capitaine.');
}

async function charger() {
  if (codeEquipe) return equipe();
  if (!/^[0-9a-f]{8}$/.test(code)) return introuvable();
  const t = await lire('tournoi_public', { p_code: code, p_jeton: jeton });
  if (t === undefined) return;
  if (!t) return introuvable();

  document.title = 'EspaceLigue · ' + t.nom;
  $('titre').textContent = t.nom;
  details(t);
  const equipes = t.inscrits_par === 'equipes';
  // Plein, ou l'horaire fait : plus d'équipe à inscrire.
  if (!t.ouvert && equipes && t.statut !== 'termine') {
    $('texte').textContent = tr('Les inscriptions sont fermées.');
    return;
  }
  if (!t.ouvert) {
    $('texte').textContent = tr('%@ · Ce tournoi est terminé.', t.ligue);
    return;
  }
  $('texte').textContent = tr(equipes ? '%@ t\'invite à son tournoi. Inscris ton équipe dans l\'app EspaceLigue.'
                                       : '%@ t\'invite à son tournoi. Inscris-toi dans l\'app EspaceLigue.', t.ligue);
  magasins('lineup://tournoi?code=' + encodeURIComponent(code) + (jeton ? '&i=' + jeton : ''),
           equipes ? tr('J\'ai l\'app : inscrire mon équipe') : tr('J\'ai l\'app : m\'inscrire'));
}

// Après la traduction du HTML (commun/langue.js), qui écrirait par-dessus.
document.addEventListener('DOMContentLoaded', charger);
