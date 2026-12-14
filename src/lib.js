// Fonctions pures du widget : aucune dépendance à Grist ni au DOM, donc testables sous Node.

/**
 * Reproduit la normalisation de la formule `Cle` d'Individus :
 *   unicodedata.normalize("NFKD", s).encode("ascii", "ignore") puis minuscules,
 *   puis suppression de tout ce qui n'est pas a-z.
 */
export function norm(s) {
  return String(s ?? '')
    .normalize('NFKD')
    .replace(/[^\x00-\x7F]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
}

/** Normalisation de recherche : comme norm() mais en conservant les chiffres (UAI, numéros). */
export function normSearch(s) {
  return String(s ?? '')
    .normalize('NFKD')
    .replace(/[^\x00-\x7F]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Filtre pour les listes de choix : chaque mot saisi doit se retrouver dans le libellé
 * (sans accents, casse, ponctuation ; ordre indifférent). Renvoie { total, rows }.
 */
export function filterOptions(options, query, limit = 50) {
  const tokens = String(query ?? '').split(/\s+/).map(normSearch).filter(Boolean);
  const rows = tokens.length
    ? options.filter((o) => {
        const k = normSearch(o.label);
        return tokens.every((t) => k.includes(t));
      })
    : options;
  return { total: rows.length, rows: rows.slice(0, limit) };
}

/** Clé nom|prénom|AAAA-MM-JJ, identique à la colonne formule `Cle` d'Individus. */
export function cle(nom, prenom, iso) {
  return `${norm(nom)}|${norm(prenom)}|${iso || ''}`;
}

/** Distance d'édition (Levenshtein) entre deux chaînes déjà normalisées. */
export function distanceTexte(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prec = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prec[j] + 1, cur[j - 1] + 1, prec[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prec = cur;
  }
  return prec[b.length];
}

/**
 * Date permutée d'une date AAAA-MM-JJ : jour et deux derniers chiffres de l'année échangés (« 2014-12-10 » donne
 * « 2010-12-14 »), défaut fréquent des exports lus en aa/mm/jj au lieu de jj/mm/aa. '' si l'année n'est pas 20aa,
 * si la date permutée est identique ou si elle n'existe pas dans le calendrier (année 2000 ou 2032 : jour 00 ou 32).
 */
export function datePermutee(iso) {
  const m = /^20(\d{2})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return '';
  const [, aa, mm, jj] = m;
  const autre = `20${jj}-${mm}-${aa}`;
  if (autre === iso) return '';
  const d = new Date(`${autre}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === autre ? autre : '';
}

/**
 * Identités connues à proposer à la création d'une fiche : celles renvoyées par le service de vérification (nom, prénom,
 * date AAAA-MM-JJ) dont l'écriture diffère de la saisie. Si l'une est identique à la saisie (même clé), rien n'est proposé :
 * la fiche aura déjà la bonne écriture. Les entrées mal formées sont ignorées. Au plus `limite` identités.
 */
export function identitesAProposer(liste, nom, prenom, iso, limite = 5) {
  const valides = (Array.isArray(liste) ? liste : []).filter((x) => x && norm(x.nom) && norm(x.prenom) && /^\d{4}-\d{2}-\d{2}$/.test(String(x.ddn || '')));
  const saisie = cle(nom, prenom, iso);
  if (valides.some((x) => cle(x.nom, x.prenom, x.ddn) === saisie)) return [];
  const vues = new Set();
  const out = [];
  for (const x of valides) {
    const k = cle(x.nom, x.prenom, x.ddn);
    if (vues.has(k)) continue;
    vues.add(k);
    out.push({ nom: String(x.nom).trim(), prenom: String(x.prenom).trim(), ddn: x.ddn, dateDifferente: x.ddn !== iso });
  }
  return out.slice(0, limite);
}

/** Deux dates AAAA-MM-JJ « presque » égales : un seul caractère de différence, ou jour et mois inversés. */
function dateProche(a, b) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a || '') || !/^\d{4}-\d{2}-\d{2}$/.test(b || '')) return false;
  let diff = 0;
  for (let i = 0; i < 10; i++) if (a[i] !== b[i]) diff += 1;
  if (diff <= 1) return true;
  return a.slice(0, 4) === b.slice(0, 4) && a.slice(5, 7) === b.slice(8, 10) && a.slice(8, 10) === b.slice(5, 7);
}

/** Deux dates AAAA-MM-JJ qui ne diffèrent que par un seul élément (jour, mois ou année), ou par le jour et le mois inversés. */
export function dateUnElement(a, b) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a || '') || !/^\d{4}-\d{2}-\d{2}$/.test(b || '') || a === b) return false;
  const [a1, m1, j1] = a.split('-');
  const [a2, m2, j2] = b.split('-');
  return [a1 !== a2, m1 !== m2, j1 !== j2].filter(Boolean).length === 1 || (a1 === a2 && m1 === j2 && j1 === m2);
}

/**
 * Fiches d'Individus identiques ou très proches de (nom, prénom, date de naissance) saisis, pour éviter un doublon.
 * Deux cas : même date de naissance avec nom et prénom proches (fautes de frappe, accents, nom et prénom inversés, nom composé
 * incomplet) ; ou même nom et prénom avec une date de naissance proche (un chiffre faux, jour et mois inversés). Aussi : même
 * nom et même date quel que soit le prénom (souvent écrit autrement), et même nom avec la date inversée jour/année
 * (`datePermutee`, défaut d'export aa/mm/jj), et nom et prénom à 2 lettres près avec un seul élément de date différent
 * (`dateUnElement` : jour, mois ou année). Une fiche existante sans date de naissance est signalée si son nom et son prénom
 * sont identiques ou à une lettre près chacun. Renvoie `[{ row, raison, score }]`, du plus proche au moins proche, limité à `limite` fiches.
 */
export function fichesSimilaires(nom, prenom, iso, individus, limite = 5) {
  const n = norm(nom);
  const p = norm(prenom);
  if (!n || !p) return [];
  const perm = datePermutee(iso);
  const inclus = (x, y) => x.length >= 3 && y.length >= 3 && (x.includes(y) || y.includes(x));
  const out = [];
  for (const r of individus) {
    const rn = norm(r.nom);
    const rp = norm(r.prenom);
    if (!rn || !rp) continue;
    const dN = distanceTexte(n, rn);
    const dP = distanceTexte(p, rp);
    const dInv = distanceTexte(n, rp) + distanceTexte(p, rn);
    const proche = Math.min(dN + dP, dInv);
    const memeDdn = Boolean(iso) && r.ddn === iso;
    if (!r.ddn) {
      // Fiche existante sans date de naissance (souvent venue de l'app) : aucune règle de date ne peut la reconnaître
      if (proche === 0) out.push({ row: r, score: 5, raison: 'même nom et prénom, fiche existante sans date de naissance' });
      else if (dN <= 1 && dP <= 1) out.push({ row: r, score: 9, raison: 'nom et prénom très proches, fiche existante sans date de naissance' });
      continue;
    }
    if (memeDdn) {
      if (proche === 0) out.push({ row: r, score: 0, raison: n === rn && p === rp ? 'même nom, prénom et date de naissance' : 'nom et prénom inversés, même date de naissance' });
      else if (proche <= 3 || (inclus(n, rn) && dP <= 2) || (inclus(p, rp) && dN <= 2)) out.push({ row: r, score: 1 + proche, raison: 'même date de naissance, nom ou prénom très proche' });
      else if (dN === 0) out.push({ row: r, score: 6, raison: 'même nom et même date de naissance, prénom différent' });
    } else if (perm && dN === 0 && r.ddn === perm) {
      out.push({ row: r, score: dP === 0 ? 2 : 7, raison: dP === 0 ? 'même nom et prénom, date de naissance inversée (jour et année)' : 'même nom, date de naissance inversée (jour et année)' });
    } else if (iso && proche === 0 && (dateProche(iso, r.ddn) || (r.ddn && r.ddn.slice(0, 4) === iso.slice(0, 4)))) {
      out.push({ row: r, score: 10, raison: 'même nom et prénom, date de naissance proche' });
    } else if (iso && proche <= 1 && dateProche(iso, r.ddn)) {
      out.push({ row: r, score: 11, raison: 'nom ou prénom proche, date de naissance proche' });
    } else if (iso && dN <= 2 && dP <= 2 && dateUnElement(iso, r.ddn)) {
      out.push({ row: r, score: 12, raison: 'nom et prénom proches, un élément de la date de naissance différent' });
    }
  }
  return out.sort((x, y) => x.score - y.score).slice(0, limite);
}

/**
 * Une cellule Grist en erreur ou invalide arrive sous forme de tableau, par exemple
 * ['E', 'InvalidTypedValue', 'Ref', 'Sortie du département'] : texte saisi dans une colonne
 * Référence sans correspondance. On le reconnaît pour ne jamais l'afficher tel quel.
 */
export function isInvalidCell(v) {
  return Array.isArray(v) && v[0] === 'E';
}

/** Cellule dont la formule Grist a échoué (AttributeError, etc.) ; une valeur invalide saisie (`InvalidTypedValue`) n'en est pas une. */
export function isFormulaError(v) {
  return Array.isArray(v) && v[0] === 'E' && v[1] !== 'InvalidTypedValue';
}

/** Texte lisible d'une cellule : texte brut d'une valeur invalide, éléments d'une liste, '' si vide. */
export function cellText(v) {
  if (v == null) return '';
  if (Array.isArray(v)) {
    if (v[0] === 'E') return v[1] === 'InvalidTypedValue' ? String(v[3] ?? '') : `erreur ${v[1] ?? ''}`.trim();
    return v.slice(v[0] === 'L' ? 1 : 0).map(cellText).join(', ');
  }
  return String(v);
}

/** Date Grist (secondes depuis l'epoch, UTC) -> 'AAAA-MM-JJ' ; '' si ce n'est pas une date. */
export function secToIso(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '';
  return new Date(v * 1000).toISOString().slice(0, 10);
}

/** 'AAAA-MM-JJ' -> secondes UTC (valeur attendue par Grist pour une colonne Date) ; null si invalide. */
export function isoToSec(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!m) return null;
  const sec = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 1000;
  // Date.UTC « déborde » (30 février -> 2 mars) : on refuse les dates qui ne font pas l'aller-retour.
  return Number.isNaN(sec) || secToIso(sec) !== iso ? null : sec;
}

/** 'AAAA-MM-JJ' -> 'JJ/MM/AAAA' ; '' si vide. */
export function formatDateFr(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

/** Format colonnes de docApi.fetchTable ({id:[..], Col:[..]}) -> tableau de lignes. */
export function tableToRows(t, cols) {
  return t.id.map((id, i) => {
    const row = { id };
    for (const c of cols) row[c] = t[c] ? t[c][i] : undefined;
    return row;
  });
}

/** Lignes brutes de la table Individus -> lignes prêtes pour la recherche. */
export function toIndividus(t) {
  // Coordonnées du responsable : colonnes facultatives (lecture selon les règles d'accès) ; `contactLu` dit si elles sont lisibles
  const contactLu = Boolean(t.Derniere_notification_ULIS_ADRESSE2 && t.Derniere_notification_ULIS_CP_VILLE && t.Derniere_notification_ULIS_REPRESENTANT_LEGAL1);
  return tableToRows(t, ['Nom', 'Prenom', 'Date_de_naissance', 'Cle', 'Id_app', 'Representant_legal_manuel', 'Adresse_manuelle', 'CP_manuel', 'Commune_manuelle', 'Derniere_notification_ULIS_REPRESENTANT_LEGAL1', 'Derniere_notification_ULIS_ADRESSE2', 'Derniere_notification_ULIS_CP_VILLE']).map((r) => ({
    id: r.id,
    nom: cellText(r.Nom),
    prenom: cellText(r.Prenom),
    ddn: secToIso(r.Date_de_naissance),
    cle: cellText(r.Cle),
    idApp: r.Id_app,
    contactLu,
    responsables: cellText(r.Derniere_notification_ULIS_REPRESENTANT_LEGAL1).trim(),
    adresse: cellText(r.Derniere_notification_ULIS_ADRESSE2).trim(),
    cpVille: cellText(r.Derniere_notification_ULIS_CP_VILLE).trim(),
    repManuel: cellText(r.Representant_legal_manuel).trim(),
    adrManuelle: cellText(r.Adresse_manuelle).trim(),
    cpManuel: cellText(r.CP_manuel).trim(),
    communeManuelle: cellText(r.Commune_manuelle).trim(),
  }));
}

/**
 * Recherche tolérante (sans accents, casse, espaces ni tirets) :
 * `nom` et `prenom` sont cherchés comme sous-chaînes, `iso` doit être égale si renseignée.
 */
export function searchIndividus(rows, { nom = '', prenom = '', iso = '' }, limit = 50) {
  const n = norm(nom);
  const p = norm(prenom);
  const out = rows.filter(
    (r) => (!n || norm(r.nom).includes(n)) && (!p || norm(r.prenom).includes(p)) && (!iso || r.ddn === iso),
  );
  out.sort((a, b) => a.nom.localeCompare(b.nom, 'fr') || a.prenom.localeCompare(b.prenom, 'fr'));
  return { total: out.length, rows: out.slice(0, limit) };
}

/** 1er septembre de l'année scolaire qui contient `todayIso` (comme la formule `Actuellement_en_ULIS` de Scolarite). */
export function debutAnneeScolaire(todayIso) {
  const annee = Number(todayIso.slice(0, 4));
  return `${Number(todayIso.slice(5, 7)) >= 9 ? annee : annee - 1}-09-01`;
}

/** Ligne « en cours » : la plus récente dont Date_effet <= aujourd'hui (à date égale, la plus grande id). */
export function ligneEnCours(lignes, todayIso) {
  let best = null;
  for (const l of lignes) {
    if (!l.date || l.date > todayIso) continue;
    if (!best || l.date > best.date || (l.date === best.date && l.id > best.id)) best = l;
  }
  return best;
}

/**
 * Ligne « en cours » à afficher dans le dossier et les suggestions. Si les lignes portent `actuel` (colonne
 * `Actuellement_en_ULIS` de Grist, la même que celle de `Effectif`), c'est elle qui décide : la ligne la plus récente
 * marquée actuelle, ou aucune (une scolarité de 2023 échue n'est plus « en cours »). Sans cette colonne : `ligneEnCours`.
 */
export function ligneActuelle(lignes, todayIso) {
  if (!lignes.some((l) => l.actuel !== undefined)) {
    // Repli sans la colonne : même règle que la formule Grist (dernière ligne, de l'année scolaire en cours, « En ULIS » ou vide)
    const l = ligneEnCours(lignes, todayIso);
    return l && l.date >= debutAnneeScolaire(todayIso) && (!l.situation || l.situation === 'En ULIS') ? l : null;
  }
  let best = null;
  for (const l of lignes) {
    if (l.actuel !== true) continue;
    if (!best || (l.date || '') > (best.date || '') || ((l.date || '') === (best.date || '') && l.id > best.id)) best = l;
  }
  return best;
}

/**
 * Noms de famille déjà présents dans Individus dont le début correspond à la saisie (sans accents,
 * ni espaces, ni tirets). Un même nom n'apparaît qu'une fois, avec sa graphie la plus fréquente ;
 * les plus nombreux d'abord. Renvoie `[{ value, label }]`.
 */
export function suggestNoms(rows, query, limit = 8) {
  const q = norm(query);
  if (q.length < 2) return [];
  const groupes = new Map(); // nom normalisé -> Map(graphie -> effectif)
  for (const r of rows) {
    const k = norm(r.nom);
    if (!k.startsWith(q)) continue;
    const graphies = groupes.get(k) ?? new Map();
    graphies.set(r.nom, (graphies.get(r.nom) ?? 0) + 1);
    groupes.set(k, graphies);
  }
  return [...groupes.values()]
    .map((graphies) => {
      const triees = [...graphies].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'fr'));
      const total = triees.reduce((s, [, n]) => s + n, 0);
      return { value: triees[0][0], n: total };
    })
    .sort((a, b) => b.n - a.n || a.value.localeCompare(b.value, 'fr'))
    .slice(0, limit)
    .map(({ value, n }) => ({ value, label: `${value} (${n} fiche${n > 1 ? 's' : ''})` }));
}

/** Service de géocodage de la Géoplateforme (IGN) : successeur de api-adresse.data.gouv.fr (Base Adresse Nationale). */
export const BAN_URL = 'https://data.geopf.fr/geocodage/search/';

/** URL de recherche d'adresse avec autocomplétion. */
export function banUrl(query, limit = 6) {
  const q = String(query ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  return `${BAN_URL}?${new URLSearchParams({ q, limit: String(limit), autocomplete: '1' })}`;
}

/** Réponse GeoJSON de la BAN -> `[{ label, adresse, cp, commune }]` (numéro et voie séparés du code postal et de la commune). */
export function parseBan(json) {
  const features = Array.isArray(json?.features) ? json.features : [];
  return features
    .map((f) => f?.properties ?? {})
    .filter((p) => p.name && p.postcode && p.city && p.type !== 'municipality') // une commune seule n'est pas une adresse
    .map((p) => ({ label: p.label || `${p.name} ${p.postcode} ${p.city}`, adresse: p.name, cp: String(p.postcode), commune: p.city }));
}

/** Réponse GeoJSON de la BAN -> `[{ label, lat, lon, commune }]` : adresses et communes (un lieu où centrer une carte, pas une adresse à enregistrer). */
export function parseBanLieux(json) {
  const features = Array.isArray(json?.features) ? json.features : [];
  return features
    .map((f) => ({ p: f?.properties ?? {}, c: f?.geometry?.coordinates }))
    .filter(({ p, c }) => p.label && Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]))
    .map(({ p, c }) => ({ label: String(p.label), lat: c[1], lon: c[0], commune: p.type === 'municipality' }));
}

/** URL de géocodage d'une adresse complète, un seul résultat (bouton « voir sur la carte » du dossier). */
export function banUrlPoint(adresse, cpVille) {
  const q = [adresse, cpVille].map((x) => String(x ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean).join(' ').slice(0, 200);
  return `${BAN_URL}?${new URLSearchParams({ q, limit: '1' })}`;
}

/** Réponse GeoJSON de la BAN -> `{ lon, lat, precis }` (precis : numéro ou rue trouvés, pas seulement la commune), ou null. */
export function parseBanPoint(json) {
  const f = Array.isArray(json?.features) ? json.features[0] : null;
  const c = f?.geometry?.coordinates;
  if (!Array.isArray(c) || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) return null;
  return { lon: c[0], lat: c[1], precis: f.properties?.type !== 'municipality' };
}

/** Type d'établissement (ECO / CLG / LYC) qui accueille un niveau, d'après `parType` (type -> liste de niveaux) ; '' si inconnu. */
export function typePourNiveau(niveau, parType) {
  const n = String(niveau ?? '').trim();
  if (!n) return '';
  for (const [type, liste] of Object.entries(parType || {})) if (Array.isArray(liste) && liste.includes(n)) return type;
  return '';
}

// ---- Carte : calculs de position (sans dépendance, testés dans test/lib.test.js) ----

/** Nombre décimal (nombre, ou texte avec virgule ou point) -> nombre, ou null. */
export function parseCoord(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string' || !v.trim()) return null;
  const n = Number(v.trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** Distance à vol d'oiseau en km (formule de haversine) entre deux points `{ lat, lon }`. */
export function distanceKm(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Établissements `{ lat, lon, ... }` situés à `rayonKm` au plus du `centre`, du plus proche au plus lointain, avec `km`. */
export function etabsProches(centre, etabs, rayonKm) {
  return etabs
    .map((e) => ({ ...e, km: distanceKm(centre, e) }))
    .filter((e) => e.km <= rayonKm)
    .sort((a, b) => a.km - b.km || String(a.label).localeCompare(String(b.label), 'fr'));
}

/**
 * Repères de la carte « domicile, scolarité en cours, collège de secteur » (le domicile est posé à part par la carte).
 * `scolarite` et `college` : `{ label, lat, lon }` ou null (position inconnue : pas de repère). Même position (même établissement) :
 * un seul repère « S+C ». Identifiants : 'scolarite', 'college', 'les-deux'.
 */
export function reperesSecteur(scolarite, college) {
  const ok = (e) => e && Number.isFinite(e.lat) && Number.isFinite(e.lon);
  const s = ok(scolarite) ? scolarite : null;
  const c = ok(college) ? college : null;
  if (s && c && Math.abs(s.lat - c.lat) < 1e-6 && Math.abs(s.lon - c.lon) < 1e-6) {
    return [{ id: 'les-deux', label: c.label, lat: c.lat, lon: c.lon, rang: 'S+C', classe: 'carte-repere--college', titre: `Scolarité en cours et collège de secteur : ${c.label}` }];
  }
  const res = [];
  if (s) res.push({ id: 'scolarite', label: s.label, lat: s.lat, lon: s.lon, rang: 'S', classe: '', titre: `Scolarité en cours : ${s.label}` });
  if (c) res.push({ id: 'college', label: c.label, lat: c.lat, lon: c.lon, rang: 'C', classe: 'carte-repere--college', titre: `Collège de secteur : ${c.label}` });
  return res;
}

/** Itinéraire de la Géoplateforme (OSRM sur la BD TOPO) : distance en km et durée en minutes. `profile` : 'car' ou 'pedestrian'. */
export function itineraireUrl(depart, arrivee, profile = 'car') {
  const q = new URLSearchParams({ resource: 'bdtopo-osrm', start: `${depart.lon},${depart.lat}`, end: `${arrivee.lon},${arrivee.lat}`, profile, optimization: 'fastest', getSteps: 'false', distanceUnit: 'kilometer', timeUnit: 'minute', geometryFormat: 'geojson' });
  return `https://data.geopf.fr/navigation/itineraire?${q}`;
}

/** Réponse de l'API d'itinéraire -> `{ km, min }`, ou null si la réponse n'a pas de distance et de durée numériques. */
export function parseItineraire(json) {
  const km = json?.distance;
  const min = json?.duration;
  return Number.isFinite(km) && Number.isFinite(min) && km >= 0 && min >= 0 ? { km, min } : null;
}

/** Durée en minutes -> « 10 min », « 1 h 05 », « moins d'1 min ». */
export function dureeTexte(min) {
  const m = Math.round(min);
  if (m < 1) return "moins d'1 min";
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

export const TUILE = 256;

/** Position en pixels du point dans le monde entier au zoom `z` (Web Mercator, tuiles de 256 px, origine en haut à gauche). */
export function pixelMonde(lon, lat, z) {
  const taille = TUILE * 2 ** z;
  const s = Math.min(Math.max(Math.sin((lat * Math.PI) / 180), -0.9999), 0.9999);
  return { x: ((lon + 180) / 360) * taille, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * taille };
}

/** Inverse de `pixelMonde` : longitude et latitude du point situé à (x, y) pixels dans le monde entier au zoom `z`. */
export function lonLatDepuisPixel(x, y, z) {
  const taille = TUILE * 2 ** z;
  const n = Math.PI - (2 * Math.PI * y) / taille;
  return { lon: (x / taille) * 360 - 180, lat: (Math.atan(Math.sinh(n)) * 180) / Math.PI };
}

/** Plus fort zoom où tous les points tiennent dans `largeur` x `hauteur` (marge en pixels), avec le centre de la vue en pixels monde. */
export function vueSurPoints(points, largeur, hauteur, marge = 36, zMin = 5, zMax = 16) {
  if (!points.length) return null;
  for (let z = zMax; z >= zMin; z--) {
    const px = points.map((p) => pixelMonde(p.lon, p.lat, z));
    const xs = px.map((p) => p.x);
    const ys = px.map((p) => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    if (z === zMin || (x1 - x0 <= largeur - 2 * marge && y1 - y0 <= hauteur - 2 * marge)) return { z, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  }
}

/** Tuile du fond de carte « Plan IGN » de la Géoplateforme (WMTS public, projection Web Mercator). */
export function tuileUrl(z, x, y) {
  const q = new URLSearchParams({ SERVICE: 'WMTS', REQUEST: 'GetTile', VERSION: '1.0.0', LAYER: 'GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', STYLE: 'normal', TILEMATRIXSET: 'PM', TILEMATRIX: String(z), TILEROW: String(y), TILECOL: String(x), FORMAT: 'image/png' });
  return `https://data.geopf.fr/wmts?${q}`;
}

/**
 * Niveaux proposés pour un type d'établissement. `parType` associe un type (ex. « CLG ») à la liste de
 * ses niveaux ; l'ordre de `tous` (celui des choix de la colonne Grist) est conservé. Un type absent de
 * `parType` (« Autre », vide, inconnu) ne restreint rien, et une liste qui n'aurait aucun niveau en
 * commun avec `tous` est ignorée : on ne propose jamais une liste vide.
 */
export function niveauxPour(type, tous, parType) {
  const liste = parType?.[type];
  if (!Array.isArray(liste)) return tous;
  const autorises = new Set(liste);
  const restreints = tous.filter((n) => autorises.has(n));
  return restreints.length > 0 ? restreints : tous;
}

/**
 * Type d'établissement (ECO / CLG / LYC) : la colonne `Type` si elle est reconnue, sinon déduit du libellé
 * (« E.E.PU … », « COLLEGE … », « LYCEE … »). '' si rien ne permet de conclure.
 */
export function typeEtab(brut, libelle = '') {
  const t = norm(brut || '');
  if (['eco', 'ecole', 'ee', 'ecoleelementaire'].includes(t)) return 'ECO';
  if (['clg', 'college'].includes(t)) return 'CLG';
  if (['lyc', 'lycee', 'lpo', 'lp'].includes(t)) return 'LYC';
  // minuscules sans accents, ponctuation conservée (normSearch l'efface, ce qui ruine les limites de mots)
  const l = String(libelle || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/\b(college|clg)\b/.test(l)) return 'CLG';
  if (/\b(lycee|lyc|lpo)\b/.test(l)) return 'LYC';
  if (/\becole\b/.test(l) || /^e\.?\s?[ep]\.?\s?(pu|pr)?\b/.test(l)) return 'ECO';
  return '';
}

/** Libellé d'établissement : n'ajoute la commune que si le libellé ne contient ni elle, ni déjà une parenthèse. */
export function libelleEtab(base, commune) {
  let b = String(base || '').replace(/\(\s*\)/g, '').replace(/\s+/g, ' ').trim();
  // Code UAI en tête (« 0310001A - Collège X ») : il gêne la lecture et le tri, on ne garde que le nom
  b = b.replace(/^\d{7}[A-Za-z]\s*[-–:·]?\s*/, '') || b;
  // « NOM (TOULOUSE) (Toulouse) » : la dernière parenthèse répète la précédente -> une seule
  const dbl = /\(([^()]*)\)\s*\(([^()]*)\)$/.exec(b);
  if (dbl && normSearch(dbl[1]) === normSearch(dbl[2])) b = b.slice(0, dbl.index + dbl[1].length + 2);
  const c = String(commune || '').trim();
  if (!c || b.includes('(') || normSearch(b).includes(normSearch(c))) return b;
  return `${b} (${c})`;
}

/**
 * Recherche libre : chaque mot saisi doit se retrouver dans le nom, le prénom ou la date de naissance
 * (jj/mm/aaaa, aaaa-mm-jj ou fragments : « 2015 », « 03/2015 »), dans n'importe quel ordre.
 * Un mot qui ne contient que des chiffres et des séparateurs est traité comme un fragment de date.
 */
export function rechercheLibre(rows, query, limit = 50) {
  const mots = String(query || '').trim().split(/\s+/).filter(Boolean);
  const criteres = mots.map((m) => (/^[\d/.\-]+$/.test(m) ? { date: m.replace(/[.\-]/g, '/') } : { texte: norm(m) }));
  if (criteres.length === 0 || criteres.every((c) => (c.texte ?? '').length < 2 && !c.date)) return { total: 0, rows: [] };
  const out = rows.filter((r) => {
    const fr = formatDateFr(r.ddn);
    const nomNorm = norm(r.nom);
    const prenomNorm = norm(r.prenom);
    return criteres.every((c) =>
      c.date !== undefined ? c.date.length >= 2 && (fr.includes(c.date) || (r.ddn || '').includes(c.date.replace(/\//g, '-'))) : c.texte.length >= 1 && (nomNorm.includes(c.texte) || prenomNorm.includes(c.texte)),
    );
  });
  out.sort((a, b) => a.nom.localeCompare(b.nom, 'fr') || a.prenom.localeCompare(b.prenom, 'fr') || (a.ddn || '').localeCompare(b.ddn || ''));
  return { total: out.length, rows: out.slice(0, limit) };
}

/** Libellé d'une suggestion : « DUPONT Léa, né(e) le 12/03/2015 ». */
export function libelleEleve(r) {
  const d = formatDateFr(r.ddn);
  return `${r.nom} ${r.prenom}, ${d ? `né(e) le ${d}` : 'date de naissance non renseignée'}`.replace(/\s+,/, ',');
}

/**
 * Statut de chaque élève : `[{ eleve, ligne, statut }]`, `statut` = 'present' | 'attente' | 'autre'.
 * Si les lignes portent `actuel` (colonne `Actuellement_en_ULIS` de Grist, la même que celle de la colonne `Effectif`),
 * c'est elle qui décide : la ligne la plus récente marquée « actuellement en ULIS » donne l'établissement, « attente »
 * si `Liste_d_attente`, sinon « présent ». Sans cette colonne, on retombe sur la ligne « en cours » (la plus récente
 * dont la date est passée) : présent si la situation est `situationPresent` et hors liste d'attente.
 */
export function statutsEleves(lignes, todayIso, situationPresent = 'En ULIS') {
  const parEleve = new Map();
  for (const l of lignes) {
    if (!parEleve.has(l.eleve)) parEleve.set(l.eleve, []);
    parEleve.get(l.eleve).push(l);
  }
  const grist = lignes.some((l) => l.actuel !== undefined);
  const debut = debutAnneeScolaire(todayIso); // une ligne d'une année scolaire passée n'est plus « en cours »
  const plusRecente = (ls) => ls.reduce((b, l) => (!b || (l.date || '') > (b.date || '') || ((l.date || '') === (b.date || '') && l.id > b.id) ? l : b), null);
  const out = [];
  for (const [eleve, ls] of parEleve) {
    if (grist) {
      const actuelles = ls.filter((l) => l.actuel === true && l.affectation);
      if (actuelles.length) {
        const l = plusRecente(actuelles);
        out.push({ eleve, ligne: l, statut: l.attente ? 'attente' : 'present' });
        continue;
      }
      const l = ligneEnCours(ls, todayIso);
      if (l && l.affectation && l.date >= debut) out.push({ eleve, ligne: l, statut: l.attente ? 'attente' : 'autre' });
      continue;
    }
    const l = ligneEnCours(ls, todayIso);
    if (!l || !l.affectation || l.date < debut) continue;
    out.push({ eleve, ligne: l, statut: l.attente ? 'attente' : !l.situation || l.situation === situationPresent ? 'present' : 'autre' });
  }
  return out;
}

/**
 * Élèves d'un dispositif. Par défaut, seuls les « présents » sont renvoyés ; `inclureAttente` ajoute la liste d'attente,
 * `inclureAutres` les autres situations (sortie, exclusion…) dont l'affectation en cours est cet établissement ;
 * `inclure: true` ajoute les deux. Renvoie `{ rows: [{ eleve, ligne, statut }], presents, attente, autres }` :
 * les trois compteurs portent sur tout l'établissement, affichés ou non.
 */
export function elevesDuDispositif(lignes, etabId, todayIso, { inclure = false, inclureAttente = inclure, inclureAutres = inclure, situationPresent = 'En ULIS' } = {}) {
  const rows = [];
  const n = { present: 0, attente: 0, autre: 0 };
  for (const x of statutsEleves(lignes, todayIso, situationPresent)) {
    if (x.ligne.affectation !== etabId) continue;
    n[x.statut] += 1;
    if (x.statut === 'present' || (x.statut === 'attente' && inclureAttente) || (x.statut === 'autre' && inclureAutres)) rows.push(x);
  }
  return { rows, presents: n.present, attente: n.attente, autres: n.autre };
}

/**
 * Élèves exclus : ceux dont la dernière ligne de scolarité (date passée) a la situation « Exclusion », quelle que soit
 * l'année scolaire : une exclusion dure jusqu'à une nouvelle affectation, y compris après la rentrée. Un élève qui a ensuite
 * une ligne plus récente (retour, nouvelle affectation) n'en fait plus partie. Renvoie `[{ eleve, ligne }]`, l'exclusion la
 * plus récente d'abord. `derniere` : dernière ligne portant un établissement (ou `null`).
 */
export function elevesExclus(lignes, todayIso) {
  const parEleve = new Map();
  for (const l of lignes) {
    if (!parEleve.has(l.eleve)) parEleve.set(l.eleve, []);
    parEleve.get(l.eleve).push(l);
  }
  const out = [];
  for (const [eleve, ls] of parEleve) {
    const l = ligneEnCours(ls, todayIso);
    if (!l || !/^exclu/i.test((l.situation || '').trim())) continue;
    // La ligne d'exclusion n'a souvent pas d'établissement : on retient la dernière affectation connue (la plus récente
    // ligne datée, jusqu'à aujourd'hui, qui en porte une), et sa classe si l'exclusion n'en a pas.
    const avecEtab = ls
      .filter((x) => x.affectation > 0 && x.date && x.date <= todayIso)
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)[0];
    out.push({ eleve, ligne: l, derniere: avecEtab || null });
  }
  return out.sort((a, b) => b.ligne.date.localeCompare(a.ligne.date) || a.eleve - b.eleve);
}

/**
 * Tri d'une liste d'élèves du dispositif. `cle` : nom | classe | premiere | fin ; `dir` : 1 ou -1.
 * La classe suit l'ordre des choix de `niveaux` (inconnus à la fin) ; une date absente passe toujours après les autres.
 * `rows` : [{ nom, prenom, niveau, premiere, fin }].
 */
export function trierEleves(rows, cle, dir = 1, niveaux = []) {
  const parNom = (a, b) => a.nom.localeCompare(b.nom, 'fr') || a.prenom.localeCompare(b.prenom, 'fr');
  const rang = (n) => {
    const i = niveaux.indexOf(n);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  const date = (k) => (a, b) => {
    if (!a[k] && !b[k]) return 0;
    if (!a[k]) return 1; // sans date : toujours en dernier
    if (!b[k]) return -1;
    return dir * a[k].localeCompare(b[k]);
  };
  const cmp = {
    nom: (a, b) => dir * parNom(a, b),
    classe: (a, b) => dir * (rang(a.niveau) - rang(b.niveau) || (a.niveau || '').localeCompare(b.niveau || '', 'fr')),
    premiere: date('premiere'),
    fin: date('fin'),
  }[cle] || ((a, b) => parNom(a, b));
  return [...rows].sort((a, b) => cmp(a, b) || parNom(a, b));
}

/**
 * Effectifs de tous les établissements en une passe : pour chaque élève, sa ligne en cours ; Map(id d'établissement ->
 * { presents, attente, ids }), `ids` = élèves présents. « Présent » = situation `situationPresent` hors liste d'attente (même règle que `elevesDuDispositif`).
 */
export function effectifsParEtab(lignes, todayIso, situationPresent = 'En ULIS') {
  const out = new Map();
  for (const x of statutsEleves(lignes, todayIso, situationPresent)) {
    const etab = x.ligne.affectation;
    if (!out.has(etab)) out.set(etab, { presents: 0, attente: 0, ids: [] });
    const e = out.get(etab);
    if (x.statut === 'attente') e.attente += 1;
    else if (x.statut === 'present') {
      e.presents += 1;
      e.ids.push(x.eleve);
    }
  }
  return out;
}

/**
 * Alerte sur la fin de droits : `null` sans date ; `expiree` (date passée), `proche` (dans les `seuilJours` jours,
 * aujourd'hui compris) ou `ok`. `jours` = jours restants (négatif si échue). Dates 'AAAA-MM-JJ'.
 */
export function alerteFinDroits(finIso, todayIso, seuilJours = 120) {
  if (!finIso || !todayIso) return null;
  const jours = Math.round((Date.parse(`${finIso}T00:00:00Z`) - Date.parse(`${todayIso}T00:00:00Z`)) / 86400000);
  if (!Number.isFinite(jours)) return null;
  return { niveau: jours < 0 ? 'expiree' : jours <= seuilJours ? 'proche' : 'ok', jours };
}

/** Texte de l'alerte (« Échue depuis 3 mois », « Fin dans 12 jours »), pour ne pas compter sur la seule couleur. */
export function libelleAlerteFin(a) {
  if (!a || a.niveau === 'ok') return '';
  const duree = (j) => (j < 60 ? `${j} jour${j > 1 ? 's' : ''}` : `${Math.round(j / 30)} mois`);
  if (a.niveau === 'expiree') return `Échue depuis ${duree(-a.jours)}`;
  return a.jours === 0 ? "Échoit aujourd'hui" : `Fin dans ${duree(a.jours)}`;
}

/**
 * Informations d'état civil manquantes d'une fiche Individus (`{ nom, prenom, ddn }`) : tableau de libellés,
 * vide si la fiche est complète. `ddn` est la date ISO 'AAAA-MM-JJ' (voir `secToIso`) ; une valeur vide ou qui n'est pas une vraie date compte comme manquante.
 */
export function infosManquantes(row, affectation = null) {
  if (!row) return [];
  const out = [];
  if (!String(row.nom ?? '').trim()) out.push('nom');
  if (!String(row.prenom ?? '').trim()) out.push('prénom');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(row.ddn ?? ''))) out.push('date de naissance');
  // `affectation` = { affecte, niveau } : le niveau n'est exigé que pour un élève réellement affecté (ni liste d'attente, ni sans affectation)
  if (affectation && affectation.affecte && !String(affectation.niveau ?? '').trim()) out.push('niveau');
  return out;
}

/**
 * Taux d'occupation d'un dispositif : `null` si la capacité est inconnue ; sinon `{ niveau, libres }` avec `niveau` =
 * 'libre' (places disponibles), 'presque' (au moins `seuil` de la capacité, sans être plein), 'plein' ou 'depassement'.
 * `libres` est négatif en cas de dépassement.
 */
export function occupation(presents, places, seuil = 0.85) {
  if (typeof places !== 'number' || !Number.isFinite(places) || places <= 0) return null;
  const libres = places - presents;
  const niveau = libres < 0 ? 'depassement' : libres === 0 ? 'plein' : presents / places >= seuil ? 'presque' : 'libre';
  return { niveau, libres };
}
