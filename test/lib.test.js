import test from 'node:test';
import assert from 'node:assert/strict';
import { norm, cle, fichesSimilaires, datePermutee, identitesAProposer, dateUnElement, distanceTexte, secToIso, isoToSec, formatDateFr, searchIndividus, ligneEnCours, ligneActuelle, debutAnneeScolaire, elevesExclus, filterOptions, cellText, isInvalidCell, suggestNoms, banUrl, parseBan, banUrlPoint, parseBanPoint, typePourNiveau, itineraireUrl, parseItineraire, dureeTexte, parseCoord, distanceKm, etabsProches, pixelMonde, lonLatDepuisPixel, parseBanLieux, vueSurPoints, tuileUrl, niveauxPour, typeEtab, libelleEtab, toIndividus, rechercheLibre, libelleEleve, elevesDuDispositif, trierEleves, effectifsParEtab, statutsEleves, alerteFinDroits, libelleAlerteFin, infosManquantes, occupation, reperesSecteur } from '../src/lib.js';

// Valeurs de référence produites par la formule Python de la colonne `Cle` d'Individus.
const REFERENCE_PYTHON = [
  ['Éloïse', 'eloise'],
  ['Jean-Pierre', 'jeanpierre'],
  ["O'Brien", 'obrien'],
  ['de la Fontaine', 'delafontaine'],
  ['Œuvre', 'uvre'],
  ['Straße', 'strae'],
  ['Muñoz', 'munoz'],
  ['Łukasz', 'ukasz'],
  ['ÇA Va', 'cava'],
  ['  Léa  ', 'lea'],
  ['Anne-Sophie2', 'annesophie'],
  ['', ''],
  [null, ''],
  ['İbrahim', 'ibrahim'],
  ['Ａｂｃ', 'abc'],
];

test('norm() est identique à la normalisation Python de Cle', () => {
  for (const [entree, attendu] of REFERENCE_PYTHON) assert.equal(norm(entree), attendu, `entrée : ${entree}`);
});

test('cle() : date présente ou absente', () => {
  assert.equal(cle('Éloïse', 'Jean-Pierre', '2015-03-09'), 'eloise|jeanpierre|2015-03-09');
  assert.equal(cle('', '', ''), '||');
  assert.equal(cle('Dupont', 'Léa', ''), 'dupont|lea|');
});

test('dates : aller-retour secondes <-> ISO', () => {
  assert.equal(secToIso(isoToSec('2015-03-09')), '2015-03-09');
  assert.equal(isoToSec('2015-02-30'), null); // date inexistante refusée
  assert.equal(isoToSec(''), null);
  assert.equal(secToIso('texte'), '');
  assert.equal(secToIso(null), '');
  assert.equal(formatDateFr('2015-03-09'), '09/03/2015');
  assert.equal(formatDateFr(''), '');
});

const lignes = [
  { id: 1, nom: 'Martin', prenom: 'Léa', ddn: '2014-05-01', cle: 'martin|lea|2014-05-01' },
  { id: 2, nom: 'Martin-Durand', prenom: 'Lucas', ddn: '2013-01-12', cle: '' },
  { id: 3, nom: 'Dubois', prenom: 'Éloïse', ddn: '', cle: '' },
];

test('searchIndividus : sans accents, casse ni tirets', () => {
  assert.deepEqual(searchIndividus(lignes, { nom: 'MARTIN' }).rows.map((r) => r.id), [1, 2]);
  assert.deepEqual(searchIndividus(lignes, { nom: 'martin durand' }).rows.map((r) => r.id), [2]);
  assert.deepEqual(searchIndividus(lignes, { prenom: 'eloise' }).rows.map((r) => r.id), [3]);
  assert.deepEqual(searchIndividus(lignes, { nom: 'martin', iso: '2014-05-01' }).rows.map((r) => r.id), [1]);
  assert.equal(searchIndividus(lignes, { nom: 'zzz' }).total, 0);
});

test('searchIndividus : limite et total', () => {
  const beaucoup = Array.from({ length: 80 }, (_, i) => ({ id: i + 1, nom: 'Nom', prenom: `P${i}`, ddn: '', cle: '' }));
  const r = searchIndividus(beaucoup, { nom: 'nom' }, 50);
  assert.equal(r.total, 80);
  assert.equal(r.rows.length, 50);
});

test('filterOptions : mots dans le désordre, sans accents, chiffres conservés', () => {
  const opts = [
    { value: 1, label: 'Collège Jean Jaurès (Albi)' },
    { value: 2, label: 'École élémentaire Jules Ferry (Gaillac)' },
    { value: 3, label: 'Collège Lapérouse 2 (Albi)' },
  ];
  assert.deepEqual(filterOptions(opts, 'albi college').rows.map((o) => o.value), [1, 3]);
  assert.deepEqual(filterOptions(opts, 'JAURES').rows.map((o) => o.value), [1]);
  assert.deepEqual(filterOptions(opts, 'laperouse 2').rows.map((o) => o.value), [3]);
  assert.deepEqual(filterOptions(opts, '').rows.map((o) => o.value), [1, 2, 3]);
  assert.equal(filterOptions(opts, 'zzz').total, 0);
  assert.equal(filterOptions(opts, '', 2).rows.length, 2);
  assert.equal(filterOptions(opts, '', 2).total, 3);
});

test('ligneEnCours : dernière ligne datée <= aujourd\'hui, départage par id', () => {
  const l = [
    { id: 1, date: '2025-09-01' },
    { id: 2, date: '2026-09-01' },
    { id: 3, date: '2026-09-01' },
    { id: 4, date: '2027-09-01' }, // futur (positionnement n+1)
    { id: 5, date: '' },
  ];
  assert.equal(ligneEnCours(l, '2026-11-16').id, 3);
  assert.equal(ligneEnCours(l, '2025-10-01').id, 1);
  assert.equal(ligneEnCours(l, '2024-01-01'), null);
});

test('cellText / isInvalidCell : cellules invalides de Grist', () => {
  const invalide = ['E', 'InvalidTypedValue', 'Ref', 'Sortie du département'];
  assert.equal(isInvalidCell(invalide), true);
  assert.equal(isInvalidCell(12), false);
  assert.equal(cellText(invalide), 'Sortie du département');
  assert.equal(cellText(['E', 'ZeroDivisionError']), 'erreur ZeroDivisionError');
  assert.equal(cellText(['L', 'a', 'b']), 'a, b');
  assert.equal(cellText(null), '');
  assert.equal(cellText(0), '0');
  assert.equal(cellText('Léa'), 'Léa');
});

test('suggestNoms() : début de nom, sans accents ni espaces, graphie la plus fréquente, regroupé', () => {
  const rows = [
    { nom: 'Martin' }, { nom: 'MARTIN' }, { nom: 'Martin' }, { nom: 'Martinez' },
    { nom: 'de la Fontaine' }, { nom: 'Muñoz' }, { nom: 'Durand' },
  ];
  assert.deepEqual(suggestNoms(rows, 'mar'), [
    { value: 'Martin', label: 'Martin (3 fiches)' },
    { value: 'Martinez', label: 'Martinez (1 fiche)' },
  ]);
  assert.deepEqual(suggestNoms(rows, 'DE LA F').map((s) => s.value), ['de la Fontaine']);
  assert.deepEqual(suggestNoms(rows, 'munoz').map((s) => s.value), ['Muñoz']);
  assert.deepEqual(suggestNoms(rows, 'm'), []); // trop court
  assert.deepEqual(suggestNoms(rows, 'zzz'), []);
  assert.equal(suggestNoms(rows, 'ma', 1).length, 1);
});

test('banUrl() : paramètres encodés, longueur bornée', () => {
  const u = new URL(banUrl('  8  bd du Port  Amiens '));
  assert.equal(u.origin + u.pathname, 'https://data.geopf.fr/geocodage/search/');
  assert.equal(u.searchParams.get('q'), '8 bd du Port Amiens');
  assert.equal(u.searchParams.get('autocomplete'), '1');
  assert.equal(new URL(banUrl('x'.repeat(500))).searchParams.get('q').length, 200);
});

test('parseBan() : sépare voie, code postal et commune ; écarte les communes seules et les réponses incomplètes', () => {
  const json = {
    features: [
      { properties: { label: '8 Boulevard du Port 80000 Amiens', name: '8 Boulevard du Port', postcode: '80000', city: 'Amiens', type: 'housenumber' } },
      { properties: { label: 'Amiens', name: 'Amiens', postcode: '80000', city: 'Amiens', type: 'municipality' } },
      { properties: { label: 'Rue sans code', name: 'Rue sans code', city: 'Ailleurs', type: 'street' } },
      { properties: { name: 'Chemin de Peyre', postcode: '01000', city: 'Bourg', type: 'street' } },
    ],
  };
  assert.deepEqual(parseBan(json), [
    { label: '8 Boulevard du Port 80000 Amiens', adresse: '8 Boulevard du Port', cp: '80000', commune: 'Amiens' },
    { label: 'Chemin de Peyre 01000 Bourg', adresse: 'Chemin de Peyre', cp: '01000', commune: 'Bourg' },
  ]);
  assert.deepEqual(parseBan(null), []);
  assert.deepEqual(parseBan({}), []);
});

test('niveauxPour() : filtre par type en gardant l\'ordre des choix, sans jamais renvoyer une liste vide', () => {
  const tous = ['GS', 'CP', 'CM2', '6G', '3G', 'Lycée', '2PRO'];
  const parType = { ECO: ['GS', 'CP', 'CM2', 'CE1'], CLG: ['3G', '6G'], VIDE: ['inconnu'] };
  assert.deepEqual(niveauxPour('ECO', tous, parType), ['GS', 'CP', 'CM2']); // CE1 absent des choix : ignoré
  assert.deepEqual(niveauxPour('CLG', tous, parType), ['6G', '3G']); // ordre des choix Grist, pas celui de la config
  assert.deepEqual(niveauxPour('Autre', tous, parType), tous);
  assert.deepEqual(niveauxPour('', tous, parType), tous);
  assert.deepEqual(niveauxPour(undefined, tous, parType), tous);
  assert.deepEqual(niveauxPour('VIDE', tous, parType), tous); // aucun niveau en commun : pas de liste vide
});

test('typeEtab et libelleEtab', () => {
  assert.equal(typeEtab('CLG'), 'CLG');
  assert.equal(typeEtab(' eco '), 'ECO');
  assert.equal(typeEtab('', 'E.E.PU JEAN MONNET (FENOUILLET)'), 'ECO');
  assert.equal(typeEtab('Autre', 'COLLEGE VICTOR HUGO'), 'CLG');
  assert.equal(typeEtab('', 'Truc'), '');
  assert.equal(libelleEtab('E.E.PU HENRI PUIS (ST ORENS DE GAMEVILLE)', 'Saint-Orens-de-Gameville'), 'E.E.PU HENRI PUIS (ST ORENS DE GAMEVILLE)');
  assert.equal(libelleEtab('0310001A - COLLEGE VICTOR HUGO', 'Toulouse'), 'COLLEGE VICTOR HUGO (Toulouse)');
  assert.equal(libelleEtab('COLLEGE X ()', ''), 'COLLEGE X');
  assert.equal(libelleEtab('0311584D COLLEGE MARENGO (TOULOUSE) (Toulouse)', 'Toulouse'), 'COLLEGE MARENGO (TOULOUSE)');
  assert.equal(libelleEtab('COLLEGE X', 'Muret'), 'COLLEGE X (Muret)');
});

test('rechercheLibre : nom, prénom et date dans le désordre', () => {
  const rows = [
    { id: 1, nom: 'DUPONT', prenom: 'Léa', ddn: '2015-03-12' },
    { id: 2, nom: 'DUPONT', prenom: 'Léo', ddn: '2016-05-01' },
    { id: 3, nom: 'MARTIN', prenom: 'Éloïse', ddn: '' },
  ];
  assert.equal(rechercheLibre(rows, 'dupont').total, 2);
  assert.deepEqual(rechercheLibre(rows, 'léa dupont').rows.map((r) => r.id), [1]);
  assert.deepEqual(rechercheLibre(rows, 'dupont 2016').rows.map((r) => r.id), [2]);
  assert.deepEqual(rechercheLibre(rows, '12/03/2015 dupont').rows.map((r) => r.id), [1]);
  assert.deepEqual(rechercheLibre(rows, 'eloise').rows.map((r) => r.id), [3]);
  assert.equal(rechercheLibre(rows, 'd').total, 0);
  assert.equal(libelleEleve(rows[0]), 'DUPONT Léa, né(e) le 12/03/2015');
  assert.match(libelleEleve(rows[2]), /non renseignée/);
});

test('elevesDuDispositif : seule la ligne en cours compte ; attente et autres situations écartées', () => {
  const L = (eleve, id, date, affectation, situation = 'En ULIS', attente = false, niveau = 'CM2') => ({ eleve, id, date, affectation, situation, attente, niveau });
  const lignes = [
    L(1, 1, '2025-09-01', 7), L(1, 2, '2026-09-01', 8), // 1 : parti vers 8
    L(2, 3, '2026-09-01', 7), // 2 : présent
    L(3, 4, '2026-09-01', 7, 'En ULIS', true), // 3 : liste d'attente
    L(4, 5, '2026-09-01', 7, 'Retour classe ordinaire'), // 4 : autre situation
    L(5, 6, '2027-09-01', 7), // 5 : affectation future, pas encore en cours
    L(6, 7, '2024-09-01', 7), L(6, 8, '2026-10-01', 7, 'Exclusion'), // 6 : en cours = exclusion
  ];
  const r = elevesDuDispositif(lignes, 7, '2026-11-18');
  assert.deepEqual(r.rows.map((x) => x.eleve), [2]);
  assert.equal(r.attente, 1);
  assert.equal(r.autres, 2);
  const tout = elevesDuDispositif(lignes, 7, '2026-11-18', { inclure: true });
  assert.deepEqual(tout.rows.map((x) => x.eleve).sort(), [2, 3, 4, 6]);
  assert.deepEqual(elevesDuDispositif(lignes, 8, '2026-11-18').rows.map((x) => x.eleve), [1]);
});

test('trierEleves : nom, classe (ordre des choix), date de première notification (vides à la fin)', () => {
  const rows = [
    { nom: 'MARTIN', prenom: 'Zoé', niveau: 'CM2', premiere: '2022-09-01', fin: '' },
    { nom: 'DUPONT', prenom: 'Léa', niveau: 'CP', premiere: '', fin: '2027-06-30' },
    { nom: 'DURAND', prenom: 'Éli', niveau: '6G', premiere: '2020-09-01', fin: '2026-06-30' },
    { nom: 'ABEL', prenom: 'Ann', niveau: 'Inconnu', premiere: '2021-09-01', fin: '' },
  ];
  const niveaux = ['CP', 'CE1', 'CM2', '6G'];
  const noms = (k, d) => trierEleves(rows, k, d, niveaux).map((r) => r.nom);
  assert.deepEqual(noms('nom', 1), ['ABEL', 'DUPONT', 'DURAND', 'MARTIN']);
  assert.deepEqual(noms('nom', -1), ['MARTIN', 'DURAND', 'DUPONT', 'ABEL']);
  assert.deepEqual(noms('classe', 1), ['DUPONT', 'MARTIN', 'DURAND', 'ABEL']);
  assert.deepEqual(noms('premiere', 1), ['DURAND', 'ABEL', 'MARTIN', 'DUPONT']);
  assert.deepEqual(noms('premiere', -1), ['MARTIN', 'ABEL', 'DURAND', 'DUPONT']); // sans date toujours en dernier
  assert.deepEqual(noms('fin', 1), ['DURAND', 'DUPONT', 'ABEL', 'MARTIN']);
});

test('effectifsParEtab : présents et liste d\'attente par établissement, ligne en cours seulement', () => {
  const L = (eleve, id, date, affectation, situation = 'En ULIS', attente = false) => ({ eleve, id, date, affectation, situation, attente });
  const lignes = [
    L(1, 1, '2025-09-01', 7), L(1, 2, '2026-09-01', 8), // 1 : en cours à 8
    L(2, 3, '2026-09-01', 7),
    L(3, 4, '2026-09-01', 7, 'En ULIS', true),
    L(4, 5, '2026-09-01', 8, 'Retour classe ordinaire'),
    L(5, 6, '2027-09-01', 8), // futur : ignoré
  ];
  const m = effectifsParEtab(lignes, '2026-11-18');
  assert.deepEqual(m.get(7), { presents: 1, attente: 1, ids: [2] });
  assert.deepEqual(m.get(8), { presents: 1, attente: 0, ids: [1] });
  assert.equal(m.size, 2);
});

test('alerteFinDroits : échue, proche, ok, sans date', () => {
  const today = '2026-11-18';
  assert.equal(alerteFinDroits('', today), null);
  assert.deepEqual(alerteFinDroits('2026-11-17', today), { niveau: 'expiree', jours: -1 });
  assert.deepEqual(alerteFinDroits('2026-11-18', today), { niveau: 'proche', jours: 0 });
  assert.equal(alerteFinDroits('2027-03-18', today).niveau, 'proche'); // 120 jours
  assert.equal(alerteFinDroits('2027-03-19', today).niveau, 'ok');
  assert.equal(alerteFinDroits('2027-03-19', today, 200).niveau, 'proche');
  assert.equal(libelleAlerteFin(alerteFinDroits('2026-06-30', today)), 'Échue depuis 5 mois');
  assert.equal(libelleAlerteFin(alerteFinDroits('2026-11-10', today)), 'Échue depuis 8 jours');
  assert.equal(libelleAlerteFin(alerteFinDroits('2026-11-19', today)), 'Fin dans 1 jour');
  assert.equal(libelleAlerteFin(alerteFinDroits('2026-11-18', today)), "Échoit aujourd'hui");
  assert.equal(libelleAlerteFin(alerteFinDroits('2027-01-20', today)), 'Fin dans 2 mois');
  assert.equal(libelleAlerteFin(alerteFinDroits('2028-01-01', today)), '');
});

test('infosManquantes : nom, prénom, date de naissance', () => {
  assert.deepEqual(infosManquantes({ nom: 'A', prenom: 'B', ddn: '2014-05-01' }), []);
  assert.deepEqual(infosManquantes({ nom: '', prenom: ' ', ddn: null }), ['nom', 'prénom', 'date de naissance']);
  const ok = { nom: 'A', prenom: 'B', ddn: '2014-05-01' };
  assert.deepEqual(infosManquantes(ok, { affecte: true, niveau: '' }), ['niveau']);
  assert.deepEqual(infosManquantes(ok, { affecte: true, niveau: 'CM2' }), []);
  assert.deepEqual(infosManquantes(ok, { affecte: false, niveau: '' }), [], 'liste d\'attente ou sans affectation : niveau non exigé');
  assert.deepEqual(infosManquantes({ nom: 'A', prenom: 'B', ddn: 'pas une date' }), ['date de naissance']);
  assert.deepEqual(infosManquantes({ nom: 'A', prenom: null, ddn: '2014-05-01' }), ['prénom']);
  assert.deepEqual(infosManquantes(null), []);
});

test('Actuellement_en_ULIS (Grist) décide du statut quand la colonne existe', () => {
  const L = (id, eleve, date, affectation, o = {}) => ({ id, eleve, date, affectation, situation: 'En ULIS', attente: false, ...o });
  const lignes = [
    // élève 1 : ancienne ligne et ligne récente, Grist ne marque que la récente
    L(1, 1, '2024-09-01', 7, { actuel: false }), L(2, 1, '2026-09-01', 8, { actuel: true }),
    // élève 2 : « En ULIS » à la date mais Grist dit non (ex. notification échue) → pas présent
    L(3, 2, '2026-10-01', 7, { actuel: false }),
    // élève 3 : liste d'attente marquée actuelle
    L(4, 3, '2026-09-01', 7, { actuel: true, attente: true }),
    // élève 4 : présent à 7
    L(5, 4, '2025-09-01', 7, { actuel: true }),
  ];
  const m = effectifsParEtab(lignes, '2026-11-18');
  assert.deepEqual(m.get(7), { presents: 1, attente: 1, ids: [4] });
  assert.deepEqual(m.get(8), { presents: 1, attente: 0, ids: [1] });
  const r = elevesDuDispositif(lignes, 7, '2026-11-18', { inclureAttente: true });
  assert.deepEqual(r.rows.map((x) => [x.eleve, x.statut]), [[3, 'attente'], [4, 'present']]);
  assert.equal(r.autres, 1);
  assert.deepEqual(elevesDuDispositif(lignes, 7, '2026-11-18').rows.map((x) => x.eleve), [4]);
  assert.deepEqual(elevesDuDispositif(lignes, 7, '2026-11-18', { inclureAutres: true }).rows.map((x) => x.eleve).sort(), [2, 4]);
  assert.equal(statutsEleves(lignes, '2026-11-18').length, 4);
});

test('ligneActuelle : Actuellement_en_ULIS décide, sinon la ligne datée la plus récente', () => {
  const L = (id, date, o = {}) => ({ id, date, affectation: 7, ...o });
  // colonne Grist présente : une scolarité de 2023 que Grist ne marque pas n'est plus « en cours »
  assert.equal(ligneActuelle([L(1, '2023-09-01', { actuel: false })], '2026-11-18'), null);
  assert.equal(ligneActuelle([L(1, '2023-09-01', { actuel: false }), L(2, '2025-09-01', { actuel: true })], '2026-11-18').id, 2);
  assert.equal(ligneActuelle([L(1, '2024-09-01', { actuel: true }), L(2, '2025-09-01', { actuel: true })], '2026-11-18').id, 2);
  // colonne absente : même règle que la formule Grist (dernière ligne, année scolaire en cours, « En ULIS » ou vide)
  assert.equal(ligneActuelle([L(1, '2023-09-01')], '2026-11-18'), null);
  assert.equal(ligneActuelle([L(1, '2026-09-01', { situation: 'En ULIS' })], '2026-11-18').id, 1);
  assert.equal(ligneActuelle([L(1, '2026-09-01', { situation: '' })], '2026-11-18').id, 1);
  assert.equal(ligneActuelle([L(1, '2026-09-01', { situation: 'Sortie' })], '2026-11-18'), null);
  assert.equal(ligneActuelle([L(1, '2026-09-01'), L(2, '2027-09-01')], '2026-11-18').id, 1, 'ligne future ignorée');
  assert.equal(ligneActuelle([L(1, '2026-08-31')], '2026-11-18'), null, 'année scolaire précédente');
  assert.equal(ligneActuelle([L(1, '2026-08-31')], '2026-08-31').id, 1, 'avant septembre : l\'année scolaire commence l\'an passé');
});

test('debutAnneeScolaire : 1er septembre de l\'année scolaire en cours', () => {
  assert.equal(debutAnneeScolaire('2026-11-18'), '2026-09-01');
  assert.equal(debutAnneeScolaire('2026-09-01'), '2026-09-01');
  assert.equal(debutAnneeScolaire('2026-08-31'), '2025-09-01');
  assert.equal(debutAnneeScolaire('2027-01-15'), '2026-09-01');
});

test('elevesExclus : dernière ligne en « Exclusion », même d\'une année scolaire passée', () => {
  const L = (id, eleve, date, situation) => ({ id, eleve, date, situation, affectation: 7 });
  const lignes = [
    L(1, 1, '2026-10-01', 'Exclusion'), // exclu
    L(2, 2, '2026-03-01', 'Exclusion'), L(3, 2, '2026-09-01', 'En ULIS'), // exclusion suivie d'un retour : plus exclu
    L(4, 3, '2025-05-01', 'Exclusion'), // exclusion de l'année précédente, pas encore réaffecté : toujours exclu
    L(5, 4, '2026-09-15', 'exclusion '), // casse et espace tolérés
    L(6, 5, '2027-01-10', 'Exclusion'), // date future : ignorée
    L(7, 6, '2026-09-20', 'Sortie du dispositif'),
  ];
  const r = elevesExclus(lignes, '2026-11-18');
  assert.deepEqual(r.map((x) => x.eleve), [1, 4, 3], 'plus récent d\'abord');
  assert.deepEqual(elevesExclus([], '2026-11-18'), []);
  // l'exclusion n'a pas d'établissement : on retient la dernière affectation connue
  const r2 = elevesExclus([
    { id: 1, eleve: 9, date: '2024-09-01', situation: 'En ULIS', affectation: 5, niveau: 'CE2' },
    { id: 2, eleve: 9, date: '2025-09-01', situation: 'En ULIS', affectation: 6, niveau: 'CM1' },
    { id: 3, eleve: 9, date: '2026-10-01', situation: 'Exclusion', affectation: 0, niveau: '' },
  ], '2026-11-18');
  assert.equal(r2[0].derniere.affectation, 6);
  assert.equal(r2[0].derniere.niveau, 'CM1');
  assert.equal(elevesExclus([{ id: 1, eleve: 9, date: '2026-10-01', situation: 'Exclusion', affectation: 0 }], '2026-11-18')[0].derniere, null);
});

test('occupation : libre, presque plein, plein, dépassement', () => {
  assert.equal(occupation(3, null), null);
  assert.equal(occupation(3, 0), null);
  assert.deepEqual(occupation(5, 10), { niveau: 'libre', libres: 5 });
  assert.deepEqual(occupation(8, 10), { niveau: 'libre', libres: 2 }); // 80 % < 85 %
  assert.deepEqual(occupation(9, 10), { niveau: 'presque', libres: 1 });
  assert.deepEqual(occupation(10, 10), { niveau: 'plein', libres: 0 });
  assert.deepEqual(occupation(12, 10), { niveau: 'depassement', libres: -2 });
  assert.equal(occupation(14, 16).niveau, 'presque'); // 87,5 %
});

test('carte : géocodage d\'une adresse', () => {
  const u = new URL(banUrlPoint('12 rue des Lilas', '81370 SAINT-SULPICE-LA-POINTE'));
  assert.equal(u.origin + u.pathname, 'https://data.geopf.fr/geocodage/search/');
  assert.equal(u.searchParams.get('q'), '12 rue des Lilas 81370 SAINT-SULPICE-LA-POINTE');
  assert.equal(u.searchParams.get('limit'), '1');
  assert.equal(new URL(banUrlPoint('  ', null)).searchParams.get('q'), '');

  const rue = parseBanPoint({ features: [{ geometry: { coordinates: [1.69, 43.77] }, properties: { type: 'housenumber' } }] });
  assert.deepEqual(rue, { lon: 1.69, lat: 43.77, precis: true });
  assert.equal(parseBanPoint({ features: [{ geometry: { coordinates: [1.69, 43.77] }, properties: { type: 'municipality' } }] }).precis, false);
  assert.equal(parseBanPoint({ features: [] }), null);
  assert.equal(parseBanPoint({ features: [{ geometry: { coordinates: ['x', 1] } }] }), null);
  assert.equal(parseBanPoint(null), null);

});

test('carte : décimaux, distances et établissements proches', () => {
  assert.equal(parseCoord(43.19), 43.19);
  assert.equal(parseCoord('43,19805'), 43.19805);
  assert.equal(parseCoord(' 0.911 '), 0.911);
  assert.equal(parseCoord(''), null);
  assert.equal(parseCoord('abc'), null);
  assert.equal(parseCoord(null), null);
  assert.equal(parseCoord(NaN), null);

  const paris = { lat: 48.8566, lon: 2.3522 };
  const lyon = { lat: 45.764, lon: 4.8357 };
  assert.ok(Math.abs(distanceKm(paris, lyon) - 392) < 3);
  assert.equal(distanceKm(paris, paris), 0);

  const etabs = [
    { id: 1, label: 'Loin', lat: 45.764, lon: 4.8357 },
    { id: 3, label: 'B proche', lat: 48.86, lon: 2.36 },
    { id: 2, label: 'A tout près', lat: 48.8567, lon: 2.3523 },
  ];
  const proches = etabsProches(paris, etabs, 10);
  assert.deepEqual(proches.map((e) => e.id), [2, 3]);
  assert.ok(proches[0].km < proches[1].km);
  assert.equal(etabsProches(paris, etabs, 1000).length, 3);
});

test('BAN : lieux (adresses et communes) avec coordonnées', () => {
  const json = { features: [
    { properties: { label: '12 Rue Foch 81000 Albi', type: 'housenumber' }, geometry: { coordinates: [2.14, 43.92] } },
    { properties: { label: 'Albi', type: 'municipality' }, geometry: { coordinates: [2.15, 43.93] } },
    { properties: { label: 'Sans coordonnées' }, geometry: {} },
  ] };
  const l = parseBanLieux(json);
  assert.equal(l.length, 2);
  assert.deepEqual(l[0], { label: '12 Rue Foch 81000 Albi', lat: 43.92, lon: 2.14, commune: false });
  assert.equal(l[1].commune, true);
  assert.deepEqual(parseBanLieux(null), []);
});

test('carte : la projection inverse retrouve le point', () => {
  for (const [lon, lat, z] of [[1.69, 43.77, 12], [-61.5, 16.2, 9], [0, 0, 0], [179, -60, 15]]) {
    const p = pixelMonde(lon, lat, z);
    const q = lonLatDepuisPixel(p.x, p.y, z);
    assert.ok(Math.abs(q.lon - lon) < 1e-6 && Math.abs(q.lat - lat) < 1e-6, `${lon},${lat},z${z}`);
  }
});

test('carte : projection, zoom ajusté et URL de tuile', () => {
  const o = pixelMonde(0, 0, 0);
  assert.ok(Math.abs(o.x - 128) < 1e-9 && Math.abs(o.y - 128) < 1e-9);
  assert.ok(Math.abs(pixelMonde(180, 0, 0).x - 256) < 1e-9);
  assert.ok(pixelMonde(0, 60, 3).y < pixelMonde(0, 0, 3).y); // le nord est en haut

  const dom = { lat: 43.77, lon: 1.69 };
  const pres = { lat: 43.775, lon: 1.695 };
  const loin = { lat: 43.6, lon: 1.44 };
  assert.equal(vueSurPoints([], 600, 360), null);
  const seul = vueSurPoints([dom], 600, 360);
  assert.equal(seul.z, 16);
  const proche = vueSurPoints([dom, pres], 600, 360);
  const large = vueSurPoints([dom, loin], 600, 360);
  assert.ok(large.z < proche.z);
  for (const [pts, v] of [[[dom, loin], large], [[dom, pres], proche]]) {
    for (const p of pts) {
      const px = pixelMonde(p.lon, p.lat, v.z);
      assert.ok(Math.abs(px.x - v.cx) <= 300 && Math.abs(px.y - v.cy) <= 180, 'le point tient dans la vue');
    }
  }
  const u = new URL(tuileUrl(12, 2035, 2992));
  assert.equal(u.origin + u.pathname, 'https://data.geopf.fr/wmts');
  assert.equal(u.searchParams.get('TILEMATRIX'), '12');
  assert.equal(u.searchParams.get('TILECOL'), '2035');
  assert.equal(u.searchParams.get('TILEROW'), '2992');
  assert.equal(u.searchParams.get('LAYER'), 'GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2');
});

test('carte : type d\'établissement selon le niveau de l\'élève', () => {
  const parType = { ECO: ['CP', 'CM2'], CLG: ['6G', '3G'], LYC: ['Lycée', '2PRO'] };
  assert.equal(typePourNiveau('CM2', parType), 'ECO');
  assert.equal(typePourNiveau(' 6G ', parType), 'CLG');
  assert.equal(typePourNiveau('2PRO', parType), 'LYC');
  assert.equal(typePourNiveau('?', parType), '');
  assert.equal(typePourNiveau('', parType), '');
  assert.equal(typePourNiveau(null, parType), '');
  assert.equal(typePourNiveau('CP', null), '');
});

test('carte : temps de trajet (API d\'itinéraire)', () => {
  const u = new URL(itineraireUrl({ lon: 1.69, lat: 43.77 }, { lon: 1.44, lat: 43.6 }, 'pedestrian'));
  assert.equal(u.origin + u.pathname, 'https://data.geopf.fr/navigation/itineraire');
  assert.equal(u.searchParams.get('start'), '1.69,43.77');
  assert.equal(u.searchParams.get('end'), '1.44,43.6');
  assert.equal(u.searchParams.get('profile'), 'pedestrian');
  assert.equal(u.searchParams.get('timeUnit'), 'minute');
  assert.equal(u.searchParams.get('distanceUnit'), 'kilometer');
  assert.equal(u.searchParams.get('getSteps'), 'false');
  assert.deepEqual(parseItineraire({ distance: 2.5685, duration: 9.685, geometry: {} }), { km: 2.5685, min: 9.685 });
  assert.equal(parseItineraire({ distance: '2', duration: 9 }), null);
  assert.equal(parseItineraire({ error: 'x' }), null);
  assert.equal(parseItineraire(null), null);
  assert.equal(dureeTexte(9.685), '10 min');
  assert.equal(dureeTexte(0.2), "moins d'1 min");
  assert.equal(dureeTexte(59.4), '59 min');
  assert.equal(dureeTexte(60), '1 h 00');
  assert.equal(dureeTexte(75), '1 h 15');
});

test('toIndividus : coordonnées du responsable, lisibles ou non', () => {
  const base = { id: [1], Nom: ['DUPONT'], Prenom: ['Léa'], Date_de_naissance: [null], Cle: ['k'], Id_app: [''] };
  assert.equal(toIndividus(base)[0].contactLu, false);
  const t = { ...base, Derniere_notification_ULIS_REPRESENTANT_LEGAL1: ['M. DUPONT'], Derniere_notification_ULIS_ADRESSE2: ['1 rue X'], Derniere_notification_ULIS_CP_VILLE: ['31000 TOULOUSE'] };
  const r = toIndividus(t)[0];
  assert.equal(r.contactLu, true);
  assert.equal(r.responsables, 'M. DUPONT');
  assert.equal(r.cpVille, '31000 TOULOUSE');
});

test('fichesSimilaires : doublons probables à la création de fiche', () => {
  const ind = [
    { id: 1, nom: 'MARTIN', prenom: 'Léa', ddn: '2014-05-12' },
    { id: 2, nom: 'DUPONT', prenom: 'Karim', ddn: '2013-01-03' },
    { id: 3, nom: 'LECH HAB', prenom: 'Maria', ddn: '2014-11-13' },
    { id: 4, nom: 'BERNARD', prenom: 'Tom', ddn: '2012-02-02' },
  ];
  assert.equal(distanceTexte('lea', 'lea'), 0);
  assert.equal(distanceTexte('martin', 'martinn'), 1);
  // même date, faute de frappe sur le nom
  assert.deepEqual(fichesSimilaires('Martain', 'Lea', '2014-05-12', ind).map((x) => x.row.id), [1]);
  // nom et prénom inversés, même date
  assert.deepEqual(fichesSimilaires('Karim', 'Dupont', '2013-01-03', ind).map((x) => x.row.id), [2]);
  // nom composé incomplet, même date
  assert.deepEqual(fichesSimilaires('LECH', 'Maria', '2014-11-13', ind).map((x) => x.row.id), [3]);
  // même nom et prénom, date presque identique (jour et mois inversés, un chiffre faux)
  assert.deepEqual(fichesSimilaires('Dupont', 'Karim', '2013-03-01', ind).map((x) => x.row.id), [2]);
  assert.deepEqual(fichesSimilaires('Bernard', 'Tom', '2012-02-03', ind).map((x) => x.row.id), [4]);
  // personne de différent : pas d'alerte
  assert.deepEqual(fichesSimilaires('Durand', 'Paul', '2015-06-06', ind), []);
  // même prénom seul ou même date seule : pas d'alerte
  assert.deepEqual(fichesSimilaires('Petit', 'Léa', '2014-05-12', ind), []);
});

test('datePermutee() : jour et deux derniers chiffres de l\'année échangés', () => {
  assert.equal(datePermutee('2014-12-10'), '2010-12-14');
  assert.equal(datePermutee('2010-12-14'), '2014-12-10');
  assert.equal(datePermutee('2030-06-14'), '2014-06-30'); // date future d'un export mal lu
  assert.equal(datePermutee('2011-11-11'), ''); // identique
  assert.equal(datePermutee('2032-05-10'), ''); // jour 32 impossible
  assert.equal(datePermutee('2030-02-15'), ''); // donnerait le 30 février
  assert.equal(datePermutee('2000-05-10'), ''); // jour 00 impossible
  assert.equal(datePermutee('1999-05-10'), ''); // année hors 20aa
  assert.equal(datePermutee(''), '');
  assert.equal(datePermutee(null), '');
});

test('fichesSimilaires : même nom et même date quel que soit le prénom, date inversée jour/année', () => {
  const ind = [
    { id: 1, nom: 'MARTIN', prenom: 'Marie-Ange', ddn: '2014-12-10' },
    { id: 2, nom: 'MARTIN', prenom: 'Léa', ddn: '2010-12-14' },
    { id: 3, nom: 'MARTIN', prenom: 'Zoé', ddn: '2010-12-14' },
    { id: 4, nom: 'DURAND', prenom: 'Zoé', ddn: '2014-12-10' },
  ];
  // même nom et prénom à la date inversée, puis même nom et même date (prénom différent), puis même nom à la date inversée
  assert.deepEqual(fichesSimilaires('Martin', 'Zoé', '2014-12-10', ind).map((x) => [x.row.id, x.raison]), [
    [3, 'même nom et prénom, date de naissance inversée (jour et année)'],
    [1, 'même nom et même date de naissance, prénom différent'],
    [2, 'même nom, date de naissance inversée (jour et année)'],
  ]);
  // date inversée, prénom différent
  assert.deepEqual(fichesSimilaires('Martin', 'Chloé', '2014-12-10', ind).map((x) => x.row.id), [1, 2, 3]);
  // autre nom, même date : pas signalé par cette règle
  assert.ok(!fichesSimilaires('Martin', 'Chloé', '2014-12-10', ind).some((x) => x.row.id === 4));
});

test('identitesAProposer : écritures connues différentes de la saisie', () => {
  const connues = [
    { nom: 'MARTIN', prenom: 'Marie-Zoé', ddn: '2014-12-10' },
    { nom: 'MARTIN', prenom: 'Marie Zoé', ddn: '2014-12-10' }, // même clé que la précédente : une seule fois
    { nom: 'MARTIN', prenom: 'Zoé', ddn: '2010-12-14' },
    { nom: '', prenom: 'X', ddn: '2014-12-10' }, // mal formée
    { nom: 'MARTIN', prenom: 'Zoé', ddn: '10/12/2014' }, // mal formée
  ];
  assert.deepEqual(identitesAProposer(connues, 'Martin', 'Zoé', '2014-12-10'), [
    { nom: 'MARTIN', prenom: 'Marie-Zoé', ddn: '2014-12-10', dateDifferente: false },
    { nom: 'MARTIN', prenom: 'Zoé', ddn: '2010-12-14', dateDifferente: true },
  ]);
  // la saisie a déjà la bonne écriture : rien à proposer
  assert.deepEqual(identitesAProposer(connues, 'Martin', 'Marie zoe', '2014-12-10'), []);
  // réponse absente ou invalide du service : rien
  assert.deepEqual(identitesAProposer(null, 'Martin', 'Zoé', '2014-12-10'), []);
  assert.deepEqual(identitesAProposer({}, 'Martin', 'Zoé', '2014-12-10'), []);
});

test('dateUnElement : un seul élément de date différent, ou jour et mois inversés', () => {
  assert.equal(dateUnElement('2014-12-10', '2014-12-11'), true); // jour
  assert.equal(dateUnElement('2014-12-10', '2014-11-10'), true); // mois
  assert.equal(dateUnElement('2014-12-10', '2015-12-10'), true); // année
  assert.equal(dateUnElement('2014-12-10', '2014-10-12'), true); // jour et mois inversés
  assert.equal(dateUnElement('2014-12-10', '2015-11-10'), false); // deux éléments
  assert.equal(dateUnElement('2014-12-10', '2014-12-10'), false); // identique
  assert.equal(dateUnElement('2014-12-10', ''), false);
});

test('fichesSimilaires : nom et prénom à 2 lettres près avec une erreur sur le jour, le mois ou l\'année', () => {
  const ind = [
    { id: 1, nom: 'MARTINS', prenom: 'Zoey', ddn: '2015-12-10' }, // année fausse, 1 lettre sur le nom et le prénom
    { id: 2, nom: 'MARTIN', prenom: 'Léonie', ddn: '2014-12-11' }, // jour faux, prénom éloigné : non
    { id: 3, nom: 'MARTIN', prenom: 'Zoé', ddn: '2015-11-10' }, // deux éléments : non (hors même année)
  ];
  assert.deepEqual(fichesSimilaires('Martin', 'Zoé', '2014-12-10', ind).map((x) => x.row.id), [1]);
});

test('fichesSimilaires : fiche existante sans date de naissance', () => {
  const ind = [
    { id: 1, nom: 'MARTIN', prenom: 'Léa', ddn: '' },
    { id: 2, nom: 'MARTINS', prenom: 'Lea', ddn: '' },
    { id: 3, nom: 'MARTIN', prenom: 'Zoé', ddn: '' },
    { id: 4, nom: 'DURAND', prenom: 'Paul', ddn: '' },
  ];
  // même nom et prénom (accent près) : signalée en premier ; une lettre de plus sur le nom : signalée ensuite
  const r = fichesSimilaires('Martin', 'Lea', '2014-05-12', ind);
  assert.deepEqual(r.map((x) => x.row.id), [1, 2]);
  assert.match(r[0].raison, /sans date de naissance/);
  // saisie sans date : la règle s'applique aussi
  assert.deepEqual(fichesSimilaires('Martin', 'Léa', '', ind).map((x) => x.row.id), [1, 2]);
  // prénom différent ou autre personne : pas d'alerte
  assert.deepEqual(fichesSimilaires('Durand', 'Léa', '2014-05-12', ind), []);
});

test('reperesSecteur : scolarité et collège distincts, confondus, ou position inconnue', () => {
  const s = { label: 'Collège A', lat: 43.6, lon: 1.44 };
  const c = { label: 'Collège B', lat: 43.7, lon: 1.5 };
  assert.deepEqual(reperesSecteur(s, c).map((r) => [r.id, r.rang]), [['scolarite', 'S'], ['college', 'C']]);
  const un = reperesSecteur(s, { ...s, label: 'Collège A' });
  assert.equal(un.length, 1);
  assert.deepEqual([un[0].id, un[0].rang], ['les-deux', 'S+C']);
  assert.deepEqual(reperesSecteur(null, c).map((r) => r.id), ['college']);
  assert.deepEqual(reperesSecteur(s, { label: 'X', lat: null, lon: null }).map((r) => r.id), ['scolarite']);
  assert.deepEqual(reperesSecteur(null, null), []);
});
