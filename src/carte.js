// Mini-carte du dossier : fond « Plan IGN » de la Géoplateforme, domicile et établissements en repères.
// Sans bibliothèque ni CDN : tuiles <img>, repères <button>, déplacement à la souris ou au doigt, boutons + et -.
import { pixelMonde, lonLatDepuisPixel, tuileUrl, vueSurPoints, TUILE } from './lib.js?v=20261217b';

const Z_MIN = 5;
const Z_MAX = 17;

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return e;
}

/**
 * Carte vide ; `definirPoints(domicile, etabs, options)` la remplit. `domicile` : { lat, lon } ; `etabs` : [{ id, label, lat, lon, km }]
 * dans l'ordre voulu (le repère porte le rang dans cette liste, ou `rang` s'il est donné ; `classe` : classe CSS en plus, `titre` : infobulle).
 * `domicile` peut être null (carte sans adresse). `onChoix(id)` est appelé au clic sur un repère,
 * `onDeplace()` quand l'utilisateur a déplacé la carte (souris, doigt ou flèches du clavier).
 * Options de `definirPoints` : `depart` (autre point de départ de la recherche, repéré par ◎), `garderVue` (ne pas recadrer) et `cadrer` (liste de points `{ lat, lon }` sur lesquels cadrer la vue, au lieu de tous).
 */
export function creerCarte({ hauteur = 360, onChoix, onDeplace, onFond, etiquette = 'Carte du domicile et des établissements ULIS proches ; la liste ci-contre donne les mêmes informations' } = {}) {
  const scene = el('div', { class: 'carte-scene' });
  const zoomPlus = el('button', { type: 'button', class: 'fr-btn fr-btn--sm fr-btn--secondary fr-icon-add-line', title: 'Rapprocher', onclick: () => zoomer(1) }, 'Rapprocher');
  const zoomMoins = el('button', { type: 'button', class: 'fr-btn fr-btn--sm fr-btn--secondary fr-icon-subtract-line', title: 'Éloigner', onclick: () => zoomer(-1) }, 'Éloigner');
  const viseur = el('div', { class: 'carte-viseur', hidden: true, 'aria-hidden': 'true' });
  const racine = el(
    'div',
    { class: 'carte', style: `height:${typeof hauteur === 'number' ? `${hauteur}px` : hauteur}`, role: 'group', 'aria-label': etiquette },
    scene,
    viseur,
    el('div', { class: 'carte-zoom' }, zoomPlus, zoomMoins),
    el('p', { class: 'carte-attrib' }, '© IGN, cartes.gouv.fr'),
  );

  let z = 12;
  let cx = 0;
  let cy = 0;
  let domicile = null;
  let depart = null;
  let etabs = [];
  let cadre = null; // points sur lesquels cadrer la vue (à défaut : tous les points)
  let choisi = null;
  let enAttente = false; // points reçus avant que la carte ait une taille (fenêtre pas encore affichée)

  const taille = () => ({ w: racine.clientWidth, h: racine.clientHeight });

  function rendre() {
    const { w, h } = taille();
    if (!w || !h) return;
    const ox = cx - w / 2;
    const oy = cy - h / 2;
    const nb = 2 ** z;
    scene.style.transform = 'translate3d(0,0,0)';
    const noeuds = [];
    for (let ty = Math.floor(oy / TUILE); ty <= Math.floor((oy + h) / TUILE); ty++) {
      if (ty < 0 || ty >= nb) continue;
      for (let tx = Math.floor(ox / TUILE); tx <= Math.floor((ox + w) / TUILE); tx++) {
        const col = ((tx % nb) + nb) % nb;
        const img = el('img', { class: 'carte-tuile', src: tuileUrl(z, col, ty), alt: '', width: TUILE, height: TUILE, draggable: 'false', referrerpolicy: 'no-referrer', decoding: 'async' });
        img.style.left = `${Math.round(tx * TUILE - ox)}px`;
        img.style.top = `${Math.round(ty * TUILE - oy)}px`;
        noeuds.push(img);
      }
    }
    const repere = (p, classe, texte, titre, id) => {
      const q = pixelMonde(p.lon, p.lat, z);
      const b = el('button', { type: 'button', class: `carte-repere ${classe}${id !== undefined && id === choisi ? ' carte-repere--choisi' : ''}`, title: titre, 'aria-label': titre, onclick: id !== undefined ? () => onChoix?.(id) : null }, texte);
      b.style.left = `${Math.round(q.x - ox)}px`;
      b.style.top = `${Math.round(q.y - oy)}px`;
      return b;
    };
    etabs.forEach((e, i) => noeuds.push(repere(e, `carte-repere--etab${e.classe ? ` ${e.classe}` : ''}`, String(e.rang ?? i + 1), e.titre || `${e.rang ?? i + 1}. ${e.label}`, e.id)));
    if (depart) noeuds.push(repere(depart, 'carte-repere--depart', '◎', depart.titre || 'Point de départ de la recherche'));
    if (domicile) noeuds.push(repere(domicile, 'carte-repere--domicile', '⌂', 'Domicile (adresse du responsable)'));
    scene.replaceChildren(...noeuds);
    zoomPlus.disabled = z >= Z_MAX;
    zoomMoins.disabled = z <= Z_MIN;
  }

  function ajuster() {
    const { w, h } = taille();
    if (!w || !h) {
      enAttente = true;
      return;
    }
    enAttente = false;
    const v = vueSurPoints((cadre && cadre.length ? cadre : [domicile, depart, ...etabs]).filter(Boolean), w, h, 40, Z_MIN, 15);
    if (v) ({ z, cx, cy } = v);
    rendre();
  }

  /** Change le zoom ; (px, py), position dans la carte en pixels, reste fixe à l'écran (centre de la carte par défaut). */
  function zoomer(delta, px, py) {
    const nz = Math.min(Z_MAX, Math.max(Z_MIN, z + delta));
    if (nz === z) return;
    const { w, h } = taille();
    const dx = px === undefined ? 0 : px - w / 2;
    const dy = py === undefined ? 0 : py - h / 2;
    const f = 2 ** (nz - z);
    cx = (cx + dx) * f - dx;
    cy = (cy + dy) * f - dy;
    z = nz;
    rendre();
    if (dx || dy) onDeplace?.(); // le centre a bougé : la recherche « autour du centre » n'est plus à jour
  }

  const positionDans = (ev) => {
    const r = racine.getBoundingClientRect();
    return [ev.clientX - r.left, ev.clientY - r.top];
  };

  // Double clic : rapproche autour du point cliqué (Maj + double clic : éloigne). Les boutons et repères gardent leur clic.
  racine.addEventListener('dblclick', (ev) => {
    if (ev.target.closest('button')) return;
    ev.preventDefault();
    zoomer(ev.shiftKey ? -1 : 1, ...positionDans(ev));
  });

  // Molette : un cran = un niveau de zoom autour du curseur (cumul et temps mort pour les pavés tactiles, qui envoient beaucoup d'événements).
  let cumul = 0;
  let dernier = 0;
  racine.addEventListener(
    'wheel',
    (ev) => {
      if (ev.ctrlKey) return; // pincement du navigateur : on ne touche pas
      ev.preventDefault();
      const d = ev.deltaY * (ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 100 : 1);
      const t = ev.timeStamp;
      if (t - dernier > 300) cumul = 0;
      cumul += d;
      if (Math.abs(cumul) < 40 || t - dernier < 150) return;
      zoomer(cumul < 0 ? 1 : -1, ...positionDans(ev));
      cumul = 0;
      dernier = t;
    },
    { passive: false },
  );

  // Déplacement : la scène suit le pointeur, les tuiles sont recalculées au relâchement.
  // Les événements sont écoutés sur le document pendant le glisser (en plus de la capture du pointeur) : le déplacement continue
  // même si le navigateur ne retient pas la capture ou si le pointeur sort de la carte.
  let prise = null;
  const bouge = (ev) => {
    if (!prise || ev.pointerId !== prise.id) return;
    scene.style.transform = `translate3d(${ev.clientX - prise.x}px,${ev.clientY - prise.y}px,0)`;
  };
  const fin = (ev) => {
    if (!prise || ev.pointerId !== prise.id) return;
    document.removeEventListener('pointermove', bouge);
    document.removeEventListener('pointerup', fin);
    document.removeEventListener('pointercancel', fin);
    const dx = ev.clientX - prise.x;
    const dy = ev.clientY - prise.y;
    cx -= dx;
    cy -= dy;
    prise = null;
    racine.classList.remove('carte--deplace');
    rendre();
    if (Math.abs(dx) + Math.abs(dy) > 3) onDeplace?.();
    else onFond?.(); // simple clic sur le fond de carte (hors repère et boutons)
  };
  racine.addEventListener('pointerdown', (ev) => {
    if (ev.target.closest('button') || ev.button > 0) return; // un glisser resté en suspens est simplement remplacé
    prise = { x: ev.clientX, y: ev.clientY, id: ev.pointerId };
    try {
      racine.setPointerCapture(ev.pointerId);
    } catch {
      /* capture indisponible : les écouteurs du document prennent le relais */
    }
    racine.classList.add('carte--deplace');
    document.addEventListener('pointermove', bouge);
    document.addEventListener('pointerup', fin);
    document.addEventListener('pointercancel', fin);
  });
  racine.addEventListener('keydown', (ev) => {
    if (ev.target !== racine) return;
    const pas = { ArrowLeft: [-60, 0], ArrowRight: [60, 0], ArrowUp: [0, -60], ArrowDown: [0, 60] }[ev.key];
    if (pas) {
      ev.preventDefault();
      cx += pas[0];
      cy += pas[1];
      rendre();
      onDeplace?.();
    } else if (ev.key === '+') zoomer(1);
    else if (ev.key === '-') zoomer(-1);
  });
  racine.tabIndex = 0;

  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => (enAttente ? ajuster() : rendre())).observe(racine);

  return {
    el: racine,
    definirPoints(dom, liste, { depart: dep = null, garderVue = false, cadrer = null } = {}) {
      domicile = dom;
      depart = dep;
      cadre = cadrer;
      etabs = liste;
      choisi = null;
      if (garderVue && taille().w) rendre();
      else ajuster();
    },
    /** Recentre la carte sur un point, au zoom donné. */
    centrerSur(p, zoom = 13) {
      z = Math.min(Z_MAX, Math.max(Z_MIN, zoom));
      const q = pixelMonde(p.lon, p.lat, z);
      cx = q.x;
      cy = q.y;
      rendre();
    },
    /** Coordonnées du centre de la carte (le viseur). */
    centre() {
      return lonLatDepuisPixel(cx, cy, z);
    },
    /** Montre ou cache le viseur au centre : le point que prendrait une nouvelle recherche. */
    afficherViseur(oui) {
      viseur.hidden = !oui;
    },
    /** Met un établissement en évidence (liste -> carte) et recentre dessus sans changer le zoom. */
    surligner(id, { recentrer = true } = {}) {
      choisi = id;
      const e = etabs.find((x) => x.id === id);
      if (e && recentrer) {
        const p = pixelMonde(e.lon, e.lat, z);
        cx = p.x;
        cy = p.y;
      }
      rendre();
    },
    ajuster,
  };
}
