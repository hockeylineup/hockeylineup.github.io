'use strict';
// Administration ▸ Ligues ▸ une ligue : ses réglages, ses membres, ses
// saisons, son argent et son journal. Les règles vivent dans la base
// (`supabase/schema/80_admin_ligue.sql`), qui décrit elle-même les réglages :
// cette page affiche ceux qu'elle reçoit, sans en connaître la liste.
// Chargé après utilisateur.js (dialogues, rôles, rangs) et avant admin.js.

const VOLETS_LIGUE = [['reglages', 'Réglages'], ['membres', 'Membres'], ['saisons', 'Saisons'], ['argent', 'Argent'],
  ['journal', 'Journal']];
// Celle des apps.
const PALETTE_EQUIPES = ['#C8102E', '#F47A38', '#FFB81C', '#006847', '#00843D', '#003087', '#0B1F41', '#6F263D', '#4B2E83',
  '#8B4513', '#4A5568', '#111111', '#F5F5F5'];
const LOGO_COTE_MAX = 512;

// --- Réglages --------------------------------------------------------------

function champReglage(r, changer) {
  if (r.genre === 'bascule') {
    const case_ = el('input', { type: 'checkbox', role: 'switch', checked: r.valeur, onchange: () => changer(case_.checked) });
    return case_;
  }
  if (r.genre === 'choix') {
    const liste = selection(r.choix.map((c) => [c.code, c.nom]), r.valeur);
    liste.addEventListener('change', () => changer(liste.value));
    return liste;
  }
  if (r.genre === 'entier') {
    const nombres = Array.from({ length: r.max - r.min + 1 }, (_, i) => String(r.min + i));
    const liste = selection(nombres.map((n) => [n, n]), String(r.valeur));
    liste.addEventListener('change', () => changer(Number(liste.value)));
    return liste;
  }
  const texte = el('input', { value: r.valeur });
  texte.addEventListener('change', () => changer(texte.value));
  return texte;
}

function rangReglage(r, changer) {
  if (r.genre === 'multiple') {
    const pris = new Set(r.valeur);
    return el('div', { classe: 'reglage large' }, el('span', {}, r.nom),
      choixMultiples(r.choix.map((c) => [c.code, c.nom]), pris, () => changer([...pris])));
  }
  const champ = champReglage(r, changer);
  champ.dataset.cle = r.cle;
  return el('label', { classe: 'reglage' }, el('span', {}, r.nom), champ);
}

// Chaque changement s'enregistre seul. La base rend la description à jour : un
// réglage peut en montrer ou en cacher d'autres.
function voletReglages(l, sections) {
  const zone = el('div', { classe: 'reglages' });
  const etatEnregistrement = el('p', { classe: 'doux', role: 'status' }, 'Chaque changement s’enregistre tout de suite.');
  let actuelles = sections;
  const dessiner = () => zone.replaceChildren(...actuelles.map((s) => el('div', { classe: 'fiche' }, el('h3', {}, s.titre),
    s.reglages.map((r) => rangReglage(r, (valeur) => regler(r, valeur))))));
  const regler = async (r, valeur) => {
    zone.inert = true;
    try {
      actuelles = await rpc('admin_regler_ligue', { p_ligue: l.id, p_cle: r.cle, p_valeur: valeur });
      dire('');
      etatEnregistrement.textContent = 'Enregistré : ' + r.nom + '.';
      if (r.cle === 'nom') $('titre-ligue').textContent = valeur.trim();
    } catch (e) {
      dire(e.message, true);
    }
    // Refusé, le champ revient à la valeur de la base.
    dessiner();
    zone.inert = false;
    zone.querySelector('[data-cle="' + r.cle + '"]')?.focus();
  };
  dessiner();
  return [etatEnregistrement, zone];
}

// --- Membres ---------------------------------------------------------------

// La recherche d'un compte, dans la fenêtre d'ajout. `lire()` rend son numéro.
function choixPersonne(dedans) {
  const champ = el('input', { type: 'search', placeholder: 'Nom ou courriel' });
  const resultats = el('select', { size: 5, hidden: true, 'aria-label': 'Personnes trouvées' });
  const note = el('p', { classe: 'doux', role: 'status' });
  const chercher = async () => {
    if (champ.value.trim().length < 2) { note.textContent = 'Écris au moins deux lettres.'; return; }
    try {
      const comptes = await rpc('admin_utilisateurs', { p_recherche: champ.value.trim(), p_limite: 50 });
      const trouves = comptes.filter((u) => !dedans.has(u.id));
      resultats.replaceChildren(...trouves.map((u) => el('option', { value: u.id }, nomDe(u) + ' · ' + u.courriel)));
      resultats.hidden = !trouves.length;
      if (trouves.length) resultats.selectedIndex = 0;
      note.textContent = trouves.length ? '' : 'Personne d’autre à ce nom.';
    } catch (e) { note.textContent = e.message; }
  };
  // Entrée cherche ; elle n'envoie pas la fenêtre.
  champ.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); chercher(); } });
  const barre = el('div', { classe: 'outils' }, champ, petitBouton('Chercher', chercher));
  return { noeud: el('div', { classe: 'choix-personne' }, barre, resultats, note),
    lire: () => {
      if (!resultats.value) throw new Error('Cherche d’abord la personne.');
      return resultats.value;
    } };
}

function ajouterPersonne(l, membres) {
  return ouvrirDialogue(async () => {
    const personne = choixPersonne(new Set(membres.filter((m) => m.roles.length).map((m) => m.id)));
    const reglage = reglageMembre(await rpc('admin_choix_ligue', { p_ligue: l.id }), { roles: ['joueur'] });
    dialogueAjout('Ajouter une personne', [personne.noeud, reglage.noeud], () => reglage,
      () => ({ p_profil: personne.lire(), p_ligue: l.id }));
  });
}

function rangMembre(l, m, choix) {
  const u = { id: m.id, prenom: m.nom };
  const place = { ...m, ligue_id: l.id, ligue: l.nom };
  const lien = el('a', { href: '#', onclick: (ev) => { ev.preventDefault(); aller('utilisateur', m.id); } }, m.nom || '(sans nom)');
  return rangFiche([lien, m.inactif ? [' ', el('span', { classe: 'pastille' }, 'Joueur inactif')] : [],
    m.roles.map((r) => [' ', el('span', { classe: 'pastille' }, nomRole(r))])].flat(3), detailPlace(place, choix),
    petitBouton('Modifier', () => modifierMembre(u, place)), petitBouton('Retirer', () => retirerMembre(u, place), true));
}

function voletMembres(l, { membres, attentes }, choix) {
  const liste = el('div', { classe: 'fiche rangs' });
  const filtre = el('input', { type: 'search', placeholder: 'Chercher un membre', 'aria-label': 'Chercher un membre' });
  const simple = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const dessiner = () => {
    const gardes = membres.filter((m) => simple(m.nom).includes(simple(filtre.value.trim())));
    liste.replaceChildren(...(gardes.length ? gardes.map((m) => rangMembre(l, m, choix)) : [el('p', { classe: 'doux' }, 'Personne.')]));
  };
  filtre.addEventListener('input', dessiner);
  dessiner();
  const ajouter = el('button', { type: 'button', onclick: () => ajouterPersonne(l, membres) }, 'Ajouter une personne');
  return [el('div', { classe: 'outils' }, filtre, ajouter),
    attentes.length ? el('div', { classe: 'fiche rangs' }, attentes.map((a) => rangAttente(a, el('a', { href: '#',
      onclick: (ev) => { ev.preventDefault(); aller('utilisateur', a.profil_id); } }, a.nom || '(sans nom)'), true))) : null, liste];
}

// --- Saisons et équipes ----------------------------------------------------

const adresseLogo = (chemin) => SUPABASE + '/storage/v1/object/public/logos/' + chemin.split('/').map(encodeURIComponent).join('/');

function marqueEquipe(e) {
  if (e.logo) return el('img', { classe: 'marque-equipe' + (e.logo_pastille ? ' ronde' : ''), src: adresseLogo(e.logo), alt: '' });
  const point = el('span', { classe: 'marque-equipe ronde' });
  point.style.background = e.couleur || 'transparent';
  return point;
}

// Réduite et refaite en PNG : le dossier refuse plus d'un mégaoctet, et la
// photo perd du même coup ses données de lieu.
async function preparerLogo(fichier) {
  const image = await createImageBitmap(fichier).catch(() => { throw new Error('Cette image ne se lit pas.'); });
  const echelle = Math.min(1, LOGO_COTE_MAX / Math.max(image.width, image.height));
  const toile = el('canvas', { width: Math.round(image.width * echelle), height: Math.round(image.height * echelle) });
  toile.getContext('2d').drawImage(image, 0, 0, toile.width, toile.height);
  return new Promise((ok, non) => toile.toBlob((b) => (b ? ok(b) : non(new Error('Cette image ne se lit pas.'))), 'image/png'));
}

async function dossierLogos(methode, chemin, corps) {
  const r = await fetch(SUPABASE + '/storage/v1/object/logos/' + chemin, { method: methode, credentials: 'omit', body: corps,
    headers: { apikey: CLE, Authorization: 'Bearer ' + etat.jeton, ...(corps ? { 'Content-Type': 'image/png' } : {}) } });
  if (!r.ok) throw new Error('Le logo n’a pas pu être enregistré.');
}

function modifierEquipe(l, e) {
  const nom = el('input', { value: e.nom, required: true });
  let couleur = e.couleur || '';
  let logo = e.logo;
  let fichier = null;
  const teintes = el('div', { classe: 'teintes', role: 'group', 'aria-label': 'Couleur' });
  const codes = couleur && !PALETTE_EQUIPES.includes(couleur.toUpperCase()) ? [couleur, ...PALETTE_EQUIPES] : PALETTE_EQUIPES;
  const dessinerTeintes = () => teintes.replaceChildren(...codes.map((code) => {
    const pris = code.toUpperCase() === couleur.toUpperCase();
    // Toucher la couleur choisie l'enlève, comme dans l'app.
    const b = el('button', { type: 'button', 'aria-pressed': String(pris), 'aria-label': 'Couleur ' + code,
      onclick: () => { couleur = pris ? '' : code; dessinerTeintes(); } });
    b.style.background = code;
    return b;
  }));
  dessinerTeintes();
  const pastille = el('input', { type: 'checkbox', checked: e.logo_pastille });
  const choix = el('input', { type: 'file', accept: 'image/png,image/jpeg', onchange: () => { fichier = choix.files[0] || null; } });
  const actuel = el('div', { classe: 'actions', hidden: !logo }, logo ? marqueEquipe(e) : null,
    petitBouton('Retirer le logo', () => { logo = null; actuel.hidden = true; }, true));
  dialogueAdmin(e.nom, [el('label', {}, 'Nom', nom), teintes, actuel, el('label', {}, logo ? 'Remplacer le logo' : 'Logo', choix),
    el('label', { classe: 'case' }, pastille, 'Pastille sous le logo')], 'Enregistrer', async () => {
    let nouveau = logo;
    if (fichier) {
      const image = await preparerLogo(fichier);
      nouveau = l.id + '/' + e.id + '-' + Math.floor(Date.now() / 1000) + '.png';
      await dossierLogos('POST', nouveau, image);
    }
    await rpc('admin_modifier_equipe', { p_equipe: e.id,
      p_infos: { nom: nom.value, couleur, logo: nouveau || '', logo_pastille: pastille.checked } });
    // L'ancienne image s'efface une fois la nouvelle en place ; qu'elle reste ne gêne rien.
    if (e.logo && e.logo !== nouveau) await dossierLogos('DELETE', e.logo).catch(() => {});
    return 'Équipe enregistrée.';
  });
}

function modifierSaison(s) {
  const champs = { nom: el('input', { value: s.nom, required: true }),
    debut: el('input', { type: 'date', value: s.debut || '' }),
    fin: el('input', { type: 'date', value: s.fin || '' }) };
  const dates = el('div', { classe: 'deux' }, el('label', {}, 'Début', champs.debut), el('label', {}, 'Fin', champs.fin));
  dialogueAdmin(s.nom, [el('label', {}, 'Nom', champs.nom), dates], 'Enregistrer', async () => {
    await rpc('admin_modifier_saison', { p_saison: s.id,
      p_infos: Object.fromEntries(Object.entries(champs).map(([cle, champ]) => [cle, champ.value])) });
    return 'Saison enregistrée.';
  });
}

function supprimerSaison(s) {
  if (confirmer('Supprimer « ' + s.nom + ' » ? Équipes et matchs : rien ne revient.', 'SUPPRIMER')) {
    agir('admin_supprimer_saison', { p_saison: s.id }, 'Saison supprimée.');
  }
}

function ficheSaison(l, s) {
  // Une date sans heure : à midi, elle ne change pas de jour selon le fuseau.
  const jour = (d) => date(d + 'T12:00:00');
  const dates = s.debut && s.fin ? jour(s.debut) + ' au ' + jour(s.fin) : s.debut ? 'dès le ' + jour(s.debut) : null;
  const detail = [s.tournoi ? 'Tournoi' : s.mode === 'pickup' ? 'Pickup' : 'Équipes fixes', dates,
    s.equipes.length + (s.equipes.length > 1 ? ' équipes' : ' équipe'), s.matchs + (s.matchs > 1 ? ' matchs' : ' match')];
  return el('div', { classe: 'fiche rangs' },
    rangFiche(el('strong', {}, s.nom), detail.filter(Boolean).join(' · '),
      // Un tournoi se règle dans l'app, avec sa formule et ses inscrits.
      s.tournoi ? null : petitBouton('Modifier', () => modifierSaison(s)), petitBouton('Supprimer', () => supprimerSaison(s), true)),
    s.equipes.map((e) => rangFiche(el('span', { classe: 'equipe' }, marqueEquipe(e), e.nom), null,
      petitBouton('Nom, couleur, logo', () => modifierEquipe(l, e)))));
}

const voletSaisons = (l) => (l.saisons.length ? l.saisons.map((s) => ficheSaison(l, s)) : [el('p', { classe: 'doux' }, 'Aucune saison.')]);

// --- Argent ----------------------------------------------------------------

function paiementsLigue(l) {
  const carte = l.stripe?.paiements_actifs ? 'active' : l.stripe ? 'dossier en cours' : 'inactive';
  const manuel = el('input', { type: 'checkbox', checked: l.paiement_manuel, onchange: () =>
    agir('admin_permettre_paiement_manuel', { p_ligue: l.id, p_permis: manuel.checked },
      manuel.checked ? 'Paiement manuel permis.' : 'Paiement manuel retiré.') });
  return el('div', { classe: 'fiche' }, el('p', {}, 'Carte (Stripe) : ', el('strong', {}, carte)),
    el('label', { classe: 'case' }, manuel, 'Paiement manuel permis'),
    el('p', { classe: 'doux' }, 'Comptant et Interac, notés par le gérant. Sans commission.'));
}

async function voletArgent(l) {
  const [defaut, jetons] = await Promise.all([rpc('commission_plateforme'), jetonsLigue(l.id)]);
  return [el('h3', {}, 'Paiements'), paiementsLigue(l), el('h3', {}, 'Commission EspaceLigue'), commissionLigue(l, defaut),
    el('h3', {}, 'Jetons'), jetons];
}

// --- Journal ---------------------------------------------------------------

const PAGE_JOURNAL = 100;

async function voletJournal(l) {
  const liste = el('div', { classe: 'fiche rangs' });
  const suite = petitBouton('Voir la suite', () => ajouter().catch((e) => dire(e.message, true)));
  let derniere = null;
  const ajouter = async () => {
    const lignes = await rpc('admin_journal_ligue', { p_ligue: l.id, p_avant: derniere });
    liste.append(...lignes.map((j) => rangFiche(j.texte, [j.auteur, j.match].filter(Boolean).join(' · '),
      el('span', { classe: 'doux' }, date(j.fait_le, true)))));
    derniere = lignes.at(-1)?.id ?? derniere;
    suite.hidden = lignes.length < PAGE_JOURNAL;
  };
  await ajouter();
  if (!liste.children.length) return [el('p', { classe: 'doux' }, 'Rien au journal depuis un mois.')];
  return [liste, suite];
}

// --- La page ---------------------------------------------------------------

function corpsLigue(l, volet) {
  if (volet === 'membres') {
    return Promise.all([rpc('admin_membres_ligue', { p_ligue: l.id }), rpc('admin_choix_sport', { p_sport: l.sport })])
      .then(([m, choix]) => voletMembres(l, m, choix));
  }
  if (volet === 'saisons') return voletSaisons(l);
  if (volet === 'argent') return voletArgent(l);
  if (volet === 'journal') return voletJournal(l);
  return rpc('admin_reglages_ligue', { p_ligue: l.id }).then((sections) => voletReglages(l, sections));
}

function supprimerLigue(l) {
  if (confirmer('Supprimer la ligue « ' + l.nom + ' » et tout ce qu’elle contient ? '
                + 'Saisons, équipes, matchs, joueurs : rien ne revient.', 'SUPPRIMER')) {
    agir('admin_supprimer_ligue', { p_ligue: l.id }, 'Ligue supprimée.', () => aller('ligues'));
  }
}

async function vueLigue(id, volet = 'reglages') {
  const l = await rpc('admin_fiche_ligue', { p_ligue: id });
  const corps = await corpsLigue(l, volet);
  return el('section', { classe: 'vue-ligue' },
    el('button', { classe: 'discret', onclick: () => aller('ligues') }, '← Ligues'),
    el('h2', {}, el('span', { id: 'titre-ligue' }, l.nom), ' ', el('span', { classe: 'pastille' }, l.sport_nom)),
    el('p', { classe: 'doux' }, [l.region_nom, l.membres + (l.membres > 1 ? ' membres' : ' membre'), 'créée le ' + date(l.cree_le)]
      .filter(Boolean).join(' · ')),
    el('div', { classe: 'entete-ligue' }, segments(VOLETS_LIGUE, volet, (v) => aller('ligue', id, v)),
      petitBouton('Supprimer la ligue', () => supprimerLigue(l), true)),
    corps);
}
