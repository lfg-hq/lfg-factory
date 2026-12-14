(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const grid = $('va-grid'), panel = $('va-panel'), stage = $('va-stage');
  const cta = $('va-cta'), close = $('va-close'), status = $('va-status');
  // "page" is the analyst's own page (/venture/chat); otherwise this is
  // the landing panel, which only signs people in and hands over to that page.
  const pageMode = document.body.dataset.ventureMode === 'page';
  // Inside the Mission view's side panel (?embed=1): no app bar, and the mission hears about saved plans.
  const embedded = pageMode && new URLSearchParams(location.search).get('embed') === '1' && window.parent !== window;
  const tell = event => { if (embedded) window.parent.postMessage({ source: 'venture-chat', event, id: selectedId }, location.origin); };
  const chatPage = id => { const q = new URLSearchParams(); if (id) q.set('c', id); if (embedded) q.set('embed', '1'); return `/venture/chat${q.size ? `?${q}` : ''}`; };
  const missionPage = id => `/venture/mission${id ? `?v=${encodeURIComponent(id)}` : ''}`;
  const narrow = matchMedia('(max-width:1023px)');
  let expanded = false, controller, streamController, activeTurn, epoch = 0, loadEpoch = 0, returnFocus = cta, selectedId = null;
  const drafts = new Map(), sourceMap = new Map();
  let ventureLimit = null;
  const query = new URLSearchParams(location.search);
  let requested = query.get('c');
  const markdown = (el, text) => window.ventureMarkdown ? window.ventureMarkdown.into(el, text, sourceMap) : (el.textContent = text);
  const nextPage = ['dashboard', 'mission'].includes(query.get('next')) ? query.get('next') : null;
  const dashboard = $('va-dashboard');
  // One clear way to the dashboard, in the panel header, once signed in.
  function showDashboard(id) {
    if (!dashboard || embedded) return;
    dashboard.hidden = false;
    dashboard.href = missionPage(id);
  }
  const hideDashboard = () => { if (dashboard) dashboard.hidden = true; };
  // Friendly text first; the correlation ID stays available but small.
  function say(target, text, ref) {
    target.replaceChildren(document.createTextNode(text || ''));
    if (ref) { const small = element('small', ` Ref ${String(ref).slice(0, 8)}`, 'va-ref'); small.title = `Correlation ID: ${ref}`; target.append(small); }
  }
  function tabs(active) {
    stage.querySelectorAll('.va-views .va-tab').forEach(tab => { const on = tab.dataset.view === active; tab.classList.toggle('active', on); tab.setAttribute('aria-selected', String(on)); });
  }
  function stop() {
    if (activeTurn) fetch(`/api/venture/conversations/${encodeURIComponent(activeTurn.id)}/stop`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requestId: activeTurn.requestId }), keepalive: true }).catch(() => {});
    streamController?.abort(); streamController = null;
  }
  const element = (tag, text, className) => {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (className) el.className = className;
    return el;
  };
  const ICONS = {
    send: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
    stop: '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2.5" fill="currentColor"/></svg>',
    mic: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M19 10v1a7 7 0 0 1-14 0v-1M12 18v4"/></svg>',
  };
  // Icon-only buttons keep a text name for screen readers (and tests).
  // "Your plan is on the dashboard" card, shown when an assessment is saved.
  const VERDICT_TEXT = { fund: 'Fund', needs_more_info: 'Not yet', decline: 'Not yet', prohibited: 'Not eligible' };
  function savedNotice(id, details) {
    const card = element('div', '', 'va-saved');
    const text = element('div', '', 'va-saved-text');
    text.append(element('strong', 'Saved to your mission'), element('span', details || 'Your verdict, missing inputs and next steps are ready to review.', ''));
    const go = element('a', embedded ? 'See it on your mission →' : 'Open your mission →', 'va-saved-link'); go.href = missionPage(id);
    if (embedded) go.onclick = e => { e.preventDefault(); tell('show'); };
    card.append(text, go); return card;
  }
  function iconButton(label, svgMarkup, className) {
    const el = document.createElement('button'); el.className = className; el.setAttribute('aria-label', label); el.title = label;
    el.innerHTML = svgMarkup; return el;
  }
  function button(text, action, className = 'va-quiet') {
    const el = element('button', text, className); el.type = 'button'; el.onclick = action; return el;
  }
  function sample() {
    stage.replaceChildren();
    const content = element('div', '', 'va-content');
    content.append(element('div', 'EXAMPLE CONVERSATION', 'va-label'),
      element('div', 'I have an idea for a product. How do I know if it’s worth building?', 'va-message user'),
      element('div', 'Let’s look at the opportunity—and your edge.\n\nWho has this problem, and what have you learned from them so far?', 'va-message'));
    const foot = element('div', 'Your idea deserves its own conversation.', 'va-sample');
    foot.append(button('Start yours →', () => open())); stage.append(content, foot);
  }
  function cancel() { epoch++; stop(); controller?.abort(); controller = null; }
  function modal() {
    if (pageMode) return;
    const active = expanded && narrow.matches;
    panel.setAttribute('role', active ? 'dialog' : 'region');
    if (active) panel.setAttribute('aria-modal', 'true'); else panel.removeAttribute('aria-modal');
    document.body.classList.toggle('va-modal-open', active);
    // Keep the shared mobile navigation and footer out of the dialog's focus order.
    document.querySelectorAll('body > nav, body > footer, .va-pitch, .va-rail').forEach(el => { el.inert = active; });
  }
  function collapse() {
    cancel(); hideDashboard(); expanded = false; grid.classList.remove('expanded'); close.hidden = true;
    cta.setAttribute('aria-expanded', 'false'); status.textContent = 'Example conversation · not a live chat';
    modal(); sample(); history.replaceState(null, '', location.pathname);
    (returnFocus?.isConnected && returnFocus !== document.body ? returnFocus : cta).focus();
  }
  function message(error) {
    const correlation = error?.requestId ? ` Correlation ID: ${error.requestId}` : '';
    return `${error?.message || 'Request failed. Please retry.'}${correlation}`;
  }
  async function api(path, options = {}) {
    const response = await fetch(path, { ...options, signal: controller?.signal, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', ...options.headers } });
    const data = await response.json();
    if (!response.ok) throw Object.assign(new Error(data.error || 'Please retry.'), { status: response.status, code: data.code, requestId: data.requestId || response.headers.get('X-Request-ID') });
    return data;
  }
  function authView(error) {
    stage.replaceChildren(); hideDashboard(); status.textContent = nextPage ? 'Sign in to open your mission' : 'Your assessment starts here';
    const content = element('div', '', 'va-content'), auth = element('div', '', 'va-auth');
    auth.append(panel.querySelector('.va-avatar').cloneNode(true), element('h2', nextPage ? 'Sign in to see your mission' : 'Meet your venture analyst'), element('p', 'Sign in to start a conversation about your idea, your background, and what comes next. Only you and LFG’s venture review team can see it.'));
    if (error) auth.append(element('p', message(error), 'va-error'));
    const google = button('Continue with Google', signin, 'va-google');
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24'); icon.setAttribute('aria-hidden', 'true');
    // Static brand artwork only; all server/user content is rendered with textContent.
    icon.innerHTML = '<path fill="#4285F4" d="M22 12.2c0-.7-.1-1.4-.2-2.1H12v4h5.6a4.8 4.8 0 0 1-2.1 3.1v2.6h3.4c2-1.8 3.1-4.4 3.1-7.6Z"/><path fill="#34A853" d="M12 22c2.8 0 5.1-.9 6.9-2.5l-3.4-2.6a6.3 6.3 0 0 1-9.4-3.3H2.6v2.7A10.4 10.4 0 0 0 12 22Z"/><path fill="#FBBC05" d="M6.1 13.6a6.4 6.4 0 0 1 0-3.2V7.7H2.6a10 10 0 0 0 0 8.6Z"/><path fill="#EA4335" d="M12 6c1.6 0 3 .5 4.1 1.6l3.1-3A10 10 0 0 0 2.6 7.7l3.5 2.7A6.2 6.2 0 0 1 12 6Z"/>';
    google.prepend(icon);
    const terms = element('p', '', 'va-muted va-terms');
    const termsLink = element('a', 'Terms and Conditions'); termsLink.href = '/venture/terms'; termsLink.target = '_blank'; termsLink.rel = 'noopener';
    terms.append(document.createTextNode('By continuing with Google, you agree to the LFG Ventures '), termsLink, document.createTextNode('.'));
    auth.append(google, terms, element('p', 'Google verifies your identity. No access to your Gmail inbox is requested.', 'va-muted'));
    content.append(auth); stage.append(content);
  }
  async function signin() {
    cancel(); controller = new AbortController(); const version = epoch;
    authView(); const google = stage.querySelector('.va-google'); google.disabled = true; google.textContent = 'Signing in with Google…';
    google.after(button('Cancel', () => { cancel(); authView(); stage.querySelector('button')?.focus(); }));
    try {
      const data = await api('/auth/venture/google', { method: 'POST', body: JSON.stringify(nextPage ? { next: nextPage } : {}) });
      if (version !== epoch || !expanded) return;
      const target = new URL(data.url);
      if (target.protocol !== 'https:' || target.hostname !== 'accounts.google.com') throw new Error('Google returned an unexpected sign-in destination. Please retry.');
      location.assign(target.href);
    } catch (error) { if (error.name !== 'AbortError' && version === epoch) { authView(error); stage.querySelector('button')?.focus(); } }
  }
  async function loadConversation(id, content) {
    const version = epoch, loadVersion = ++loadEpoch;
    const data = await api(`/api/venture/conversations/${encodeURIComponent(id)}`);
    if (version !== epoch || loadVersion !== loadEpoch || !expanded) return;
    selectedId = data.conversation.id;
    status.textContent = data.conversation.title;
    // Reload resumes this conversation; a fresh open starts a new chat.
    history.replaceState(null, '', pageMode ? chatPage(selectedId) : `${location.pathname}?chat=open&c=${encodeURIComponent(selectedId)}`);
    stage.querySelector('.va-views')?.remove();
    const views = element('div', '', 'va-views');
    views.setAttribute('role', 'tablist');
    const chatTab = button('Chat', () => loadConversation(id, content).catch(failure), 'va-tab'), reportTab = button('Assessment', () => assessmentView(id, content), 'va-tab');
    chatTab.dataset.view = 'chat'; reportTab.dataset.view = 'assessment';
    [chatTab, reportTab].forEach(tab => tab.setAttribute('role', 'tab'));
    views.append(chatTab, reportTab);
    content.before(views); tabs('chat'); showDashboard(id);
    (data.sources || []).forEach(source => sourceMap.set(source.id, source));
    content.replaceChildren(element('div', 'YOUR CONVERSATION · REVIEWED BY LFG FOR FUNDING', 'va-label'));
    content.setAttribute('role', 'log'); content.removeAttribute('aria-label');
    if (!data.messages.length) content.append(element('p', 'Welcome. Tell me what you’re thinking of building and who it would help. A rough idea is enough to begin.', 'va-message'));
    const byTurn = new Map();
    for (const source of data.sources || []) { addSource(source); if (!byTurn.has(source.turnId)) byTurn.set(source.turnId, []); byTurn.get(source.turnId).push(source); }
    for (const msg of data.messages) {
      if (msg.role === 'assistant' && msg.status === 'completed' && /^Saved assessment version \d+/.test(msg.content)) { content.append(savedNotice(id)); continue; }
      if (msg.role === 'team') {
        const note = element('div', '', 'va-message team');
        note.append(element('span', 'Message from the LFG team', 'va-team-label'), element('p', msg.content));
        content.append(note); continue;
      }
      if (msg.role === 'system') continue;
      const bubble = element('div', msg.role === 'user' ? msg.content : '', `va-message ${msg.role === 'user' ? 'user' : ''}`);
      if (msg.role !== 'user') markdown(bubble, msg.content);
      if (msg.role === 'assistant' && msg.status !== 'completed') {
        // A reply that didn't finish: a short notice instead of an empty bubble.
        const notice = element('div', '', 'va-notice');
        say(notice, msg.status === 'started' ? 'Still working, or interrupted. Check back in a couple of minutes.' : msg.status === 'cancelled' ? 'This reply was stopped.' : 'This reply failed.', msg.requestId);
        if (msg.status === 'started') notice.append(button('Stop', async () => {
          try { await api(`/api/venture/conversations/${encodeURIComponent(id)}/stop`, { method: 'POST', body: JSON.stringify({ requestId: msg.requestId }) }); await loadConversation(id, content); } catch (error) { failure(error); }
        }));
        else notice.append(button('Try again', () => {
          const prior = data.messages.find(m => m.requestId === msg.requestId && m.role === 'user');
          const input = stage.querySelector('textarea'); if (input && prior) { input.value = prior.content; input.focus(); }
        }));
        if (msg.content) bubble.append(notice); else { content.append(notice); continue; }
      }
      content.append(bubble);
      if (msg.role === 'assistant' && byTurn.has(msg.requestId)) { content.append(sourcesLine(byTurn.get(msg.requestId))); byTurn.delete(msg.requestId); }
    }
    const leftover = [...byTurn.values()].flat();
    if (leftover.length) content.append(sourcesLine(leftover));
    composer(data.conversation.id, content);
    // A conversation well under way with no saved plan: offer to save one.
    if (data.messages.filter(m => m.role === 'user').length >= 3 && !data.messages.some(m => /^Saved assessment version \d+/.test(m.content))) savePlanPrompt(id, content);
    content.scrollTop = content.scrollHeight;
    // A first message typed on the dashboard is handed over once, via session storage.
    let pending = null; try { pending = sessionStorage.getItem(`va-pending:${id}`); sessionStorage.removeItem(`va-pending:${id}`); } catch { /* storage unavailable */ }
    if (pending && !data.messages.length) { const form = stage.querySelector('.va-composer'); form.querySelector('textarea').value = pending; form.requestSubmit(); }
    // A landing-page idea that couldn't start a new venture (at the limit) waits in the composer, unsent.
    else { const idea = takeIdea(), input = stage.querySelector('.va-composer textarea'); if (idea && input && !input.value) { input.value = idea; drafts.set(id, idea); input.dispatchEvent(new Event('input')); } }
  }
  function takeIdea() {
    let idea = null; try { idea = sessionStorage.getItem('va-idea'); sessionStorage.removeItem('va-idea'); } catch { /* storage unavailable */ }
    return idea?.trim() || null;
  }
  async function assessmentView(id, content) {
    if (activeTurn) return;
    const loadVersion = ++loadEpoch;
    tabs('assessment');
    const form = stage.querySelector('.va-composer');
    // Keep the composer and unsent correction intact while browsing the report.
    if (form) form.hidden = true;
    content.replaceChildren(element('p', 'Loading latest saved assessment…', 'va-muted'));
    try {
      const data = await api(`/api/venture/conversations/${encodeURIComponent(id)}/assessment`);
      if (selectedId !== id || !expanded || loadVersion !== loadEpoch) return;
      renderAssessment(data.assessment, data.sources || [], id, content);
    } catch (error) { if (loadVersion === loadEpoch && expanded) content.replaceChildren(element('p', message(error), 'va-error'), button('Retry loading assessment', () => assessmentView(id, content))); }
  }
  function renderAssessment(saved, sources, id, content) {
    content.replaceChildren(); content.setAttribute('role', 'region'); content.setAttribute('aria-label', 'Saved venture assessment');
    content.append(element('h2', 'Assessment'), element('p', 'Financial figures and timelines are scenarios, not promises. Founder fit concerns relevant experience, access and capacity—not personal worth.', 'va-muted'));
    if (saved) {
      content.append(element('p', `${saved.status.toUpperCase()} · Version ${saved.version} · Last saved ${new Date(saved.createdAt).toLocaleString()}`, 'va-label'));
      const labels = { missingInputs: 'Missing inputs / focused follow-up', assumptions: 'Assumptions', founderFit: 'Founder fit and recommended changes', opportunity: 'Opportunity and customer pain', units: 'Shared currency, period and geography', market: 'Bottom-up TAM / SAM / SOM', revenue: 'Conservative / base / upside revenue', financing: 'Financing and profit-sharing tradeoffs', gtm: 'GTM experiments and budgets', milestones: 'Validation, MVP, first user and first revenue', uncertainties: 'Uncertainties', recommendation: 'Verdict, token tranche and your commitments' };
      const human = key => key.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase());
      function render(value, parent) {
        if (value === null) { parent.append(element('span', 'Unknown — input needed')); return; }
        if (Array.isArray(value)) { const list = element('ul'); for (const item of value) { const li = element('li'); render(item, li); list.append(li); } parent.append(list); return; }
        if (typeof value === 'object') {
          if (value.kind && value.text) {
            parent.append(element('p', `[${value.kind}] ${value.text}`));
            value.sourceIds.forEach(sourceId => { const source = sources.find(s => s.id === sourceId); if (source) addSource(parent, source); }); return;
          }
          for (const [key, child] of Object.entries(value)) { const row = element('div', '', 'va-assessment-row'); row.append(element('strong', `${human(key)}: `)); render(child, row); parent.append(row); } return;
        }
        parent.append(document.createTextNode(String(value)));
      }
      for (const [key, title] of Object.entries(labels)) { const section = element('section', '', 'va-assessment-section'); section.append(element('h3', title)); render(saved.contentJson[key], section); content.append(section); }
    } else content.append(element('p', 'No saved assessment yet. Generate a provisional assessment, or return to chat to supply missing inputs.'));
    const feedback = element('p', '', 'va-muted'); feedback.setAttribute('role', 'status');
    const generate = button(saved ? 'Regenerate explicitly' : 'Generate assessment', async () => {
      if (activeTurn) return;
      const requestId = crypto.randomUUID(); activeTurn = { id, requestId };
      generate.disabled = true; feedback.textContent = `Generating and validating… Correlation ID: ${requestId}`;
      stage.querySelectorAll('.va-history button,.va-history select,.va-views button').forEach(el => { el.disabled = true; });
      try {
        const data = await api(`/api/venture/conversations/${encodeURIComponent(id)}/assessment`, { method: 'POST', body: JSON.stringify({ requestId }) });
        if (expanded && selectedId === id) renderAssessment(data.assessment, sources, id, content);
      } catch (error) { if (expanded) feedback.textContent = message(error); }
      finally { activeTurn = null; generate.disabled = false; stage.querySelectorAll('.va-history button,.va-history select,.va-views button').forEach(el => { el.disabled = false; }); }
    }, 'va-send');
    content.append(generate, feedback);
  }
  // Research stays out of the way: sources are remembered for citations and
  // listed only in a collapsed "N sources" line under the reply that used them.
  function addSource(source) { sourceMap.set(source.id, source); }
  function sourcesLine(sources) {
    const box = element('details', '', 'va-sources');
    box.append(element('summary', `${sources.length} source${sources.length === 1 ? '' : 's'}`));
    const list = element('ul');
    for (const source of sources) {
      let url; try { url = new URL(source.url); } catch { continue; }
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) continue;
      const link = element('a', source.title || url.hostname, 'va-source'); link.href = url.href; link.target = '_blank'; link.rel = 'noopener noreferrer';
      const li = element('li'); li.append(link, element('span', ` · ${url.hostname.replace(/^www\./, '')}`, 'va-muted')); list.append(li);
    }
    box.append(list); return box;
  }

  async function savePlanPrompt(id, content) {
    try { const { assessment } = await api(`/api/venture/conversations/${encodeURIComponent(id)}/assessment`); if (assessment || selectedId !== id) return; } catch { return; }
    const bar = element('div', '', 'va-save-plan');
    const go = button('Save plan to mission', async () => {
      if (activeTurn) return;
      const requestId = crypto.randomUUID(); activeTurn = { id, requestId };
      go.disabled = true; go.textContent = 'Saving…';
      try {
        const data = await api(`/api/venture/conversations/${encodeURIComponent(id)}/assessment`, { method: 'POST', body: JSON.stringify({ requestId }) });
        const r = data.assessment?.contentJson?.recommendation;
        bar.replaceWith(savedNotice(id, [r ? VERDICT_TEXT[r.verdict] : null, r?.founderCommitments?.length ? `${r.founderCommitments.length} to-dos` : null].filter(Boolean).join(' · ') || null));
        tell('assessment');
        content.scrollTop = content.scrollHeight;
      } catch (error) { go.disabled = false; go.textContent = 'Save plan to mission'; bar.querySelector('.va-muted')?.remove(); bar.append(element('span', message(error), 'va-muted')); }
      finally { activeTurn = null; }
    }, 'va-save-btn');
    bar.append(element('span', 'Put the verdict, missing inputs and your next steps on your mission.', ''), go);
    stage.querySelector('.va-composer')?.before(bar);
  }
  function composer(id, content, onCreated) {
    stage.querySelector('.va-composer')?.remove();
    const form = element('form', '', 'va-composer'), box = element('div', '', 'va-box');
    const input = element('textarea'); input.maxLength = 4000; input.rows = 1; input.required = true; input.setAttribute('aria-label', 'Your message');
    input.placeholder = id ? 'Reply to the analyst…' : 'Tell me about your idea…';
    // The field grows with the message, up to a limit, then scrolls.
    const fit = () => { input.style.height = 'auto'; input.style.height = `${Math.min(input.scrollHeight, 200)}px`; };
    input.value = drafts.get(id) || ''; input.oninput = () => { drafts.set(id, input.value); fit(); };
    const send = iconButton('Send', ICONS.send, 'va-send'); send.type = 'submit';
    const stopButton = iconButton('Stop', ICONS.stop, 'va-stop'); stopButton.type = 'button'; stopButton.onclick = stop; stopButton.hidden = true;
    const mic = iconButton('Dictate a message', ICONS.mic, 'va-mic'); mic.type = 'button';
    const actions = element('div', '', 'va-box-actions input-actions');
    actions.append(mic, send, stopButton);
    box.append(input, actions);
    const feedback = element('div', '', 'va-muted'); feedback.setAttribute('role', 'status');
    form.append(box, feedback); stage.append(form); fit();
    box.onclick = event => { if (event.target === box || event.target === actions) input.focus(); };
    // Dictation: the main chat's recorder, pointed at the venture endpoint.
    let dictation = null;
    // Our own empty check, not the browser's "Please fill out this field".
    form.noValidate = true;
    if (window.createDictation) {
      dictation = window.createDictation({ button: mic, input, wrapper: box, sendButton: send, onSend: () => form.requestSubmit(),
        endpoint: '/api/venture/dictation', icons: { mic: ICONS.mic, stop: ICONS.stop },
        getScope: () => `${id || 'new'}:${epoch}`,
        getContext: () => { const title = status.textContent?.trim(); return title && id ? { keywords: [title.slice(0, 80)] } : {}; } });
    } else mic.hidden = true;
    // Enter sends; Shift+Enter adds a line. Never interrupt IME composition.
    input.onkeydown = event => { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); form.requestSubmit(); } };
    form.onsubmit = async event => {
      event.preventDefault();
      // Sending while dictating finishes the recording, then sends its transcript.
      if (dictation?.active) { dictation.finishAndSend(); return; }
      if (activeTurn || !input.value.trim()) return;
      const text = input.value.trim(), requestId = crypto.randomUUID(), version = epoch;
      const created = !id;
      if (created) {
        // New chats are created on the first message, titled by it.
        send.disabled = true;
        try { id = (await api('/api/venture/conversations', { method: 'POST', body: JSON.stringify({ title: text.replace(/\s+/g, ' ').slice(0, 80) }) })).conversation.id; }
        catch (error) { send.disabled = false; feedback.textContent = message(error); return; }
        if (version !== epoch) return;
        selectedId = id; onCreated?.(id, text); tell('created');
      }
      activeTurn = { id, requestId }; streamController = new AbortController();
      drafts.delete(id); input.value = ''; fit(); input.disabled = true; send.disabled = true; send.hidden = true; mic.disabled = true; stopButton.hidden = false;
      stage.querySelectorAll('.va-history button,.va-history select,.va-views button').forEach(el => { el.disabled = true; });
      const user = element('div', text, 'va-message user'), answer = element('div', '', 'va-message va-pending'); content.append(user, answer);
      const typing = element('span', '', 'va-typing'); typing.append(element('i'), element('i'), element('i'), element('span', '', 'va-typing-text')); answer.append(typing);
      const turnSources = [];
      let answerText = '', frame = 0;
      const paint = () => { frame = 0; answer.classList.remove('va-pending'); markdown(answer, answerText); content.scrollTop = content.scrollHeight; };
      say(feedback, 'Thinking…');
      let finished = false, failed = false, saving = 0;
      // The plan save after a reply can take a minute or two: count the time so it never looks frozen.
      const stopSaving = () => { clearInterval(saving); saving = 0; };
      try {
        const response = await fetch(`/api/venture/conversations/${encodeURIComponent(id)}/stream`, { method: 'POST', credentials: 'same-origin', signal: streamController.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requestId, content: text }) });
        if (!response.ok) {
          const error = await response.json(); throw Object.assign(new Error(error.error), { requestId: error.requestId });
        }
        const reader = response.body.getReader(), decoder = new TextDecoder(); let pending = '';
        while (true) {
          const chunk = await reader.read(); if (chunk.done) break;
          pending += decoder.decode(chunk.value, { stream: true });
          const lines = pending.split('\n'); pending = lines.pop();
          for (const line of lines) {
            if (!line || version !== epoch) continue;
            const event = JSON.parse(line);
            if (event.type === 'text') { answerText += event.text; frame ||= requestAnimationFrame(paint); }
            if (['assessment', 'error', 'done'].includes(event.type) || (event.type === 'progress' && !/^Saving your plan/.test(event.message))) stopSaving();
            if (event.type === 'assessment') { tell('assessment'); content.append(savedNotice(id, [event.verdict ? VERDICT_TEXT[event.verdict] : null, event.commitments ? `${event.commitments} to-do${event.commitments === 1 ? '' : 's'}` : null].filter(Boolean).join(' · ') || null)); stage.querySelector('.va-save-plan')?.remove(); say(feedback, ''); }
            if (event.type === 'progress') { if (/^Searching|^Reading/.test(event.message)) typing.querySelector('.va-typing-text').textContent = turnSources.length ? `Researching · ${turnSources.length} sources` : 'Researching'; else if (/^Saving your plan/.test(event.message)) { const started = Date.now(), tick = () => { const s = Math.round((Date.now() - started) / 1000); say(feedback, `${event.message} ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`); }; stopSaving(); tick(); saving = setInterval(tick, 1000); } else say(feedback, event.message); }
            if (event.type === 'source') { addSource(event.source); turnSources.push(event.source); typing.querySelector('.va-typing-text').textContent = `Researching · ${turnSources.length} sources`; }
            if (event.type === 'error') { failed = true; say(feedback, event.message, requestId); }
            if (event.type === 'done') { finished = true; tell('turn'); if (event.status === 'completed') say(feedback, ''); }
          }
          content.scrollTop = content.scrollHeight;
        }
        if (!finished) throw Object.assign(new Error('Stream interrupted. Reload saved history before retrying.'), { requestId });
      } catch (error) {
        failed = true;
        if (version === epoch) say(feedback, error.name === 'AbortError' ? 'Stopped. Anything already written is saved.' : error.message, error.requestId || requestId);
      } finally {
        stopSaving();
        activeTurn = null; streamController = null;
        if (frame) cancelAnimationFrame(frame);
        if (answerText) paint(); else answer.remove();
        if (turnSources.length && answer.isConnected) answer.after(sourcesLine(turnSources));
        if (version === epoch && created) {
          stage.querySelectorAll('.va-history button,.va-history select').forEach(el => { el.disabled = false; });
          const outcome = [...feedback.childNodes].map(node => node.cloneNode(true));
          await loadConversation(id, content).catch(failure);
          stage.querySelector('.va-composer [role="status"]')?.replaceChildren(...outcome);
          return;
        }
        if (version === epoch) {
          input.disabled = false; send.disabled = false; send.hidden = false; mic.disabled = false; stopButton.hidden = true; input.focus();
          stage.querySelectorAll('.va-history button,.va-history select,.va-views button').forEach(el => { el.disabled = false; });
          if (failed) feedback.append(button('Try again', () => { input.value = text; form.requestSubmit(); }));
        }
      }
    };
  }
  function failure(error) {
    if (error.name === 'AbortError') return;
    if (error.status === 401 || error.status === 403) return authView(error);
    stage.replaceChildren(element('p', message(error), 'va-error'), button('Retry', () => ready()));
  }
  async function conversations() {
    const version = epoch;
    const data = await api('/api/venture/conversations');
    if (version !== epoch || !expanded) return;
    stage.replaceChildren(); status.textContent = 'Saved to your account · reviewed by LFG for funding';
    // No conversation picker: this page holds one venture at a time, and the
    // dashboard is where ventures are listed and opened.
    const content = element('div', '', 'va-content'); content.setAttribute('role', 'log');
    function newChat() {
      if (activeTurn) return;
      selectedId = null; loadEpoch++;
      history.replaceState(null, '', pageMode ? chatPage() : `${location.pathname}?chat=open`);
      stage.querySelector('.va-views')?.remove();
      content.setAttribute('role', 'log');
      showDashboard(null); status.textContent = 'New venture · saved to your account';
      if (ventureLimit && !ventureLimit.canCreate) {
        // At the venture limit: explain instead of offering a chat that can't be saved.
        stage.querySelector('.va-composer')?.remove();
        const note = element('div', '', 'va-notice va-limit');
        const dash = element('a', 'Open your mission', 'va-source'); dash.href = missionPage(); if (embedded) dash.target = '_top';
        note.append(element('span', `You can have ${ventureLimit.max} active venture${ventureLimit.max === 1 ? '' : 's'} at a time. Open it from your mission, or archive it in the classic view to start another.`), dash);
        content.replaceChildren(element('div', 'NEW CONVERSATION', 'va-label'), note);
        return;
      }
      content.replaceChildren(element('div', 'NEW CONVERSATION', 'va-label'), element('p', 'Welcome. Tell me what you’re thinking of building, who it would help, and what you bring to it. A rough idea is enough to begin.', 'va-message'));
      composer(null, content, (id, text) => { showDashboard(id); status.textContent = text.slice(0, 80); });
      const input = stage.querySelector('.va-composer textarea');
      // An idea typed on the landing page before sign-in opens the conversation.
      const idea = takeIdea();
      if (idea && input) { input.value = idea; input.closest('form').requestSubmit(); } else input?.focus();
    }
    showDashboard(requested || selectedId);
    stage.append(content);
    // Open the requested venture; at the venture limit resume the latest one;
    // otherwise start a fresh chat.
    const atLimit = ventureLimit && !ventureLimit.canCreate;
    const id = [requested, selectedId, atLimit ? data.conversations[0]?.id : null].find(candidate => candidate && data.conversations.some(item => item.id === candidate));
    requested = null;
    if (id) await loadConversation(id, content);
    else newChat();
  }
  async function ready() {
    cancel(); controller = new AbortController(); const version = epoch;
    stage.replaceChildren(element('p', 'Checking private session…', 'va-content'));
    try {
      const readiness = await api('/api/venture/session');
      ventureLimit = readiness.ventureLimit ?? null;
      if (version === epoch && expanded) {
        // Signed in on the landing page: continue on the analyst's own page.
        if (!pageMode) { location.assign(chatPage(requested)); return; }
        await conversations();
        if (!readiness.streamingAvailable) stage.querySelector('.va-content')?.prepend(element('p', `AI is unavailable: the operator must configure ${readiness.requiredProviderKey || 'platform provider credentials'}. Saved history remains readable.`, 'va-muted'));
      }
    }
    catch (error) { if (version === epoch && expanded) {
      if (error.status === 401 || error.code === 'GOOGLE_LINK_REQUIRED') authView(); else failure(error);
    } }
  }
  function open(error) {
    if (!expanded) returnFocus = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : cta;
    expanded = true;
    if (!pageMode) {
      grid.classList.add('expanded'); close.hidden = false; cta.setAttribute('aria-expanded', 'true');
      history.replaceState(null, '', `${location.pathname}?chat=open`);
    }
    stage.replaceChildren(); modal(); if (!pageMode) panel.focus();
    if (error) authView(error); else ready();
  }
  const signInFailed = query.get('auth') === 'failed' ? Object.assign(new Error('Google sign-in wasn’t completed. Retry; if you already have an LFG account, sign in to it first, then connect Google.'), { requestId: query.get('requestId') }) : null;
  if (pageMode) { open(signInFailed); return; }
  cta.onclick = () => open(); close.onclick = collapse; narrow.addEventListener('change', modal);
  document.addEventListener('keydown', event => {
    if (!expanded) return;
    if (event.key === 'Escape') { event.preventDefault(); collapse(); }
    if (event.key === 'Tab' && narrow.matches) {
      const all = [...panel.querySelectorAll('button:not(:disabled),select,a[href],input,textarea,[tabindex="0"]')].filter(el => !el.hidden);
      const first = all[0], last = all.at(-1);
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel)) { event.preventDefault(); first?.focus(); }
    }
  });
  sample();
  if (query.get('chat') === 'open') open(signInFailed);
})();
