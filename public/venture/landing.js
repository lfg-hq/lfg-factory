// Venture landing: the founder types an idea, then signs in with Google. The
// idea waits in session storage (it survives the Google round trip in this tab)
// and the analyst's page sends it as the first message of a new chat.
(() => {
  'use strict';
  const CHAT = '/venture/chat';
  const KEY = 'va-idea';
  async function api(path, options = {}) {
    const response = await fetch(path, { ...options, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', ...options.headers } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(data.error || 'Please retry.'), { status: response.status, code: data.code, requestId: data.requestId || response.headers.get('X-Request-ID') });
    return data;
  }
  for (const form of document.querySelectorAll('[data-idea-form]')) {
    const input = form.querySelector('input'), go = form.querySelector('button');
    const note = form.nextElementSibling, original = note.cloneNode(true);
    const restore = () => { note.className = original.className; note.replaceChildren(...[...original.childNodes].map(n => n.cloneNode(true))); };
    const fail = (text, ref) => {
      note.className = 'vh-formnote error';
      note.textContent = ref ? `${text} (ref ${String(ref).slice(0, 8)})` : text;
    };
    input.addEventListener('input', () => { if (note.classList.contains('error')) restore(); });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const idea = input.value.trim();
      if (!idea) { fail('Tell us a little about your idea first. A sentence is enough.'); input.focus(); return; }
      try { sessionStorage.setItem(KEY, idea.slice(0, 4000)); } catch { /* storage unavailable: the founder retypes in chat */ }
      const label = go.innerHTML; go.disabled = true; go.textContent = 'Opening Google sign-in…';
      try {
        // Already signed in with Google: straight to the analyst.
        try { await api('/api/venture/session'); location.assign(CHAT); return; }
        catch (error) { if (error.status !== 401 && error.code !== 'GOOGLE_LINK_REQUIRED') throw error; }
        const data = await api('/auth/venture/google', { method: 'POST', body: '{}' });
        const target = new URL(data.url);
        if (target.protocol !== 'https:' || target.hostname !== 'accounts.google.com') throw new Error('Google returned an unexpected sign-in destination. Please retry.');
        location.assign(target.href);
      } catch (error) {
        go.disabled = false; go.innerHTML = label;
        fail(error.message || 'Google sign-in could not start. Please retry.', error.requestId);
      }
    });
  }
  // Mission tour: tabs switch the screen. It steps through on its own while
  // on screen, until the visitor picks a tab.
  for (const tour of document.querySelectorAll('[data-tour]')) {
    const tabs = [...tour.querySelectorAll('[role=tab]')];
    const panels = tabs.map(t => document.getElementById(t.getAttribute('aria-controls')));
    let current = 0, timer = null, visible = false, touched = false;
    const show = (i, focus) => {
      current = (i + tabs.length) % tabs.length;
      tabs.forEach((t, j) => { const on = j === current; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; panels[j].hidden = !on; });
      if (focus) tabs[current].focus();
      const strip = tabs[current].parentElement;
      if (strip.scrollWidth > strip.clientWidth) strip.scrollTo({ left: tabs[current].offsetLeft - strip.offsetLeft - 16, behavior: 'smooth' });
    };
    const stop = () => { touched = true; clearInterval(timer); timer = null; };
    const run = () => {
      clearInterval(timer); timer = null;
      if (touched || !visible || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      timer = setInterval(() => show(current + 1), 6000);
    };
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => { stop(); show(i); });
      t.addEventListener('keydown', e => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (step) { e.preventDefault(); stop(); show(current + step, true); }
        else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); stop(); show(e.key === 'Home' ? 0 : tabs.length - 1, true); }
      });
    });
    tour.addEventListener('pointerenter', () => { clearInterval(timer); timer = null; });
    tour.addEventListener('pointerleave', run);
    show(0); tour.classList.add('ready');
    // Fetch the other screens once the tour is near, so switching never shows an empty frame.
    const warm = () => panels.forEach(p => { const img = p.querySelector('img'); if (img) img.loading = 'eager'; });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([entry], observer) => { if (entry.isIntersecting) { warm(); observer.disconnect(); } }, { rootMargin: '600px 0px' }).observe(tour);
      new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; run(); }, { threshold: 0.4 }).observe(tour);
    } else warm();
  }
  // Coming back with the browser's back button: the form is usable again.
  addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
})();
