// Sharing, likes and analytics, shared by the game, the leaderboard and the privacy page.
// Share buttons are plain links to each network's share page: no social-network scripts load.
(function () {
  const API = 'https://api.chipwalk.com';
  const SITE = 'https://chipwalk.com';
  const LIKED_KEY = 'chipwalk/liked';
  const CONSENT_KEY = 'chipwalk/consent';
  const GA_ID = 'G-JXJQ8SHWJE';
  const enc = encodeURIComponent;
  const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };

  // ---- Google Analytics with Consent Mode ----
  // Only on the live site, so local copies and tests never send data. Analytics cookies start off
  // in the EU, UK and Switzerland until the visitor allows them, and on elsewhere unless turned off.
  // Advertising features stay off everywhere.
  const EUROPE = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU',
    'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'GB', 'CH'];
  const live = location.hostname === 'chipwalk.com';
  const choice = get(CONSENT_KEY); // 'granted' | 'denied' | null
  if (live) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    const ads = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' };
    gtag('consent', 'default', { ...ads, analytics_storage: 'denied', region: EUROPE, wait_for_update: 500 });
    gtag('consent', 'default', { ...ads, analytics_storage: 'granted' });
    if (choice) gtag('consent', 'update', { analytics_storage: choice });
    gtag('js', new Date());
    gtag('config', GA_ID);
    const tag = document.createElement('script');
    tag.async = true;
    tag.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
    document.head.appendChild(tag);
  }
  function setConsent(value) {
    set(CONSENT_KEY, value);
    if (typeof window.gtag === 'function') window.gtag('consent', 'update', { analytics_storage: value });
  }
  const consent = () => get(CONSENT_KEY) || 'default';

  // Every share and like click goes through here; Google Analytics hooks in via window.gtag.
  function track(name, params) {
    try { if (typeof window.gtag === 'function') window.gtag('event', name, params || {}); } catch (e) {}
  }

  const NETWORKS = [
    ['LinkedIn', (t, u) => `https://www.linkedin.com/sharing/share-offsite/?url=${enc(u)}`],
    ['X', (t, u) => `https://x.com/intent/post?text=${enc(t)}&url=${enc(u)}`],
    ['Facebook', (t, u) => `https://www.facebook.com/sharer/sharer.php?u=${enc(u)}`],
    ['Reddit', (t, u) => `https://www.reddit.com/submit?url=${enc(u)}&title=${enc(t)}`],
    ['Bluesky', (t, u) => `https://bsky.app/intent/compose?text=${enc(t + ' ' + u)}`],
    ['WhatsApp', (t, u) => `https://wa.me/?text=${enc(t + ' ' + u)}`],
    ['Email', (t, u) => `mailto:?subject=${enc('Chipwalk')}&body=${enc(t + '\n\n' + u)}`],
  ];

  const css = `
.cw-dialog { border: 0; padding: 0; border-radius: 18px; background: var(--panel); color: var(--ink);
  width: min(380px, calc(100vw - 32px)); box-shadow: 0 12px 40px rgb(20 24 33 / .25); }
.cw-dialog::backdrop { background: rgb(10 12 16 / .45); backdrop-filter: blur(2px); }
.cw-share { padding: 24px; display: flex; flex-direction: column; gap: 14px; font-family: var(--display); }
.cw-share h2 { margin: 0; font-size: 20px; letter-spacing: -0.02em; }
.cw-share .cw-text { margin: 0; font-size: 13px; line-height: 1.5; color: var(--muted); background: var(--bg); border-radius: 10px; padding: 10px 12px; }
.cw-share .cw-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
.cw-share a, .cw-share button { font: 600 12px var(--display); color: var(--ink); background: transparent; text-decoration: none;
  display: flex; justify-content: center; align-items: center;
  border: 1px solid var(--exit-off); border-radius: 999px; padding: 9px 12px; cursor: pointer; }
.cw-share a:hover, .cw-share button:hover { border-color: var(--ink); }
.cw-share .cw-primary { background: var(--ink); color: var(--bg); border-color: var(--ink); }
.cw-share .cw-row { display: flex; gap: 8px; }
.cw-share .cw-row > * { flex: 1; }
.cw-share .cw-msg { min-height: 16px; font-size: 12px; color: var(--muted); margin: 0; }
.cw-like[aria-pressed="true"] { color: var(--player); border-color: var(--player); }
.cw-consent { position: fixed; left: 50%; transform: translateX(-50%); bottom: calc(12px + env(safe-area-inset-bottom, 0px));
  width: min(560px, calc(100vw - 24px)); box-sizing: border-box; z-index: 50;
  background: var(--panel); color: var(--ink); border-radius: 14px; padding: 12px 14px;
  box-shadow: 0 8px 30px rgb(10 12 16 / .3); display: flex; gap: 12px; align-items: center; flex-wrap: wrap;
  font: 400 12px/1.5 var(--display); }
.cw-consent p { margin: 0; flex: 1 1 240px; color: var(--muted); }
.cw-consent a { color: var(--ink); }
.cw-consent .cw-row { display: flex; gap: 6px; }
.cw-consent button { font: 600 12px var(--display); color: var(--ink); background: transparent; cursor: pointer;
  border: 1px solid var(--exit-off); border-radius: 999px; padding: 7px 14px; }
.cw-consent button.cw-primary { background: var(--ink); color: var(--bg); border-color: var(--ink); }
`;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  let dialog = null;
  function ensureDialog() {
    if (dialog) return dialog;
    dialog = document.createElement('dialog');
    dialog.className = 'cw-dialog';
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
    document.body.appendChild(dialog);
    return dialog;
  }

  // Opens the share dialog. opts: { title, text, url, kind } where kind labels the event ('game' or 'score').
  function share(opts) {
    const o = Object.assign({ title: 'Share Chipwalk', text: 'Chipwalk: 100 small grid puzzles for short breaks. Free, no sign-up.', url: SITE, kind: 'game' }, opts);
    const d = ensureDialog();
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    d.innerHTML = `<div class="cw-share">
      <h2>${esc(o.title)}</h2>
      <p class="cw-text">${esc(o.text)} ${esc(o.url)}</p>
      ${navigator.share ? '<button type="button" class="cw-primary" data-native>Share…</button>' : ''}
      <div class="cw-grid">${NETWORKS.map(([name, make]) =>
        `<a href="${esc(make(o.text, o.url))}" target="_blank" rel="noopener" data-net="${name}">${name}</a>`).join('')}
        <button type="button" data-copy>Copy link</button></div>
      <p class="cw-msg" data-msg aria-live="polite"></p>
      <div class="cw-row"><button type="button" data-close>Close</button></div>
    </div>`;
    d.querySelectorAll('[data-net]').forEach((a) => a.addEventListener('click', () => track('share', { method: a.dataset.net, content_type: o.kind })));
    d.querySelector('[data-close]').onclick = () => d.close();
    d.querySelector('[data-copy]').onclick = () => {
      const msg = d.querySelector('[data-msg]');
      const text = `${o.text} ${o.url}`;
      track('share', { method: 'Copy link', content_type: o.kind });
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject())
        .then(() => { msg.textContent = 'Copied. Paste it anywhere.'; })
        .catch(() => { msg.textContent = text; });
    };
    const native = d.querySelector('[data-native]');
    if (native) native.onclick = () => {
      navigator.share({ title: 'Chipwalk', text: o.text, url: o.url })
        .then(() => track('share', { method: 'Native', content_type: o.kind }))
        .catch(() => {});
    };
    if (!d.open) d.showModal();
    track('share_open', { content_type: o.kind });
  }

  const isOpen = () => !!(dialog && dialog.open);

  // Turns a button into the like counter: "♥ 1.2K". One like per browser.
  function bindLike(btn) {
    const fmt = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
    let count = null;
    let liked = false;
    try { liked = localStorage.getItem(LIKED_KEY) === '1'; } catch (e) {}
    btn.classList.add('cw-like');
    const render = () => {
      btn.setAttribute('aria-pressed', String(liked));
      btn.setAttribute('aria-label', `${liked ? 'You liked Chipwalk' : 'Like Chipwalk'}${count === null ? '' : `, ${count} likes`}`);
      btn.textContent = `♥ ${count === null ? 'Like' : fmt.format(count)}`;
    };
    render();
    fetch(`${API}/likes`, { signal: AbortSignal.timeout(5000) })
      .then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) { count = d.likes; render(); } }).catch(() => {});
    btn.addEventListener('click', () => {
      if (liked) return;
      liked = true; if (count !== null) count++; render();
      try { localStorage.setItem(LIKED_KEY, '1'); } catch (e) {}
      track('like');
      fetch(`${API}/likes`, { method: 'POST', signal: AbortSignal.timeout(5000) })
        .then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) { count = d.likes; render(); } }).catch(() => {});
    });
  }

  // Ask European visitors (judged by time zone) once; everyone can change it on the privacy page.
  function consentBanner() {
    if (!live || get(CONSENT_KEY)) return;
    let tz = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
    if (!/^(Europe|Atlantic\/(Reykjavik|Canary|Madeira|Faroe))\//.test(tz)) return;
    const bar = document.createElement('div');
    bar.className = 'cw-consent';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Analytics choice');
    bar.innerHTML = `<p>Chipwalk uses Google Analytics to see which puzzles people play. No ads, no selling data. <a href="/privacy">Privacy</a></p>
      <div class="cw-row"><button type="button" data-no>No thanks</button><button type="button" class="cw-primary" data-yes>Allow</button></div>`;
    bar.querySelector('[data-yes]').onclick = () => { setConsent('granted'); bar.remove(); };
    bar.querySelector('[data-no]').onclick = () => { setConsent('denied'); bar.remove(); };
    document.body.appendChild(bar);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', consentBanner); else consentBanner();

  // ---- Theme: Auto (follow the device) -> Light -> Dark, remembered per browser ----
  // The choice is applied before first paint by a one-line script in each page's <head>.
  const THEME_KEY = 'chipwalk/theme', THEMES = ['auto', 'light', 'dark'];
  const THEME_LABEL = { auto: 'Auto (matches your device)', light: 'Light', dark: 'Dark' };
  const THEME_ICON = {
    auto: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/></svg>',
    light: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    dark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" fill="currentColor"/></svg>',
  };
  const theme = () => { const t = get(THEME_KEY); return t === 'light' || t === 'dark' ? t : 'auto'; };
  function applyTheme(t) {
    const root = document.documentElement;
    if (t === 'auto') delete root.dataset.theme; else root.dataset.theme = t;
    // The browser's own toolbar colour follows along.
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
      if (!m.dataset.orig) m.dataset.orig = m.content;
      m.content = t === 'auto' ? m.dataset.orig : t === 'dark' ? '#101217' : '#e8ebf0';
    });
  }
  function cycleTheme() {
    const next = THEMES[(THEMES.indexOf(theme()) + 1) % THEMES.length];
    set(THEME_KEY, next);
    applyTheme(next);
    track('theme_change', { theme: next });
    window.dispatchEvent(new CustomEvent('chipwalk:theme', { detail: next }));
  }
  function bindTheme(btn) {
    const render = () => {
      const t = theme();
      btn.innerHTML = THEME_ICON[t];
      btn.setAttribute('aria-label', `Theme: ${THEME_LABEL[t]}. Change theme`);
      btn.title = `Theme: ${THEME_LABEL[t]}`;
    };
    btn.addEventListener('click', cycleTheme);
    window.addEventListener('chipwalk:theme', render);
    render();
  }
  applyTheme(theme());
  const themeBtn = () => document.getElementById('theme');
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => themeBtn() && bindTheme(themeBtn()));
  else if (themeBtn()) bindTheme(themeBtn());

  window.ChipwalkSocial = { share, isOpen, bindLike, track, SITE, setConsent, consent, cycleTheme, theme };
})();
