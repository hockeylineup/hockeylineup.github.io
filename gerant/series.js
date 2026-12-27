// « Séries éliminatoires » d'une saison à équipes fixes (27 décembre 2026) :
// le pendant de Series/ dans l'app. La base décide de tout (68_series.sql) :
// les affrontements, le prix d'une ronde, les matchs qui naissent. Une base
// qui n'a pas ces fonctions ne montre rien de plus.
'use strict';

const FORMATS = [[1, tr('1 match')], [3, tr('2 de 3')], [5, tr('3 de 5')], [7, tr('4 de 7')]];
const nomFormat = (f) => (FORMATS.find(([n]) => n === f) || [0, ''])[1];
// `reste` : les rondes qui suivent ; 0, la finale.
const nomRonde = (reste) => [tr('Finale'), tr('Demi-finales'), tr('Quarts de finale'), tr('Huitièmes de finale')][reste] || tr('Première ronde');
const enJetons = (n) => n + ' ' + (n > 1 ? tr('jetons') : tr('jeton'));
const quandSerie = (d) => new Date(d).toLocaleString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const ser = { offertes: false, jetons: null, donnees: null };

/** Avec la saison choisie ; muet si la base ne connaît pas les séries. */
async function chargerSeries(saison) {
  const muet = (p) => p.catch(() => null);
  const [offertes, jetons, donnees] = await Promise.all([muet(rpc('series_actives')),
    muet(rpc('jetons_matchs', { p_ligue: etat.ligue })), saison ? muet(rpc('series', { p_saison: saison })) : null]);
  Object.assign(ser, { offertes: offertes === true, jetons, donnees });
}

// --- Le réglage ----------------------------------------------------------------
const REGLAGE_NEUF = { actif: false, equipes: 8, formats: [7, 5, 3, 3, 3] };

function reglageDe(s) {
  if (!s) return { ...REGLAGE_NEUF, formats: [...REGLAGE_NEUF.formats] };
  const formats = s.formats.length ? [...s.formats] : [3];
  while (formats.length < 5) formats.push(formats[formats.length - 1]);
  return { actif: true, equipes: s.equipes, formats };
}

/** Les rondes, la première d'abord ; sans équipes inscrites, le nombre qualifié tient lieu de compte. */
function rondesReglage(r, inscrites) {
  const n = Math.min(r.equipes ?? Infinity, inscrites > 1 ? inscrites : r.equipes ?? 8);
  if (n < 2) return [];
  let total = 1;
  while (2 ** total < n) total++;
  return Array.from({ length: total }, (_, i) => {
    const reste = total - 1 - i;
    const duels = i === 0 ? n - 2 ** (total - 1) : 2 ** reste;
    return { reste, matchs: duels * (r.formats[reste] + 1) / 2 };
  });
}

const corpsReglage = (saison, r) => ({ p_saison: saison, p_actif: r.actif, p_equipes: r.equipes, p_formats: r.formats });

/** L'interrupteur, les équipes et le format de chaque ronde ; `r` se modifie sur place. */
function champsSeries(r, inscrites, donnees) {
  const boite = el('div', { classe: 'reglage-series' });
  const lancees = donnees ? donnees.rondes.filter((x) => x.lancee) : [];
  const rendre = () => {
    const rondes = rondesReglage(r, lancees.length ? donnees.nb_equipes : inscrites);
    const prix = (ser.jetons && ser.jetons.prix_series) || 0;
    const equipes = el('select', { disabled: lancees.length > 0, onchange: (e) => { r.equipes = Number(e.target.value) || null; rendre(); } },
      [2, 4, 8, 16].map((n) => el('option', { value: n }, n)), el('option', { value: '' }, tr('Toutes')));
    equipes.value = r.equipes ?? '';
    boite.replaceChildren(
      el('label', { classe: 'case' }, el('input', { type: 'checkbox', checked: r.actif, disabled: lancees.length > 0,
        onchange: (e) => { r.actif = e.target.checked; rendre(); } }), tr('Séries éliminatoires')),
      ...(r.actif ? [el('label', null, tr('Équipes qualifiées'), equipes), ...rondes.map((x) => {
        const format = el('select', { disabled: lancees.some((l) => l.reste === x.reste),
          onchange: (e) => { r.formats[x.reste] = Number(e.target.value); rendre(); } },
        FORMATS.map(([n, t]) => el('option', { value: n }, t)));
        format.value = r.formats[x.reste];
        return el('label', null, el('span', null, nomRonde(x.reste) + ' ', el('small', { classe: 'doux' },
          x.matchs + ' ' + (x.matchs > 1 ? tr('matchs') : tr('match')) + (prix ? ' · ' + enJetons(x.matchs * prix) : ''))), format);
      }), prix ? el('p', { classe: 'doux' }, tr('Total : %@, payés ronde par ronde. Les matchs supplémentaires sont gratuits.',
        enJetons(rondes.reduce((t, x) => t + x.matchs, 0) * prix))) : null].filter(Boolean) : []));
  };
  rendre();
  return boite;
}

// --- La carte d'une saison -------------------------------------------------------
function carteSeries(s, boite) {
  const d = ser.donnees;
  if (s.mode !== 'fixe' || (!d && !ser.offertes)) return null;
  const reglage = reglageDe(d), avant = JSON.stringify(reglage);
  const formulaire = el('form', { classe: 'champs', onsubmit: (ev) => {
    ev.preventDefault();
    if (JSON.stringify(reglage) === avant) return;
    if (d && !reglage.actif && !confirm(tr('Retirer les séries de la saison ?'))) return;
    agirSaison(boite, () => rpc('regler_series', corpsReglage(s.id, reglage)), tr('Enregistré.'));
  } }, champsSeries(reglage, sai.equipes.length, d), el('button', { type: 'submit' }, tr('Enregistrer')));
  if (!d) return carte(tr('Séries éliminatoires'), formulaire);
  return carte(tr('Séries éliminatoires'), champion(d), gestesSeries(s, d, boite),
    d.rondes.length ? el('div', null,
      d.statut === 'prevue' ? el('p', { classe: 'doux' }, tr('Selon le classement actuel')) : null,
      arbreSeries(d, (duel) => ouvrirSerie(s, d, duel, boite)))
      : el('p', { classe: 'doux' }, tr('Il faut au moins deux équipes.')),
    el('details', null, el('summary', null, tr('Réglages')), formulaire));
}

function champion(d) {
  const finale = d.duels.find((x) => x.gagnant && x.gagnant === d.champion && x.tour === d.rondes.length);
  if (!d.champion || !finale) return null;
  const c = cote(finale, finale.equipe_a === d.champion ? 'a' : 'b');
  return el('p', { classe: 'champions' }, el('small', null, tr('Champions')), pastille(c.couleur), el('strong', null, c.nom));
}

const ser_duels = (d, tour) => d.duels.filter((x) => x.tour === tour).sort((a, b) => a.position - b.position);

function gestesSeries(s, d, boite) {
  const enCours = d.rondes.find((r) => r.lancee && !r.finie);
  const derniere = d.rondes.filter((r) => r.lancee).pop();
  const suivante = enCours ? null : d.rondes.find((r) => !r.lancee);
  const annulable = derniere && !ser_duels(d, derniere.tour).flatMap((x) => x.matchs)
    .some((m) => m.statut === 'joue' || new Date(m.debut) <= new Date());
  const reste = enCours ? ser_duels(d, enCours.tour).filter((x) => !x.gagnant).length : 0;
  if (!enCours && !suivante && !annulable) return null;
  return el('div', { classe: 'gestes-series' },
    enCours ? el('span', null, el('strong', null, nomRonde(enCours.reste)), ' · '
      + (reste > 1 ? tr('%@ séries à finir', reste) : tr('%@ série à finir', reste))) : null,
    suivante ? el('button', { type: 'button', onclick: () => ouvrirLancement(s, d, suivante, boite) },
      tr('Lancer : %@', nomRonde(suivante.reste)) + (suivante.jetons ? ' · ' + enJetons(suivante.jetons) : '')) : null,
    annulable ? el('button', { type: 'button', classe: 'danger', onclick: () => {
      const effet = derniere.jetons ? tr('Ses matchs s\'effacent et %@ reviennent à la ligue.', enJetons(derniere.jetons)) : tr('Ses matchs s\'effacent.');
      if (confirm(tr('Annuler la ronde « %@ » ?', nomRonde(derniere.reste)) + '\n' + effet))
        agirSaison(boite, () => rpc('annuler_ronde', { p_saison: s.id }), tr('Ronde annulée.'));
    } }, tr('Annuler la ronde')) : null);
}

// --- L'arbre -----------------------------------------------------------------------
const cote = (d, c) => ({ equipe: d['equipe_' + c], nom: d['nom_' + c] || '', couleur: d['couleur_' + c], rang: d['rang_' + c], victoires: d['victoires_' + c] });

function pastille(couleur) {
  const p = el('i', { classe: 'pastille-equipe', 'aria-hidden': 'true' });
  if (/^#[0-9a-f]{6}$/i.test(couleur || '')) p.style.background = couleur;
  return p;
}

/** « Loups mènent 2-1 », « Égalité 1-1 », « 2 de 3 ». */
function etatSerie(d, format) {
  if (d.exempt) return tr('Exemptée');
  const haut = Math.max(d.victoires_a, d.victoires_b), bas = Math.min(d.victoires_a, d.victoires_b);
  const pluriel = (nom) => /[sx]$/i.test(nom);
  if (d.gagnant) {
    const nom = (d.gagnant === d.equipe_a ? d.nom_a : d.nom_b) || '';
    if (format === 1) return pluriel(nom) ? tr('%@ gagnent', nom) : tr('%@ gagne', nom);
    return pluriel(nom) ? tr('%@ gagnent %@-%@', nom, haut, bas) : tr('%@ gagne %@-%@', nom, haut, bas);
  }
  if (!haut) return nomFormat(format);
  if (haut === bas) return tr('Égalité %@-%@', haut, bas);
  const nom = (d.victoires_a > d.victoires_b ? d.nom_a : d.nom_b) || '';
  return pluriel(nom) ? tr('%@ mènent %@-%@', nom, haut, bas) : tr('%@ mène %@-%@', nom, haut, bas);
}

function ligneCote(d, c) {
  const x = cote(d, c);
  return el('span', { classe: 'cote-serie' + (!x.equipe || (d.gagnant && d.gagnant !== x.equipe) ? ' doux' : d.gagnant ? ' gagnant' : '') },
    x.equipe ? el('small', null, x.rang ?? '') : null, x.equipe ? pastille(x.couleur) : null,
    el('span', { classe: 'nom-serie' }, x.equipe ? x.nom : tr('À venir')),
    d.id && d.equipe_a && d.equipe_b ? el('b', null, x.victoires) : null);
}

/**
 * Jusqu'à 8 équipes, l'arbre va vers le centre : une moitié en haut, l'autre
 * en bas, la finale au milieu. Au-delà, il se lit de gauche à droite.
 */
function arbreSeries(d, ouvrir) {
  const total = d.rondes.length;
  const carteDuel = (x) => {
    const format = d.rondes[x.tour - 1].format;
    const contenu = [ligneCote(x, 'a'), x.exempt ? null : ligneCote(x, 'b'), el('small', { classe: 'doux' }, etatSerie(x, format))];
    const classe = 'carte-serie' + (x.tour === total ? ' finale' : '');
    return x.id && !x.exempt && x.equipe_a && x.equipe_b
      ? el('button', { type: 'button', classe, onclick: () => ouvrir(x) }, contenu) : el('div', { classe }, contenu);
  };
  const titre = (tour) => el('h4', null, nomRonde(d.rondes[tour - 1].reste));
  if (total > 3) return el('div', { classe: 'arbre-large', tabindex: 0 }, d.rondes.map((r) => el('div', { classe: 'colonne-serie' }, titre(r.tour),
    el('div', { classe: 'duels-colonne' }, ser_duels(d, r.tour).map((x) => el('div', { classe: 'case-serie' }, carteDuel(x)))))));
  const moitie = (tour, haut) => { const t = ser_duels(d, tour), n = t.length / 2; return haut ? t.slice(0, n) : t.slice(n); };
  const rangee = (duels) => el('div', { classe: 'rangee-series' }, duels.map(carteDuel));
  const raccord = (n, bas) => el('div', { classe: 'raccord' + (n > 1 ? ' double' : '') + (bas ? ' bas' : ''), 'aria-hidden': 'true' });
  const lignes = [];
  for (let t = 1; t < total; t++) lignes.push(titre(t), rangee(moitie(t, true)), raccord(moitie(t, true).length));
  lignes.push(titre(total), rangee(ser_duels(d, total)));
  for (let t = total - 1; t >= 1; t--) lignes.push(raccord(moitie(t, false).length, true), rangee(moitie(t, false)));
  return el('div', { classe: 'arbre-centre' }, lignes);
}

// --- Les fenêtres --------------------------------------------------------------------
/** `envoyer` rejoint la base : la fenêtre ne se ferme qu'ensuite, et garde l'erreur. */
function fenetre(titre, contenu, action, envoyer, pret = true) {
  const erreur = el('p', { classe: 'erreur', role: 'alert', hidden: true });
  const valider = action ? el('button', { type: 'submit', disabled: !pret }, action) : null;
  const f = el('dialog', { classe: 'fenetre-series', 'aria-label': titre }, el('form', { classe: 'champs', onsubmit: async (ev) => {
    ev.preventDefault();
    if (!envoyer) return;
    valider.disabled = true; erreur.hidden = true;
    try { await envoyer(); f.close(); } catch (e) { erreur.textContent = e.message; erreur.hidden = false; valider.disabled = false; }
  } }, el('h3', { tabindex: -1, autofocus: true }, titre), contenu, erreur, el('div', { classe: 'gestes-series' }, valider,
    el('button', { type: 'button', classe: 'discret', onclick: () => f.close() }, action ? tr('Annuler') : tr('Fermer')))));
  f.addEventListener('close', () => f.remove());
  document.body.append(f);
  f.showModal();
  return f;
}

const versLocal = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

function ouvrirLancement(s, d, ronde, boite) {
  const duels = ser_duels(d, ronde.tour), jouees = duels.filter((x) => !x.exempt).length;
  // Une semaine après le dernier match, à la même heure et au même endroit.
  const dernier = sai.matchs[sai.matchs.length - 1];
  const depart = dernier ? new Date(dernier.debut) : new Date(new Date().setHours(21, 0, 0, 0));
  do depart.setDate(depart.getDate() + 7); while (depart < new Date());
  const debut = el('input', { type: 'datetime-local', required: true, valeur: versLocal(depart) });
  const cases = JOURS.map(([n, t]) => el('label', { classe: 'case' }, el('input', { type: 'checkbox', value: n, checked: n === depart.getDay() + 1 }), t));
  const ecart = el('input', { type: 'number', min: 0, max: 600, step: 5, required: true, valeur: 60 });
  const lieu = el('select', null, el('option', { value: '' }, tr('Sans lieu')),
    etat.lieux.filter((l) => l.saison_id === s.id).map((l) => el('option', { value: l.id }, l.nom)));
  if (dernier && [...lieu.options].some((o) => o.value === dernier.lieu_id)) lieu.value = dernier.lieu_id;
  const j = ser.jetons, solde = j ? j.disponibles : 0;
  const payable = !ronde.jetons || (!!j && j.permis && solde >= ronde.jetons);
  fenetre(nomRonde(ronde.reste) + ' · ' + nomFormat(ronde.format), [
    el('div', { classe: 'affrontements' }, duels.map((x) => el('div', null, ligneCote(x, 'a'),
      x.exempt ? el('small', { classe: 'doux' }, tr('Exemptée')) : ligneCote(x, 'b')))),
    ronde.tour === 1 && d.matchs_restants ? el('p', { classe: 'ambre' }, d.matchs_restants > 1
      ? tr('%@ matchs de la saison restent à jouer : le classement peut changer.', d.matchs_restants)
      : tr('1 match de la saison reste à jouer : le classement peut changer.')) : null,
    el('label', null, tr('Premier match'), debut),
    ronde.format > 1 ? el('div', { classe: 'en-ligne jours-series' }, cases) : null,
    jouees > 1 ? el('label', null, tr('Minutes entre deux séries'), ecart) : null,
    el('label', null, tr('Lieu'), lieu),
    ronde.jetons ? el('p', null, el('strong', null, tr('Total') + ' : ' + enJetons(ronde.jetons)), ' ',
      el('span', { classe: payable ? 'doux' : 'erreur' }, '· ' + tr('Solde de la ligue') + ' : ' + enJetons(solde))) : null,
    ronde.jetons && j && !j.permis ? el('p', { classe: 'erreur' }, tr('Le gérant de la ligue ne permet pas aux assistants d\'utiliser les jetons.'))
      : !payable ? el('p', null, el('a', { href: '../jetons/' }, tr('Acheter des jetons'))) : null,
  ], tr('Lancer'), async () => {
    const quand = new Date(debut.value);
    if (!(quand > new Date())) throw new Error(tr('Choisis une date à venir.'));
    const jours = cases.map((x) => x.firstChild).filter((x) => x.checked).map((x) => Number(x.value)).sort((a, b) => a - b);
    // `p_jetons` : le prix affiché ; s'il a changé, rien n'est débité.
    await rpc('lancer_ronde', { p_saison: s.id, p_debut: quand.toISOString(), p_jours: ronde.format > 1 && jours.length ? jours : null,
      p_ecart: jouees > 1 ? Number(ecart.value) : 0, p_lieu: lieu.value || null, p_jetons: ronde.jetons });
    dire(tr('Ronde lancée.'), false, true);
    await chargerSaisons(boite);
  }, payable);
}

function ouvrirSerie(s, d, duel, boite) {
  const format = d.rondes[duel.tour - 1].format;
  const vivants = duel.matchs.filter((m) => m.statut !== 'annule').length;
  // Combien de matchs auront lieu à coup sûr ; les autres gardent leur date.
  const certains = Math.min(format, (format + 1) / 2 + Math.min(duel.victoires_a, duel.victoires_b));
  const manque = !duel.gagnant && duel.dates.length > 0 && vivants < certains;
  const auBesoin = duel.gagnant ? [] : duel.dates.map((x, i) => [i + 1, x]).slice(certains, format);
  const nomDe = (id) => (id === duel.equipe_a ? duel.nom_a : duel.nom_b) || '?';
  const debut = el('input', { type: 'datetime-local', required: true });
  fenetre(nomRonde(d.rondes[duel.tour - 1].reste), [
    el('div', { classe: 'affrontements' }, el('div', null, ligneCote(duel, 'a'), ligneCote(duel, 'b'),
      el('small', { classe: 'doux' }, [nomFormat(format), duel.victoires_a + duel.victoires_b ? etatSerie(duel, format) : null].filter(Boolean).join(' · ')))),
    el('table', { classe: 'tableau-series' }, el('tbody', null,
      duel.matchs.map((m) => el('tr', null, el('td', null, m.numero ? tr('Match %@', m.numero) : ''), el('td', null, quandSerie(m.debut)),
        el('td', null, nomDe(m.domicile) + ' – ' + nomDe(m.visiteur)),
        el('td', null, m.statut === 'annule' ? tr('Annulé') : m.statut === 'joue' && m.buts_domicile != null ? m.buts_domicile + ' – ' + m.buts_visiteur : ''))),
      auBesoin.map(([n, x]) => el('tr', { classe: 'doux' }, el('td', null, tr('Match %@', n)), el('td', null, quandSerie(x)),
        el('td', null, tr('Au besoin')), el('td', null, ''))))),
    manque ? el('label', null, tr('Ajouter le match manquant') + ' · ' + tr('Sans frais.'), debut) : null,
  ], manque ? tr('Ajouter') : null, manque ? async () => {
    await rpc('ajouter_match_serie', { p_duel: duel.id, p_debut: new Date(debut.value).toISOString() });
    dire(tr('Match ajouté.'), false, true);
    await chargerSaisons(boite);
  } : null);
}
