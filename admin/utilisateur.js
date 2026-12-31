'use strict';
// Administration ▸ Utilisateurs ▸ une personne : ses infos, ses ligues, la
// banque générale et son compte, réglés d'un seul endroit. Les règles vivent
// dans la base (`supabase/schema/79_admin_utilisateur.sql`), qui consigne
// chaque geste au journal.
// Chargé avant admin.js, qui fournit el, rpc, agir, dire, aller, tableau,
// segments, date, nomDe, confirmer, chargerRegions, auth et etat.

const ROLES_MEMBRE = [['joueur', 'Joueur'], ['gerant', 'Gérant'], ['moderateur', 'Assistant-gérant'],
  ['arbitre', 'Arbitre'], ['marqueur', 'Marqueur'], ['organisation', 'Organisation']];
const ACTIONS_JOURNAL = { modifier_utilisateur: 'Infos modifiées', ajouter_membre: 'Ajout à une ligue',
  modifier_membre: 'Rôles ou place modifiés', retirer_membre: 'Retrait d’une ligue', inviter_membre: 'Invitation',
  entrer_adhesion: 'Entrée sans réponse', renvoyer_adhesion: 'Invitation renvoyée', annuler_adhesion: 'Invitation annulée',
  modifier_remplacant: 'Banque générale modifiée', inscrire_remplacant: 'Ajout à la banque générale',
  retirer_remplacant: 'Retrait de la banque générale', nommer_gerant: 'Nommé gérant', retirer_gerant: 'N’est plus gérant' };

const nomRole = (cle) => (ROLES_MEMBRE.find(([c]) => c === cle) || [cle, cle])[1];
const nomPosition = (choix, code) => (choix.positions.find((p) => p.code === code) || { nom: code }).nom;

// Une fenêtre à confirmer. L'erreur s'y montre, sous les yeux : la page est
// derrière un voile. `action` rend le message de réussite.
function dialogueAdmin(titre, corps, libelle, action, danger) {
  const erreur = el('p', { classe: 'erreur', role: 'alert', hidden: true });
  const bouton = el('button', { type: 'submit', classe: danger ? 'danger' : '' }, libelle);
  const d = el('dialog', { classe: 'dialogue' });
  const fermer = () => { d.close(); d.remove(); };
  d.append(el('form', { onsubmit: async (ev) => {
    ev.preventDefault();
    bouton.disabled = true;
    erreur.hidden = true;
    try {
      const message = await action();
      fermer();
      dire(message);
      await afficher();
    } catch (e) {
      erreur.textContent = e.message;
      erreur.hidden = false;
      bouton.disabled = false;
    }
  } },
    el('div', { classe: 'dialogue-tete' }, el('h3', {}, titre),
      el('button', { type: 'button', classe: 'icone', 'aria-label': 'Fermer', onclick: fermer }, '×')),
    corps, erreur,
    el('div', { classe: 'dialogue-pied' }, el('button', { type: 'button', classe: 'discret', onclick: fermer }, 'Annuler'), bouton)));
  d.addEventListener('cancel', (ev) => { ev.preventDefault(); fermer(); });
  document.body.append(d);
  d.showModal();
  return bouton;
}

// Des boutons à cocher ; `pris` change avec eux.
function choixMultiples(options, pris, change) {
  return el('div', { classe: 'choix-multiples' }, options.map(([cle, titre]) => el('button', {
    type: 'button', 'aria-pressed': String(pris.has(cle)), onclick: (ev) => {
      if (!pris.delete(cle)) pris.add(cle);
      ev.currentTarget.setAttribute('aria-pressed', String(pris.has(cle)));
      if (change) change(cle);
    } }, titre)));
}

function selection(options, choisi, vide) {
  return el('select', {}, vide ? el('option', { value: '' }, vide) : null,
    options.map(([v, t]) => el('option', { value: v, selected: v === choisi }, t)));
}

const caseAviser = () => el('input', { type: 'checkbox', checked: true });

// Les rôles et la place d'une personne dans une ligue. `lire()` rend ce que
// `admin_regler_membre` attend ; sans le rôle de joueur, la place se cache.
function reglageMembre(choix, l) {
  const roles = new Set(l.roles);
  const position = selection(choix.positions.map((p) => [p.code, p.nom]), l.position, 'Aucune');
  const calibre = selection(choix.calibres.map((c) => [c, c]), l.calibre, 'Aucun');
  const equipe = selection(choix.equipes.map((e) => [e.id, e.nom + ' · ' + e.saison]), l.equipe_id, 'Aucune');
  const numero = el('input', { type: 'number', min: 0, max: 99, inputmode: 'numeric', value: l.numero ?? '' });
  const champNumero = el('label', {}, 'Numéro', numero);
  const place = el('div', { classe: 'deux', hidden: !roles.has('joueur') },
    el('label', {}, 'Position', position), el('label', {}, 'Calibre', calibre),
    el('label', {}, 'Équipe', equipe), champNumero);
  const pastilles = choixMultiples(ROLES_MEMBRE, roles, (cle) => {
    // Gérant ou assistant-gérant : choisir l'un retire l'autre.
    const autre = { gerant: 'moderateur', moderateur: 'gerant' }[cle];
    if (autre && roles.has(cle) && roles.delete(autre)) {
      pastilles.children[ROLES_MEMBRE.findIndex(([c]) => c === autre)].setAttribute('aria-pressed', 'false');
    }
    place.hidden = !roles.has('joueur');
  });
  const lire = () => {
    if (!roles.size) throw new Error('Choisis au moins un rôle.');
    const joueur = roles.has('joueur');
    return { p_roles: [...roles], p_position: (joueur && position.value) || null, p_calibre: (joueur && calibre.value) || null,
             p_equipe: (joueur && equipe.value) || null, p_numero: joueur && numero.value !== '' ? Number(numero.value) : null };
  };
  return { noeud: el('div', { classe: 'reglage-membre' }, pastilles, place), lire, champNumero };
}

async function ouvrirDialogue(preparer) {
  try { await preparer(); } catch (e) { dire(e.message, true); }
}

// La fenêtre d'ajout, tout de suite ou par invitation. `reglage()` rend la place
// choisie, nulle tant qu'elle se charge ; `destination()`, la personne et la ligue.
function dialogueAjout(titre, entete, reglage, destination) {
  let invite = false, bouton = null;
  const aviser = caseAviser();
  const ligneAviser = el('label', { classe: 'case' }, aviser, 'Aviser la personne');
  const maniere = segments([['tout', 'Ajouter tout de suite'], ['inviter', 'Envoyer une invitation']], 'tout', (cle) => {
    invite = cle === 'inviter';
    maniere.querySelectorAll('button').forEach((b, i) => { const actif = (i === 1) === invite;
      b.className = actif ? 'actif' : ''; b.setAttribute('aria-selected', String(actif)); });
    // Une invitation avise toujours, et ne porte pas de numéro.
    ligneAviser.hidden = invite;
    if (reglage()) reglage().champNumero.hidden = invite;
    bouton.textContent = invite ? 'Inviter' : 'Ajouter';
  });
  bouton = dialogueAdmin(titre, [...entete, maniere, ligneAviser], 'Ajouter', async () => {
    if (!reglage()) throw new Error('La ligue se charge encore.');
    const p = reglage().lire();
    if (!invite) {
      await rpc('admin_regler_membre', { ...destination(), ...p, p_aviser: aviser.checked });
      return 'Ajouté à la ligue.';
    }
    if (p.p_roles.length > 1) throw new Error('Une invitation porte un seul rôle.');
    await rpc('admin_inviter_membre', { ...destination(), p_role: p.p_roles[0],
      p_position: p.p_position, p_calibre: p.p_calibre, p_equipe: p.p_equipe });
    return 'Invitation envoyée.';
  });
  return { invite: () => invite };
}

function ajouterALigue(u) {
  return ouvrirDialogue(async () => {
    const dedans = new Set(u.ligues.filter((l) => l.roles.length).map((l) => l.ligue_id));
    const ligues = (await rpc('admin_ligues', { p_recherche: null })).filter((l) => !dedans.has(l.id));
    if (!ligues.length) throw new Error('Cette personne est déjà dans toutes les ligues.');
    let reglage = null, fenetre = null;
    const zone = el('div', {});
    const ligue = selection(ligues.map((l) => [l.id, l.nom]), ligues[0].id);
    const charger = async () => {
      const demandee = ligue.value;
      const choix = await rpc('admin_choix_ligue', { p_ligue: demandee });
      if (ligue.value !== demandee) return;
      reglage = reglageMembre(choix, { roles: ['joueur'] });
      reglage.champNumero.hidden = !!fenetre && fenetre.invite();
      zone.replaceChildren(reglage.noeud);
    };
    ligue.addEventListener('change', () => { reglage = null; charger().catch((e) => dire(e.message, true)); });
    await charger();
    fenetre = dialogueAjout('Ajouter ' + nomDe(u) + ' à une ligue', [el('label', {}, 'Ligue', ligue), zone],
      () => reglage, () => ({ p_profil: u.id, p_ligue: ligue.value }));
  });
}

function modifierMembre(u, l) {
  return ouvrirDialogue(async () => {
    const reglage = reglageMembre(await rpc('admin_choix_ligue', { p_ligue: l.ligue_id }), l);
    dialogueAdmin(l.ligue, reglage.noeud, 'Enregistrer', async () => {
      const p = reglage.lire();
      if (l.roles.includes('joueur') && !p.p_roles.includes('joueur')
          && !window.confirm('Retirer le rôle de joueur : ses équipes et ses matchs à venir perdent cette personne. Continuer ?')) {
        throw new Error('Rien n’a changé.');
      }
      await rpc('admin_regler_membre', { p_profil: u.id, p_ligue: l.ligue_id, ...p });
      return 'Enregistré.';
    });
  });
}

function effetsRetrait(e) {
  return [e.matchs ? (e.matchs > 1 ? e.matchs + ' matchs à venir perdent' : 'Un match à venir perd') + ' cette personne.' : null,
    e.du_cents > 0 ? 'Un montant de ' + (e.du_cents / 100).toLocaleString('fr-CA', { style: 'currency', currency: 'CAD' })
      + ' reste dû.' : null].filter(Boolean).join(' ') || 'Son passé dans la ligue reste.';
}

function retirerMembre(u, l) {
  return ouvrirDialogue(async () => {
    const e = await rpc('admin_effets_retrait', { p_profil: u.id, p_ligue: l.ligue_id });
    if (e.seul_gerant) throw new Error('Seul gérant de « ' + l.ligue + ' » : nomme d’abord quelqu’un d’autre.');
    const aviser = caseAviser();
    dialogueAdmin('Retirer ' + nomDe(u) + ' ?', [el('p', {}, l.ligue + '. ' + effetsRetrait(e)),
      el('label', { classe: 'case' }, aviser, 'Aviser la personne')], 'Retirer', async () => {
      await rpc('admin_retirer_membre', { p_profil: u.id, p_ligue: l.ligue_id, p_aviser: aviser.checked });
      return 'Retiré de la ligue.';
    }, true);
  });
}

// `nouvelle` : la fiche n'existe pas encore, on l'inscrit.
function modifierBanque(u, b, choix, nouvelle) {
  const positions = new Set(b.positions);
  const regions = new Set(b.regions);
  const calibres = new Map(choix.positions.map((p) => [p.code,
    selection(choix.calibres.map((c) => [c, c]), b.calibres[p.code], 'Aucun')]));
  const zone = el('div', { classe: 'deux' });
  const rendre = () => zone.replaceChildren(...choix.positions.filter((p) => positions.has(p.code))
    .map((p) => el('label', {}, 'Calibre · ' + p.nom, calibres.get(p.code))));
  rendre();
  return dialogueAdmin('Banque générale · ' + b.nom, [
    choixMultiples(choix.positions.map((p) => [p.code, p.nom]), positions, rendre), zone,
    el('p', { classe: 'doux' }, 'Régions'),
    choixMultiples(etat.regions.map((r) => [r.code, r.nom]), regions)], nouvelle ? 'Ajouter' : 'Enregistrer', async () => {
    await (nouvelle ? inscrireBanque : enregistrerBanque)(u, { ...b, positions: [...positions], regions: [...regions],
      calibres: Object.fromEntries([...positions].filter((p) => calibres.get(p)?.value).map((p) => [p, calibres.get(p).value])) });
    return nouvelle ? 'Ajouté à la banque générale.' : 'Banque générale enregistrée.';
  });
}

const inscrireBanque = (u, b) => rpc('admin_inscrire_remplacant', { p_profil: u.id, p_sport: b.sport,
  p_positions: b.positions, p_calibres: b.calibres, p_regions: b.regions });

function ajouterALaBanque(u, sport) {
  return ouvrirDialogue(async () => modifierBanque(u, { sport: sport.sport, nom: sport.nom, positions: [], calibres: {},
    regions: u.region ? [u.region] : [] }, await rpc('admin_choix_sport', { p_sport: sport.sport }), true));
}

function retirerDeLaBanque(u, b) {
  dialogueAdmin('Retirer de la banque générale ?', el('p', {}, nomDe(u) + ' · ' + b.nom), 'Retirer', async () => {
    await rpc('admin_retirer_remplacant', { p_profil: u.id, p_sport: b.sport });
    return 'Retiré de la banque générale.';
  }, true);
}

const enregistrerBanque = (u, b) => rpc('admin_modifier_remplacant', { p_profil: u.id, p_sport: b.sport,
  p_positions: b.positions, p_calibres: b.calibres, p_regions: b.regions, p_en_pause: b.en_pause });

// --- La page ---------------------------------------------------------------

function infosUtilisateur(u, touchable) {
  const champ = (cle) => el('input', { name: cle, value: u[cle] || '', disabled: !touchable });
  const champs = { prenom: champ('prenom'), nom: champ('nom'), telephone: champ('telephone'), ville: champ('ville'),
    region: selection(etat.regions.map((r) => [r.code, r.nom]), u.region, 'Aucune'),
    langue: selection([['fr', 'Français'], ['en', 'Anglais']], u.langue || 'fr'),
    genre: selection([['femme', 'Femme'], ['homme', 'Homme']], u.genre, 'Non précisé') };
  for (const c of [champs.region, champs.langue, champs.genre]) c.disabled = !touchable;
  const titres = { prenom: 'Prénom', nom: 'Nom', telephone: 'Téléphone', ville: 'Ville', region: 'Région',
    langue: 'Langue', genre: 'Genre' };
  return el('form', { classe: 'fiche', onsubmit: (ev) => {
    ev.preventDefault();
    agir('admin_modifier_profil', { p_profil: u.id,
      p_infos: Object.fromEntries(Object.entries(champs).map(([c, n]) => [c, n.value])) }, 'Compte enregistré.');
  } },
    el('div', { classe: 'grille' }, Object.entries(champs).map(([c, n]) => el('label', {}, titres[c], n)),
      el('label', {}, 'Courriel de connexion', el('input', { value: u.courriel, disabled: true }))),
    touchable ? el('div', { classe: 'actions' }, el('button', { type: 'submit' }, 'Enregistrer'))
      : el('p', { classe: 'doux' }, 'Ce compte est protégé.'));
}

function rangFiche(titre, detail, ...boutons) {
  return el('div', { classe: 'rang' }, el('div', {}, titre, detail ? el('div', { classe: 'doux' }, detail) : null),
    boutons.length ? el('div', { classe: 'actions' }, boutons) : null);
}

const lienLigue = (l) => el('a', { href: '#', onclick: (ev) => { ev.preventDefault(); aller('ligue', l.ligue_id); } }, l.ligue);
const petitBouton = (titre, action, danger) =>
  el('button', { type: 'button', classe: 'discret' + (danger ? ' retrait' : ''), onclick: action }, titre);

// Une invitation ou une demande sans réponse ; `lien` : la ligue, ou la personne.
function rangAttente(a, lien, touchable) {
  const regler = (action, message) => () => agir('admin_regler_attente', { p_adhesion: a.id, p_action: action }, message);
  const invitation = a.sens === 'invitation';
  return rangFiche([lien, ' ', el('span', { classe: 'pastille ambre-fond' }, 'En attente')],
    (invitation ? 'Invitation du ' : 'Demande du ') + date(a.cree_le) + ', sans réponse · ' + nomRole(a.role),
    ...(touchable ? [el('button', { type: 'button', onclick: regler('entrer', 'La personne est dans la ligue.') }, 'Faire entrer'),
      invitation ? petitBouton('Renvoyer', regler('renvoyer', 'Invitation renvoyée.')) : null,
      petitBouton('Annuler', regler('annuler', invitation ? 'Invitation annulée.' : 'Demande annulée.'), true)] : []));
}

const detailPlace = (l, choix) => [l.position && nomPosition(choix, l.position), l.calibre,
  l.numero !== null && 'no ' + l.numero, l.equipe].filter(Boolean).join(' · ');

function ligueUtilisateur(u, l, choix, touchable) {
  return rangFiche([lienLigue(l), l.inactif ? [' ', el('span', { classe: 'pastille' }, 'Joueur inactif')] : null,
    l.roles.map((r) => [' ', el('span', { classe: 'pastille' }, nomRole(r))]).flat()].flat(2), detailPlace(l, choix[l.sport]),
    ...(touchable ? [petitBouton('Modifier', () => modifierMembre(u, l)),
      petitBouton('Retirer', () => retirerMembre(u, l), true)] : []));
}

function banqueUtilisateur(u, b, choix, touchable) {
  const c = choix[b.sport];
  const detail = [b.positions.map((p) => nomPosition(c, p) + (b.calibres[p] ? ' ' + b.calibres[p] : '')).join(', '),
    b.regions.map(nomRegion).join(', ')].filter(Boolean).join(' · ');
  const pause = async () => {
    try {
      await enregistrerBanque(u, { ...b, en_pause: !b.en_pause });
      dire(b.en_pause ? 'De retour dans la banque générale.' : 'En pause.');
      await afficher();
    } catch (e) { dire(e.message, true); }
  };
  return rangFiche(['Remplaçant · ' + b.nom, b.en_pause ? [' ', el('span', { classe: 'pastille ambre-fond' }, 'En pause')] : null].flat(),
    detail, ...(touchable ? [petitBouton('Modifier', () => modifierBanque(u, b, c)),
      petitBouton(b.en_pause ? 'Reprendre' : 'Mettre en pause', pause),
      petitBouton('Retirer', () => retirerDeLaBanque(u, b), true)] : []));
}

function compteUtilisateur(u, touchable) {
  const reinitialiser = async () => {
    try {
      await auth('recover', { email: u.courriel });
      dire('Code envoyé à ' + u.courriel + '.');
    } catch (e) { dire(e.message, true); }
  };
  const supprimer = () => {
    if (confirmer('Supprimer définitivement le compte ' + u.courriel + ' ?', 'SUPPRIMER')) {
      agir('admin_supprimer_utilisateur', { p_profil: u.id }, 'Compte supprimé.', () => aller('utilisateurs'));
    }
  };
  return el('div', { classe: 'fiche' }, el('div', { classe: 'actions' },
    touchable ? petitBouton('Réinitialiser le mot de passe', reinitialiser) : null,
    petitBouton('Voir son journal', () => aller('journal_utilisateur', u.id, nomDe(u))),
    touchable ? petitBouton('Supprimer le compte', supprimer, true) : null));
}

async function vueUtilisateur(id) {
  const [u] = await Promise.all([rpc('admin_fiche_utilisateur', { p_profil: id }), chargerRegions()]);
  if (!u) throw new Error('Compte introuvable.');
  const sports = [...new Set([...u.ligues, ...u.banques].map((x) => x.sport))];
  const choix = Object.fromEntries(await Promise.all(sports.map(async (s) =>
    [s, await rpc('admin_choix_sport', { p_sport: s })])));
  // Le propriétaire est protégé, et lui seul agit sur un autre administrateur
  // (la base le refuserait de toute façon). Sur son propre compte, on peut.
  const touchable = u.courriel === etat.courriel || (!u.proprietaire && (!u.admin || etat.proprietaire));

  return el('section', { classe: 'vue-utilisateur' },
    el('button', { classe: 'discret', onclick: () => aller('utilisateurs') }, '← Utilisateurs'),
    el('h2', {}, nomDe(u), ' ', u.proprietaire ? el('span', { classe: 'pastille proprio' }, 'Propriétaire')
      : u.admin ? el('span', { classe: 'pastille' }, 'Admin') : ''),
    el('p', { classe: 'doux' }, u.courriel, ' · inscrit le ', date(u.cree_le),
      ' · dernière connexion ', date(u.derniere_connexion, true)),
    el('h3', {}, 'Infos'), infosUtilisateur(u, touchable),
    el('div', { classe: 'entete-vue' }, el('h3', {}, 'Ligues'),
      touchable ? el('button', { type: 'button', onclick: () => ajouterALigue(u) }, 'Ajouter à une ligue') : null),
    el('div', { classe: 'fiche rangs' }, u.attentes.map((a) => rangAttente(a, lienLigue(a), touchable)),
      u.ligues.map((l) => ligueUtilisateur(u, l, choix, touchable)),
      u.attentes.length || u.ligues.length ? null : el('p', { classe: 'doux' }, 'Aucune ligue.')),
    el('div', { classe: 'entete-vue' }, el('h3', {}, 'Banque générale'),
      touchable ? el('div', { classe: 'actions' }, u.sports_banque.map((s) => el('button', { type: 'button',
        onclick: () => ajouterALaBanque(u, s) }, u.sports_banque.length > 1 ? 'Ajouter · ' + s.nom : 'Ajouter à la banque'))) : null),
    el('div', { classe: 'fiche rangs' }, u.banques.length ? u.banques.map((b) => banqueUtilisateur(u, b, choix, touchable))
      : el('p', { classe: 'doux' }, 'N’y est pas.')),
    el('h3', {}, 'Compte'), compteUtilisateur(u, touchable));
}

// Le détail d'une ligne, sans les numéros internes.
function detailJournal(d) {
  return [d.ligue, d.avant && d.roles ? rolesEnMots(d.avant) + ' → ' + rolesEnMots(d.roles) : rolesEnMots(d.roles || d.avant),
    [d.prenom, d.nom].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
}
const rolesEnMots = (texte) => (texte || '').split(', ').filter(Boolean).map(nomRole).join(', ');

async function vueJournalUtilisateur(id, nom) {
  const js = await rpc('admin_journal_utilisateur', { p_profil: id, p_limite: 300 });
  return el('section', {}, el('button', { classe: 'discret', onclick: () => aller('utilisateur', id) }, '← ' + nom),
    el('h2', {}, 'Journal'),
    js.length ? tableau(['Quand', 'Qui', 'Action', 'Détail'], js.map((j) => el('tr', {},
      el('td', {}, date(j.fait_le, true)), el('td', {}, j.auteur), el('td', {}, ACTIONS_JOURNAL[j.action] || j.action),
      el('td', {}, detailJournal(j.detail || {}))))) : el('p', { classe: 'doux' }, 'Rien au journal.'));
}
