/* KeyFlight Prep — petites aides d'ergonomie : barre d'outils repliable sur téléphone, séparateurs de groupes. */
'use strict';
(function () {
  function toolbar() {
    const tb = document.querySelector('#view-carte .toolbar'); if (!tb || tb.dataset.ui) return;
    tb.dataset.ui = '1';
    // groupes : [recherche, tracer] | [réglages de la nav] | [affichage de la carte] | [actions]
    const sep = before => { const el = document.getElementById(before); if (el) { const s = document.createElement('span'); s.className = 'sep tb-x'; s.setAttribute('aria-hidden', 'true'); tb.insertBefore(s, el.closest('.fld') || el); } };
    sep('p-tas'); sep('map-layer'); sep('btn-reverse');
    // sur téléphone : seuls la recherche, Tracer et Vol restent visibles, le reste derrière « Réglages »
    const keep = new Set(['btn-draw', 'btn-vol', 'btn-tbmore']);
    [...tb.children].forEach(c => { if (!c.classList.contains('search') && !keep.has(c.id)) c.classList.add('tb-x'); });
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'btn-tbmore'; b.className = 'btn ghost';
    const set = open => { tb.classList.toggle('open', open); b.textContent = open ? '▴ Moins' : '⚙ Réglages'; b.setAttribute('aria-expanded', open); try { localStorage.setItem('kf.tbopen', open ? '1' : '0'); } catch (e) { /* */ } };
    b.onclick = () => { set(!tb.classList.contains('open')); setTimeout(() => window.KFAPP && KFAPP.map && KFAPP.map.invalidateSize(), 60); };
    tb.appendChild(b);
    let open = false; try { open = localStorage.getItem('kf.tbopen') === '1'; } catch (e) { /* */ }
    set(open);
    // le bouton Vol est ajouté par vol.js : on le garde visible dès qu'il apparaît
    const mo = new MutationObserver(() => { const v = document.getElementById('btn-vol'); if (v) v.classList.remove('tb-x'); });
    mo.observe(tb, { childList: true });
    const v = document.getElementById('btn-vol'); if (v) v.classList.remove('tb-x');
  }
  // bandeau des espaces aériens : un toucher le masque jusqu'à la fermeture de l'onglet
  function banner() {
    try { if (sessionStorage.getItem('kf.zboff') === '1') document.body.classList.add('zb-off'); } catch (e) { /* */ }
    const b = document.getElementById('zones-banner'); if (!b) return;
    b.title = 'Toucher pour masquer ce bandeau';
    b.addEventListener('click', () => { document.body.classList.add('zb-off'); try { sessionStorage.setItem('kf.zboff', '1'); } catch (e) { /* */ } setTimeout(() => window.KFAPP && KFAPP.map && KFAPP.map.invalidateSize(), 60); });
  }
  // attribution de la carte : sans le préfixe « Leaflet » et son drapeau (la source SIA reste citée, la licence l'exige)
  function attrib(n) { const m = window.KFAPP && KFAPP.map; if (m && m.attributionControl) m.attributionControl.setPrefix(false); else if ((n || 0) < 20) setTimeout(() => attrib((n || 0) + 1), 250); }
  const go = () => { toolbar(); banner(); attrib(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
