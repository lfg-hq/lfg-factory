// Mission view: the founder dashboard as a game. One venture is one mission.
//  - a seven-stage map shows where the venture stands and what clears next;
//  - one banner says whose move it is (the founder's or LFG's) and what to do;
//  - to-dos are quests, tokens are fuel, real milestones are trophies and XP.
// Everything is worked out from the same /api/venture data the classic
// dashboard reads. XP, levels and trophies are derived here and stored nowhere,
// so they can never disagree with the venture's real state. Signing the deal,
// the full assessment and reviewer tools stay on the classic dashboard.
// Server content is rendered with textContent only.
(() => {
  'use strict';
  const root = document.getElementById('vg');
  let selected = new URLSearchParams(location.search).get('v');
  let ventures = [], limit = null, data = null, focus = null, logOpen = false, trophyNote = null;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- tiny DOM helpers ---------------------------------------------------
  const el = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined && text !== null && text !== '') node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const h = (tag, className, ...children) => { const node = el(tag, '', className); node.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false && c !== '')); return node; };
  const btn = (text, action, className = 'vd-btn') => { const b = el('button', text, className); b.type = 'button'; b.onclick = action; return b; };
  const link = (text, href, className = 'vd-btn') => { const a = el('a', text, className); a.href = href; return a; };
  const SVG = 'http://www.w3.org/2000/svg';
  // Static icon paths (never server data), drawn as 24px stroke icons.
  const ICONS = {
    rocket: '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
    flag: '<path d="M4 22V4a1 1 0 0 1 1-1h13l-2 5 2 5H5"/>',
    pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
    coin: '<circle cx="12" cy="12" r="9"/><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .9-3 2.2 0 3 6 1.3 6 4.3 0 1.3-1.3 2.2-3 2.2-1.5 0-2.7-.6-3.2-1.7M12 6v2m0 8v2"/>',
    fuel: '<path d="M3 22V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v17M3 22h12M6 8h6M15 11h2a2 2 0 0 1 2 2v4a1.5 1.5 0 0 0 3 0V9l-3-3"/>',
    trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
    star: '<path d="m12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.9l-5.4 2.9 1.1-6.1L3.2 9.4l6.1-.8z"/>',
    bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>',
    box: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
    chart: '<path d="M3 3v18h18"/><path d="m7 15 4-5 3 3 5-7"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.2L3 16M3 21v-5h5"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    bot: '<rect x="4" y="7" width="16" height="14" rx="4"/><path d="M12 3v4M9 12v2m6-2v2M9 17h6M1 12v4m22-4v4"/>',
    alert: '<path d="M12 9v4m0 4h.01M10.3 3.9 2.5 17.5a2 2 0 0 0 1.7 3h15.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    scroll: '<path d="M8 21h10a2 2 0 0 0 2-2v-1H10v1a2 2 0 0 1-4 0V5a2 2 0 0 0-2-2h11a2 2 0 0 1 2 2v9"/><path d="M4 3a2 2 0 0 0-2 2v2h4M10 8h5M10 12h5"/>',
  };
  function icon(name, size = 18) {
    const s = document.createElementNS(SVG, 'svg');
    for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
    s.innerHTML = ICONS[name] || ICONS.star;
    return s;
  }

  // ---- formatting ---------------------------------------------------------
  const compact = n => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
  const num = n => new Intl.NumberFormat('en').format(n);
  const tok = n => `${compact(n)} tokens`;
  const usd = n => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
  const shortDate = d => d ? new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
  const metricValue = (name, v) => name === 'revenue_usd' ? usd(v) : name === 'conversion_rate' ? `${v}%` : compact(v);
  const WORK = { landing_page: 'Landing page', content_strategy: 'Content strategy', mvp: 'MVP', product_feature: 'Product feature', integration: 'Integration', support_tooling: 'Support tooling', security: 'Security', maintenance: 'Maintenance', marketing: 'Marketing', sales: 'Sales', analytics: 'Analytics', operations: 'Operations' };
  const VERDICT = { fund: 'Fund', needs_more_info: 'Needs more info', decline: 'Decline', prohibited: 'Prohibited' };

  // ---- the rules of the game ----------------------------------------------
  // XP comes only from things that really happened to the venture.
  const XP = { assessed: 100, fund: 150, approved: 250, signed: 300, shipped: 100, quest: 50, revenue: 300, k1: 500, k10: 1000 };
  const LEVELS = [[0, 'Dreamer'], [100, 'Pitcher'], [300, 'Contender'], [600, 'Backed'], [1000, 'Builder'], [1500, 'Shipper'], [2200, 'Earner'], [3200, 'Operator'], [4500, 'Scaler'], [6500, 'Trailblazer']];
  const STAGES = [
    { key: 'pitch', name: 'Pitch', icon: 'chat', what: 'Talk your idea through with the analyst, then save your plan.', clears: 'your assessment is saved', reward: `+${XP.assessed} XP` },
    { key: 'verdict', name: 'Analyst verdict', icon: 'doc', what: 'The analyst sizes the market, your edge and a first tranche, then gives a verdict.', clears: 'the analyst recommends funding', reward: `+${XP.fund} XP` },
    { key: 'greenlight', name: 'Green light', icon: 'flag', what: 'A person on LFG’s venture team reads the assessment and makes the funding call.', clears: 'LFG approves a tranche of tokens', reward: `+${XP.approved} XP` },
    { key: 'deal', name: 'Deal', icon: 'pen', what: 'LFG proposes terms. Sign them or ask to change them. Nothing is built before both sides sign.', clears: 'you and LFG have both signed', reward: `+${XP.signed} XP` },
    { key: 'build', name: 'Build', icon: 'wrench', what: 'LFG’s agents build what the tranche pays for while you work your quests.', clears: 'every item in the tranche has shipped', reward: `+${XP.shipped} XP per item` },
    { key: 'revenue', name: 'First revenue', icon: 'coin', what: 'The product is live. The goal now is a first paying customer.', clears: 'the venture records its first revenue', reward: `+${XP.revenue} XP` },
    { key: 'next', name: 'Next tranche', icon: 'fuel', what: 'Results unlock more tokens. LFG checks in, and strong numbers refill the tank.', clears: 'LFG approves another tranche', reward: 'More fuel' },
  ];

  // What is true about a venture, from the list item (v) or the richer overview (d).
  function facts(v, d) {
    const r = d?.assessment?.contentJson?.recommendation;
    const dealActive = d ? d.agreements.current?.status === 'active' : v.deal?.status === 'active';
    const decision = d ? d.decision?.decision : v.decision?.decision;
    const progress = (d || v).progress;
    return {
      assessed: d ? Boolean(d.assessment) : Boolean(v.assessment),
      verdict: d ? (r?.verdict ?? null) : (v.assessment?.verdict ?? null),
      approved: decision === 'approved' || dealActive,
      dealActive,
      shipped: progress.shipped, total: progress.total,
      revenue: d ? (d.metrics.filter(m => m.name === 'revenue_usd').at(-1)?.value ?? 0) : (v.revenueUsd || 0),
      tranches: d ? d.decisions.filter(x => x.decision === 'approved').length : (v.tokensApproved > 0 ? 1 : 0),
      questsDone: d ? d.tasks.filter(t => t.done).length : v.tasks.done,
    };
  }
  const clearedFlags = f => [f.assessed || f.approved, f.verdict === 'fund' || f.approved, f.approved, f.dealActive, f.total > 0 && f.shipped >= f.total, f.revenue > 0, f.tranches > 1];
  const currentStage = flags => { const i = flags.indexOf(false); return i === -1 ? STAGES.length : i; };
  function xpParts(f) {
    return [
      f.assessed && ['Assessment saved', XP.assessed],
      (f.verdict === 'fund') && ['Analyst recommends funding', XP.fund],
      f.approved && ['Green light from LFG', XP.approved],
      f.dealActive && ['Deal signed', XP.signed],
      f.shipped > 0 && [`Work shipped × ${f.shipped}`, XP.shipped * f.shipped],
      f.questsDone > 0 && [`Quests done × ${f.questsDone}`, XP.quest * f.questsDone],
      f.revenue > 0 && ['First revenue', XP.revenue],
      f.revenue >= 1000 && ['$1K month', XP.k1],
      f.revenue >= 10000 && ['$10K month', XP.k10],
    ].filter(Boolean);
  }
  const xpOf = f => xpParts(f).reduce((sum, p) => sum + p[1], 0);
  const totalXp = () => ventures.reduce((sum, v) => sum + xpOf(facts(v)), 0);
  function levelFor(xp) {
    let i = 0;
    while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1][0]) i++;
    const next = LEVELS[i + 1];
    return { n: i + 1, name: LEVELS[i][1], floor: LEVELS[i][0], next: next ? next[0] : null, nextName: next ? next[1] : null };
  }

  function trophiesFor(d, f) {
    const latest = name => d.metrics.filter(m => m.name === name).at(-1)?.value ?? 0;
    const quests = d.tasks.length;
    // decisions arrive newest first: a comeback is an approval with a "not yet" behind it.
    const firstApproval = d.decisions.findIndex(x => x.decision === 'approved');
    const comeback = firstApproval !== -1 && d.decisions.slice(firstApproval + 1).some(x => x.decision !== 'approved');
    return [
      ['spark', 'First pitch', 'bolt', true, 'Start a venture.'],
      ['record', 'On the record', 'doc', f.assessed, 'Save your first assessment.'],
      ['fund', 'Analyst says fund', 'star', f.verdict === 'fund', 'Get a fund verdict from the analyst.'],
      ['green', 'Green light', 'flag', f.approved, 'LFG approves a tranche.'],
      ['signed', 'Signed', 'pen', f.dealActive, 'Both sides sign the agreement.'],
      ['word', 'Kept your word', 'check', f.questsDone > 0, 'Finish your first quest.'],
      ['sweep', 'Clean sweep', 'target', quests > 0 && f.questsDone >= quests, 'Finish every quest in the assessment.'],
      ['ship', 'First ship', 'box', f.shipped > 0, 'LFG ships the first piece of work.'],
      ['tranche', 'Tranche shipped', 'wrench', f.total > 0 && f.shipped >= f.total, 'Everything in the tranche ships.'],
      ['signup', 'First sign-up', 'users', latest('signups') > 0 || latest('waitlist') > 0, 'Someone signs up or joins the waitlist.'],
      ['customer', 'First customer', 'users', latest('paying_customers') > 0, 'Someone pays.'],
      ['dollar', 'First dollar', 'coin', f.revenue > 0, 'Record the first revenue.'],
      ['k1', '$1K month', 'chart', f.revenue >= 1000, 'Reach $1,000 in monthly revenue.'],
      ['k10', '$10K month', 'chart', f.revenue >= 10000, 'Reach $10,000 in monthly revenue.'],
      ['comeback', 'Not yet is not no', 'refresh', comeback, 'Turn a “not yet” from LFG into a green light.'],
      ['refuel', 'Refuelled', 'fuel', f.tranches > 1, 'Results unlock a second tranche.'],
    ].map(([id, name, glyph, earned, hint]) => ({ id, name, glyph, earned: Boolean(earned), hint }));
  }

  // Whose move it is, and the one thing to do about it.
  function moveFor(d, f, cur) {
    const id = encodeURIComponent(d.conversation.id);
    const chat = `/venture/chat?c=${id}`, classic = `/venture/dashboard?v=${id}`, deal = `${classic}&deal=1`;
    const a = d.assessment?.contentJson, r = a?.recommendation, ag = d.agreements.current, dec = d.decision;
    // A decision on an older assessment no longer blocks: LFG looks at the new one.
    const stale = dec && d.assessment && dec.assessmentVersion !== null && dec.assessmentVersion < d.assessment.version;
    const ruling = stale ? null : dec?.decision;
    const readIt = ['Read the assessment', classic];
    if (d.conversation.archivedAt) return { who: 'none', title: 'This mission is archived', text: 'It is out of your active list. Restore it from the classic view to pick it back up.', action: ['Open classic view', classic] };
    if (ruling === 'prohibited' || (!ruling && f.verdict === 'prohibited')) return { who: 'none', title: 'This idea cannot be funded', text: dec?.founderNote || r?.summary || 'It falls under what LFG does not fund.', hint: 'You can archive it from the classic view and start a different venture.', more: readIt };
    switch (STAGES[cur]?.key) {
      case 'pitch':
        return { who: 'you', title: 'Pitch your idea to the analyst', text: 'Tell the analyst what you are building, who it is for and what you bring. When it has enough, press “Save plan to dashboard” in the chat. That writes your assessment and clears this stage.', action: ['Continue with the analyst', chat] };
      case 'verdict':
      case 'greenlight':
        if (!r) return { who: 'you', title: 'Save a fresh assessment', text: 'This assessment was written before verdicts existed. Save a new one from the chat to get a verdict and a token tranche.', action: ['Open the chat', chat] };
        if (ruling === 'needs_more_info') return { who: 'you', title: 'LFG needs more before it can fund this', text: dec.founderNote ? `LFG says: “${dec.founderNote}”` : 'Answer the open questions with the analyst, then save a new assessment.', list: a.missingInputs, listTitle: 'Still missing', action: ['Answer in chat', chat], more: readIt };
        if (ruling === 'declined') return { who: 'you', title: 'Not yet is not no', text: `${dec.founderNote ? `LFG passed on this version: “${dec.founderNote}”` : 'LFG passed on this version.'} Rework the idea with the analyst and save a new assessment to go again.`, action: ['Rework it with the analyst', chat], more: readIt };
        if (f.verdict === 'needs_more_info') return { who: 'you', title: 'The analyst needs more before it can recommend funding', text: r.summary, list: a.missingInputs, listTitle: 'Fill these gaps', action: ['Answer in chat', chat], more: readIt, hint: 'When the gaps are filled, save a new assessment from the chat.' };
        if (f.verdict === 'decline') return { who: 'you', title: 'Not yet is not no', text: `${r.summary} Rework the idea with the analyst and save a new assessment to go again.`, action: ['Rework it with the analyst', chat], more: readIt };
        return { who: 'lfg', title: 'LFG is reviewing your assessment', text: `The analyst recommends a first tranche of ${tok(r.tokenTranche.totalTokens)}. A person on LFG’s venture team makes the call, and the answer shows up here.`, more: readIt };
      case 'deal':
        if (!ag) return { who: 'lfg', title: 'LFG is preparing your agreement', text: `LFG approved ${tok(d.progress.tokensApproved)}. The terms will appear here to read and sign.` };
        if (ag.status === 'changes_requested') return { who: 'lfg', title: 'LFG is looking at the changes you asked for', text: 'You will get revised terms to sign, or a reply that keeps the current ones.', more: ['Open the deal', deal] };
        if (!ag.founderSignedAt) return { who: 'you', title: 'Read and sign your agreement', text: `LFG approved ${tok(ag.tokensCommitted)}. The deal: ${ag.summary}. Nothing is built until both sides sign.`, action: ['Read and sign', deal], hint: 'Want different terms? You can ask to renegotiate on the same page.' };
        return { who: 'lfg', title: 'You signed. LFG signs next', text: 'Someone from LFG’s team verifies the details and countersigns. The tokens are released when both signatures are in.', more: ['Open the deal', deal] };
      case 'build': {
        if (!f.total) return { who: 'lfg', title: 'LFG is lining up the build', text: 'The agreement is signed. The work for this tranche will show up in the crew panel.' };
        const building = d.workItems.filter(w => w.status === 'in_progress').length, blocked = d.workItems.filter(w => w.status === 'blocked').length;
        const status = `${f.shipped} of ${f.total} shipped${building ? `, ${building} in progress` : ''}${blocked ? `, ${blocked} blocked` : ''}`;
        const quest = d.tasks.find(t => !t.done);
        if (quest) return { who: 'you', title: `Next quest: ${quest.action}`, text: `LFG’s agents are building (${status}). Your quests are the part only you can do.`, hint: quest.successSignal ? `Done when: ${quest.successSignal}` : null, action: ['Get help from the analyst', chat], more: ['Go to quests', '#vg-quests'] };
        return { who: 'lfg', title: 'LFG’s agents are building', text: `${status}. You will see each piece land in the crew panel and the flight log.`, more: ['Talk to the analyst', chat] };
      }
      case 'revenue':
        return { who: 'you', title: 'Land the first paying customer', text: 'Everything in this tranche has shipped. This stage clears on the first revenue reading.', action: ['Plan the push with the analyst', chat] };
      case 'next':
        return { who: 'lfg', title: 'Results unlock the next tranche', text: `Monthly revenue is at ${usd(f.revenue)}. LFG reviews results${r?.checkInWeeks ? ` every ${r.checkInWeeks} weeks` : ''} and decides whether to release more tokens.`, more: ['Plan the next tranche with the analyst', chat] };
      default:
        return { who: 'lfg', title: `Tranche ${f.tranches} is in play`, text: 'More fuel is approved. New work shows up in the crew panel as LFG plans it.', more: ['Talk to the analyst', chat] };
    }
  }

  // ---- data ---------------------------------------------------------------
  async function api(path, options = {}) {
    const response = await fetch(path, { ...options, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', ...options.headers } });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(body.error || 'Request failed. Please retry.'), { status: response.status, code: body.code, requestId: body.requestId });
    return body;
  }
  const errorText = e => `${e.message}${e.requestId ? ` (ref ${String(e.requestId).slice(0, 8)})` : ''}`;
  const url = id => `${location.pathname}${id ? `?v=${encodeURIComponent(id)}` : ''}`;

  function showViewer(viewer) {
    const user = document.getElementById('vd-user'), out = document.getElementById('vd-signout');
    if (!viewer) return;
    user.textContent = viewer.name || viewer.email; user.title = viewer.email; user.hidden = false; out.hidden = false;
    out.onclick = async () => {
      out.disabled = true;
      try { await fetch('/api/auth/sign-out', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' }); } catch { /* still leave */ }
      location.assign('/venture');
    };
  }
  async function refreshList() {
    const list = await api('/api/venture/dashboard');
    ventures = list.ventures; limit = list.ventureLimit; showViewer(list.viewer);
  }
  async function load() {
    root.replaceChildren(el('p', 'Loading your mission…', 'vg-loading'));
    try {
      await refreshList();
      if (!selected) selected = ventures.find(v => !v.archivedAt)?.id ?? null;
      await open(selected);
    } catch (error) {
      // Signed-out visitors sign in on the analyst page, then come straight back here.
      if (error.status === 401 || error.code === 'GOOGLE_LINK_REQUIRED') { location.replace('/venture/chat?next=mission'); return; }
      fail(error, load);
    }
  }
  const fail = (error, retry) => root.replaceChildren(h('div', 'vg-state', el('p', errorText(error), 'vd-error'), btn('Retry', retry), selected ? btn('Back to your missions', () => go(null)) : null));
  async function open(id) {
    selected = id; data = null; focus = null; logOpen = false; trophyNote = null;
    if (id) {
      try { data = await api(`/api/venture/conversations/${encodeURIComponent(id)}/overview`); }
      catch (error) { if (id === selected) fail(error, () => open(id)); return; }
      if (id !== selected) return;
    }
    paint(); celebrate();
  }
  function go(id) {
    if (!id) id = ventures.find(v => !v.archivedAt)?.id ?? null;
    history.pushState(null, '', url(id));
    root.classList.add('vg-switching');
    open(id).finally(() => root.classList.remove('vg-switching'));
    window.scrollTo(0, 0);
  }
  addEventListener('popstate', () => open(new URLSearchParams(location.search).get('v') || (ventures.find(v => !v.archivedAt)?.id ?? null)));

  // ---- juice: toasts, floating XP, confetti, stage cleared ------------------
  function toast(kicker, text, glyph = 'trophy') {
    const box = document.getElementById('vg-toasts');
    const t = h('div', 'vg-toast', h('span', 'vg-toast-icon', icon(glyph, 20)), h('div', '', el('span', kicker, 'vg-kicker'), el('strong', text)));
    box.append(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 400); }, 5200);
  }
  function floatXp(anchor, text) {
    if (reduced || !anchor) return;
    const r = anchor.getBoundingClientRect(), f = el('span', text, 'vg-float');
    f.style.left = `${r.left + r.width / 2}px`; f.style.top = `${r.top}px`;
    document.body.append(f); setTimeout(() => f.remove(), 1300);
  }
  function confetti() {
    if (reduced) return;
    const colors = ['#fbbf24', '#818cf8', '#34d399', '#f472b6', '#60a5fa', '#ffffff'], box = el('div', '', 'vg-confetti');
    for (let i = 0; i < 80; i++) {
      const p = el('i');
      p.style.cssText = `left:${Math.random() * 100}%;background:${colors[i % colors.length]};animation-delay:${Math.random() * 0.5}s;animation-duration:${1.8 + Math.random() * 1.4}s;--spin:${Math.round(Math.random() * 720 - 360)}deg`;
      box.append(p);
    }
    document.body.append(box); setTimeout(() => box.remove(), 4000);
  }
  function stageCleared(stages, next, trophies) {
    const dialog = el('dialog', '', 'vd-dialog vg-cleared');
    dialog.append(h('div', 'vg-cleared-body',
      h('span', 'vg-cleared-badge', icon('check', 34)),
      el('span', stages.length > 1 ? `${stages.length} stages cleared` : 'Stage cleared', 'vg-kicker'),
      el('h2', stages.map(s => s.name).join(' · ')),
      h('div', 'vg-cleared-rewards', ...stages.filter(s => s.reward.startsWith('+')).map(s => el('span', s.reward, 'vg-xp'))),
      trophies.length ? h('div', 'vg-cleared-trophies', ...trophies.map(t => h('span', 'vg-chip', icon(t.glyph, 14), el('span', t.name)))) : null,
      el('p', next ? `Next up: ${next.name}. ${next.what}` : 'Every stage on the map is cleared.', 'vg-muted'),
      btn('Keep going', () => dialog.close(), 'vd-btn primary')));
    dialog.addEventListener('close', () => dialog.remove());
    document.body.append(dialog); dialog.showModal(); confetti();
  }
  // Compare with what this browser last saw, so new progress gets its moment.
  function celebrate() {
    if (!data || !data.isOwner) return;
    const f = facts(null, data), cur = currentStage(clearedFlags(f)), trophies = trophiesFor(data, f), level = levelFor(totalXp());
    let seen = {};
    try { seen = JSON.parse(localStorage.getItem('vg-seen') || '{}') || {}; } catch { /* first visit */ }
    const id = data.conversation.id, before = seen[id], levelBefore = seen._level;
    seen[id] = { cleared: cur, trophies: trophies.filter(t => t.earned).map(t => t.id) }; seen._level = level.n;
    try { localStorage.setItem('vg-seen', JSON.stringify(seen)); } catch { /* private mode */ }
    if (typeof levelBefore === 'number' && level.n > levelBefore) toast(`Level ${level.n}`, `You are now a ${level.name}`, 'star');
    if (!before) return;
    const fresh = trophies.filter(t => t.earned && !(before.trophies || []).includes(t.id));
    if (cur > before.cleared) stageCleared(STAGES.slice(before.cleared, cur), STAGES[cur], fresh);
    else fresh.forEach(t => toast('Trophy unlocked', t.name, t.glyph));
  }

  // ---- dialogs ------------------------------------------------------------
  function modal(...children) {
    const dialog = el('dialog', '', 'vd-dialog');
    dialog.append(h('div', 'vd-new', ...children));
    dialog.addEventListener('close', () => dialog.remove());
    dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
    // Opening focuses the first button, which can sit below the fold: start at the top.
    document.body.append(dialog); dialog.showModal(); dialog.scrollTop = 0;
    return dialog;
  }
  function newVentureDialog() {
    if (limit && !limit.canCreate) { const d = modal(el('h2', 'One mission at a time'), el('p', `You can have ${limit.max} active venture${limit.max === 1 ? '' : 's'} at a time. Archive one from the classic view to start another.`, 'vd-muted'), h('div', 'vd-new-actions', btn('OK', () => d.close(), 'vd-btn primary'))); return; }
    const form = el('form', '', 'vg-new');
    const input = el('textarea'); input.rows = 5; input.maxLength = 4000; input.required = true;
    input.placeholder = 'e.g. I run a 3-person plumbing business and lose jobs because I can’t answer calls on site…';
    input.setAttribute('aria-label', 'Describe a new venture');
    const feedback = el('p', '', 'vd-muted'); feedback.setAttribute('role', 'status');
    const start = el('button', 'Start the mission', 'vd-btn primary'); start.type = 'submit';
    const dialog = modal(form);
    form.append(el('h2', 'Start a new venture'), el('p', 'Describe the idea, who it helps and what you bring to it. The analyst picks it up from here.', 'vd-muted'), input, h('div', 'vd-new-actions', btn('Cancel', () => dialog.close()), start), feedback);
    input.onkeydown = e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); form.requestSubmit(); } };
    form.onsubmit = async e => {
      e.preventDefault(); const text = input.value.trim(); if (!text) return;
      start.disabled = true; feedback.textContent = 'Fuelling up…';
      try {
        const { conversation } = await api('/api/venture/conversations', { method: 'POST', body: JSON.stringify({ title: text.replace(/\s+/g, ' ').slice(0, 80) }) });
        // The chat page sends this once as the first message, then forgets it.
        try { sessionStorage.setItem(`va-pending:${conversation.id}`, text); } catch { /* storage unavailable: founder retypes */ }
        location.assign(`/venture/chat?c=${encodeURIComponent(conversation.id)}`);
      } catch (error) { start.disabled = false; feedback.textContent = errorText(error); }
    };
    input.focus();
  }
  function xpDialog() {
    const xp = totalXp(), level = levelFor(xp), earned = new Map();
    for (const v of ventures) for (const [label, points] of xpParts(facts(v))) { const key = label.replace(/ × \d+$/, ''); earned.set(key, (earned.get(key) || 0) + points); }
    const row = (label, points) => h('li', '', el('span', label), el('span', `+${num(points)} XP`, 'vg-xp'));
    const rules = [['Save an assessment', XP.assessed], ['Analyst recommends funding', XP.fund], ['Green light from LFG', XP.approved], ['Sign the deal', XP.signed], ['Each piece of work shipped', XP.shipped], ['Each quest you finish', XP.quest], ['First revenue', XP.revenue], ['$1K month', XP.k1], ['$10K month', XP.k10]];
    const dialog = modal(
      el('span', `Level ${level.n}`, 'vg-kicker'), el('h2', level.name),
      el('p', level.next === null ? `${num(xp)} XP. Top level reached.` : `${num(xp)} XP. ${num(level.next - xp)} more to reach ${level.nextName}.`, 'vd-muted'),
      h('div', 'vg-ladder', ...LEVELS.map(([floor, name], i) => h('span', `vg-rung${i + 1 === level.n ? ' now' : i + 1 < level.n ? ' done' : ''}`, el('b', String(i + 1)), el('span', name), el('small', num(floor))))),
      earned.size ? el('h3', 'Where your XP came from', 'vg-sub-h') : null,
      earned.size ? h('ul', 'vg-xp-list', ...[...earned].map(([label, points]) => row(label, points))) : null,
      el('h3', 'How to earn XP', 'vg-sub-h'),
      h('ul', 'vg-xp-list rules', ...rules.map(([label, points]) => row(label, points))),
      el('p', 'XP is worked out from what really happened to your ventures. It does not change your agreement or your funding.', 'vd-sub'),
      h('div', 'vd-new-actions', btn('Close', () => dialog.close(), 'vd-btn primary')));
  }

  // ---- HUD ----------------------------------------------------------------
  function hud() {
    const chip = document.getElementById('vg-level'), xp = totalXp(), level = levelFor(xp);
    const pct = level.next === null ? 100 : Math.round(100 * (xp - level.floor) / (level.next - level.floor));
    const bar = el('span'); bar.style.width = `${pct}%`;
    chip.replaceChildren(el('span', `LV ${level.n}`, 'vg-level-n'), h('span', 'vg-level-text', el('strong', level.name), h('span', 'vg-level-track', bar)), el('span', `${num(xp)} XP`, 'vg-level-xp'));
    chip.title = level.next === null ? 'Top level reached' : `${num(level.next - xp)} XP to ${level.nextName}`;
    chip.hidden = false; chip.onclick = xpDialog;
    document.getElementById('vg-classic').href = `/venture/dashboard${selected ? `?v=${encodeURIComponent(selected)}` : ''}`;
  }

  // ---- the map ------------------------------------------------------------
  // One cubic curve from the pad (bottom left) to orbit (top right), in a 0–100 box.
  const CURVE = [[7, 74], [36, 80], [56, 34], [93, 28]];
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  function pointAt(t) { const [p0, p1, p2, p3] = CURVE, a = lerp(p0, p1, t), b = lerp(p1, p2, t), c = lerp(p2, p3, t); return lerp(lerp(a, b, t), lerp(b, c, t), t); }
  function curveUpTo(t) { const [p0, p1, p2] = CURVE, a = lerp(p0, p1, t), b = lerp(p1, p2, t), c = lerp(p2, CURVE[3], t), d = lerp(a, b, t), e = lerp(b, c, t); return `M${p0} C${a} ${d} ${lerp(d, e, t)}`; }
  function map(flags, cur) {
    const last = STAGES.length - 1, at = i => pointAt(i / last), shipAt = at(Math.min(cur, last));
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('class', 'vg-path'); svg.setAttribute('aria-hidden', 'true');
    const line = (d, cls) => { const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', d); p.setAttribute('class', cls); p.setAttribute('vector-effect', 'non-scaling-stroke'); return p; };
    svg.append(line(curveUpTo(1), 'vg-path-all'));
    if (cur > 0) svg.append(line(curveUpTo(Math.min(cur, last) / last), 'vg-path-done'));
    const nodes = STAGES.map((s, i) => {
      const state = flags[i] ? 'done' : i === cur ? 'current' : 'locked', [x, y] = at(i);
      const node = h('button', `vg-node ${state}${i === focus ? ' focus' : ''}`,
        h('span', 'vg-node-dot', icon(state === 'done' ? 'check' : state === 'locked' ? 'lock' : s.icon, 18)),
        h('span', 'vg-node-label', el('strong', s.name), el('small', state === 'done' ? 'Cleared' : state === 'current' ? 'You are here' : 'Locked')));
      node.type = 'button'; node.style.left = `${x}%`; node.style.top = `${y}%`;
      node.setAttribute('aria-pressed', String(i === focus));
      node.setAttribute('aria-label', `Stage ${i + 1}, ${s.name}: ${state === 'done' ? 'cleared' : state === 'current' ? 'current stage' : 'locked'}`);
      node.onclick = () => { focus = i; paint(); };
      return node;
    });
    const ship = h('span', 'vg-ship', icon('rocket', 34)); ship.style.left = `${shipAt[0]}%`; ship.style.top = `${shipAt[1]}%`; ship.setAttribute('aria-hidden', 'true');
    const s = STAGES[focus], state = flags[focus] ? 'done' : focus === cur ? 'current' : 'locked';
    const strip = h('div', 'vg-stage',
      el('span', `Stage ${focus + 1} of ${STAGES.length}`, 'vg-stage-n'),
      h('div', 'vg-stage-text', el('strong', s.name), el('span', s.what)),
      h('div', 'vg-stage-goal', el('span', state === 'done' ? 'Cleared' : 'Clears when', 'vg-kicker'), el('span', state === 'done' ? 'Done' : s.clears)),
      el('span', s.reward, `vg-xp${state === 'done' ? ' got' : ''}`));
    return h('section', 'vg-map', h('div', 'vg-sky', el('i', '', 'vg-stars'), el('i', '', 'vg-planet'), el('i', '', 'vg-ground'), svg, ship, ...nodes), strip);
  }

  // ---- the move banner ----------------------------------------------------
  function banner(move, d) {
    const you = move.who === 'you', openQuests = d ? d.tasks.filter(t => !t.done).length : 0;
    const tag = h('span', 'vg-move-tag', el('i'), el('span', move.who === 'none' ? 'Mission on hold' : you ? (!d || d.isOwner ? 'Your move' : 'Founder’s move') : 'LFG’s move'));
    const actions = h('div', 'vg-move-actions');
    if (move.action) actions.append(typeof move.action[1] === 'function' ? btn(move.action[0], move.action[1], 'vg-cta') : link(move.action[0], move.action[1], 'vg-cta'));
    if (move.more) actions.append(link(move.more[0], move.more[1], 'vg-cta ghost'));
    return h('section', `vg-move ${move.who}`,
      h('div', 'vg-move-main', tag, el('h2', move.title), el('p', move.text),
        move.list?.length ? h('div', 'vg-move-list', el('span', move.listTitle, 'vg-kicker'), h('ul', '', ...move.list.slice(0, 5).map(x => el('li', x))), move.list.length > 5 ? el('span', `and ${move.list.length - 5} more in the assessment`, 'vg-move-hint') : null) : null,
        move.hint ? el('p', move.hint, 'vg-move-hint') : null,
        !you && move.who === 'lfg' && openQuests && d.isOwner ? el('p', `While you wait: ${openQuests} quest${openQuests === 1 ? '' : 's'} still open below.`, 'vg-move-hint') : null),
      actions.childElementCount ? actions : null);
  }

  // ---- panels -------------------------------------------------------------
  const panel = (title, glyph, aside, id) => { const p = h('section', 'vg-panel', h('header', 'vg-panel-head', h('h2', '', icon(glyph, 16), el('span', title)), aside ? el('span', aside, 'vd-sub') : null)); if (id) p.id = id; return p; };
  const meter = (pct, cls = '') => { const bar = el('span'); bar.style.width = `${Math.min(100, Math.max(0, pct))}%`; return h('div', `vg-meter ${cls}`, bar); };

  function quests(d) {
    const done = d.tasks.filter(t => t.done).length;
    const box = panel('Quests', 'target', d.tasks.length ? `${done} of ${d.tasks.length} done` : null, 'vg-quests');
    if (!d.tasks.length) { box.append(el('p', d.assessment ? 'This assessment set no quests. The analyst adds them when it recommends funding.' : 'The analyst sets your quests when your assessment is saved. They are the part of the mission only you can do.', 'vg-muted')); return box; }
    box.append(meter(100 * done / d.tasks.length, 'gold'));
    box.append(h('ul', 'vg-quests', ...d.tasks.map(t => {
      const check = el('input'); check.type = 'checkbox'; check.checked = t.done; check.disabled = !d.isOwner || Boolean(d.conversation.archivedAt); check.dataset.quest = t.id;
      check.onchange = async () => {
        check.disabled = true;
        try {
          await api(`/api/venture/tasks/${encodeURIComponent(t.id)}`, { method: 'PATCH', body: JSON.stringify({ done: check.checked }) });
          t.done = check.checked;
          const v = ventures.find(x => x.id === selected); if (v) v.tasks.done += t.done ? 1 : -1;
          if (t.done) floatXp(check.parentElement, `+${XP.quest} XP`);
          paint(); celebrate();
          root.querySelector(`[data-quest="${CSS.escape(t.id)}"]`)?.focus();
        } catch (error) { check.checked = !check.checked; check.disabled = false; toast('Could not save', errorText(error), 'alert'); }
      };
      const meta = [t.dueWeek !== null ? `Week ${t.dueWeek}` : null, t.successSignal ? `Done when: ${t.successSignal}` : null].filter(Boolean).join(' · ');
      return h('li', t.done ? 'done' : '', h('label', '', check, h('span', 'vg-check', icon('check', 14)), h('div', 'vg-quest-text', el('strong', t.action), meta ? el('span', meta, 'vd-sub') : null), el('span', `+${XP.quest} XP`, `vg-xp${t.done ? ' got' : ''}`)));
    })));
    if (d.isOwner && !d.conversation.archivedAt) box.append(h('p', 'vg-panel-foot', el('span', 'Tick a quest when it is done. The analyst sees it and helps with the next one. '), link('Ask the analyst', `/venture/chat?c=${encodeURIComponent(d.conversation.id)}`, 'vg-link')));
    return box;
  }

  const CREW = { planned: ['Queued', 'queued'], in_progress: ['Building', 'building'], shipped: ['Shipped', 'shipped'], blocked: ['Blocked', 'blocked'] };
  function crew(d, r) {
    const p = d.progress;
    const box = panel('Crew', 'bot', p.total ? `${p.shipped} of ${p.total} shipped` : null);
    const item = (type, title, deliverable, state, spent, budget, when) => h('li', `vg-build ${CREW[state][1]}`,
      h('span', 'vg-build-bot', icon(state === 'shipped' ? 'check' : state === 'blocked' ? 'alert' : 'bot', 18)),
      h('div', 'vg-build-body',
        h('div', 'vg-build-top', h('div', '', type ? el('span', WORK[type] || type, 'vg-kicker') : null, el('strong', title)), el('span', CREW[state][0], `vg-state-chip ${CREW[state][1]}`)),
        deliverable ? el('p', deliverable, 'vg-muted') : null,
        spent !== null ? h('div', 'vg-build-fuel', meter(budget ? 100 * spent / budget : 0, spent > budget ? 'over' : ''), el('span', `${compact(spent)} of ${compact(budget)} tokens`, 'vd-sub')) : el('span', tok(budget), 'vd-sub'),
        when ? el('span', when, 'vd-sub') : null));
    if (d.workItems.length) {
      box.append(el('p', 'LFG’s agents build these with the tokens in your tank.', 'vg-muted'), h('ul', 'vg-builds', ...d.workItems.map(w => item(w.workType, w.title, w.deliverable, CREW[w.status] ? w.status : 'planned', w.tokensSpent, w.tokensBudgeted,
        w.status === 'shipped' ? `Shipped ${shortDate(w.shippedAt)}` : w.startedAt ? `Started ${shortDate(w.startedAt)}` : null))));
    } else if (r?.verdict === 'fund' && r.tokenTranche.lineItems.length) {
      box.append(el('p', 'The crew is on standby. This is what the analyst recommends building first; work starts once LFG approves and both sides sign.', 'vg-muted'),
        h('ul', 'vg-builds', ...r.tokenTranche.lineItems.map(l => item(l.workType, l.item, l.deliverable, 'planned', null, l.tokens, null))));
    } else box.append(el('p', 'No crew assigned yet. LFG’s agents start building once a tranche is approved and the deal is signed.', 'vg-muted'));
    return box;
  }

  function fuel(d, r) {
    const p = d.progress, approved = p.tokensApproved, left = Math.max(0, approved - p.tokensSpent), pct = approved ? Math.round(100 * left / approved) : 0;
    const box = panel('Fuel', 'fuel', approved ? 'Tokens in this mission' : null);
    const C = 2 * Math.PI * 52, ring = document.createElementNS(SVG, 'svg');
    ring.setAttribute('viewBox', '0 0 120 120'); ring.setAttribute('class', 'vg-ring'); ring.setAttribute('aria-hidden', 'true');
    const circle = cls => { const c = document.createElementNS(SVG, 'circle'); c.setAttribute('cx', '60'); c.setAttribute('cy', '60'); c.setAttribute('r', '52'); c.setAttribute('class', cls); return c; };
    const level = circle('vg-ring-level'); level.setAttribute('stroke-dasharray', `${C * pct / 100} ${C}`); level.setAttribute('transform', 'rotate(-90 60 60)');
    ring.append(circle(`vg-ring-track${approved ? '' : ' empty'}`), level);
    const live = d.agreements.current?.status === 'active';
    const gauge = h('div', 'vg-gauge', ring, h('div', 'vg-gauge-text', el('strong', approved ? `${pct}%` : '0'), el('span', approved ? 'left' : 'tokens')));
    const line = (label, value) => h('div', 'vg-fuel-line', el('span', label), el('strong', value));
    let note;
    if (approved) note = h('div', 'vg-fuel-lines', line('In the tank', tok(left)), line('Burned', tok(p.tokensSpent)), line('Approved', tok(approved)), live ? null : el('p', 'Released when both sides sign the deal.', 'vd-sub'), p.tokensSpent > approved ? el('p', 'The build has used more than the approved tranche.', 'vd-sub') : null);
    else if (r?.verdict === 'fund') note = h('div', 'vg-fuel-lines', line('Analyst recommends', tok(r.tokenTranche.totalTokens)), el('p', 'LFG fills the tank when it approves the tranche and both sides sign.', 'vd-sub'));
    else note = h('div', 'vg-fuel-lines', el('p', 'The tank is empty. LFG invests tokens, not cash: its agents spend them building your venture once a tranche is approved.', 'vd-sub'));
    box.append(h('div', 'vg-fuel', gauge, note));
    return box;
  }

  function sparkline(values) {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 100 32'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('class', 'vg-spark'); svg.setAttribute('aria-hidden', 'true');
    if (values.length < 2) return svg;
    const max = Math.max(...values), min = Math.min(...values), span = max - min || 1;
    const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${30 - ((v - min) / span) * 26}`);
    const area = document.createElementNS(SVG, 'polygon'); area.setAttribute('points', `0,32 ${pts.join(' ')} 100,32`); area.setAttribute('class', 'vg-spark-area');
    const line = document.createElementNS(SVG, 'polyline'); line.setAttribute('points', pts.join(' ')); line.setAttribute('class', 'vg-spark-line'); line.setAttribute('vector-effect', 'non-scaling-stroke');
    svg.append(area, line); return svg;
  }
  function scoreboard(d) {
    const by = {};
    for (const m of d.metrics) (by[m.name] ??= []).push(m);
    const names = Object.keys(d.metricLabels).filter(n => by[n]);
    const box = panel('Scoreboard', 'chart', names.length ? `Latest ${shortDate(d.metrics.at(-1).recordedAt)}` : null);
    if (!names.length) { box.append(el('p', 'No score yet. Revenue, customers and sign-ups show up here once LFG starts building.', 'vg-muted')); return box; }
    box.append(h('div', 'vg-scores', ...names.map(name => {
      const series = by[name], latest = series.at(-1), prev = series.at(-2), delta = prev ? Math.round((latest.value - prev.value) * 10) / 10 : 0;
      return h('div', 'vg-score',
        el('span', d.metricLabels[name].replace(/ \(.*\)$/, ''), 'vg-kicker'),
        h('div', 'vg-score-row', el('strong', metricValue(name, latest.value)), delta ? el('span', `${delta > 0 ? '▲' : '▼'} ${metricValue(name, Math.abs(delta))}`, `vg-delta ${delta > 0 ? 'up' : 'down'}`) : null),
        sparkline(series.map(m => m.value)));
    })));
    return box;
  }

  function trophyCase(trophies) {
    const earned = trophies.filter(t => t.earned).length;
    const box = panel('Trophies', 'trophy', `${earned} of ${trophies.length}`);
    const note = el('p', trophyNote || 'Tap a trophy to see how it is earned.', 'vg-trophy-note');
    box.append(h('div', 'vg-trophies', ...trophies.map(t => {
      const b = h('button', `vg-trophy${t.earned ? ' earned' : ''}`, h('span', 'vg-trophy-icon', icon(t.earned ? t.glyph : 'lock', 18)), el('span', t.name));
      b.type = 'button'; b.title = t.hint;
      b.onclick = () => { trophyNote = `${t.name}: ${t.earned ? 'earned. ' : ''}${t.hint}`; note.textContent = trophyNote; };
      return b;
    })), note);
    return box;
  }

  const EVENT_ICON = { assessment: 'doc', decision: 'flag', shipped: 'box', work: 'wrench', spend: 'fuel', metric: 'chart', founder: 'check', checkin: 'target', agreement: 'pen', archive: 'lock' };
  function flightLog(d) {
    if (!d.events.length) return null;
    const box = panel('Flight log', 'scroll', d.progress.week ? `Week ${d.progress.week} since funding` : null);
    const shown = logOpen ? d.events : d.events.slice(0, 6);
    box.append(h('ol', 'vg-log', ...shown.map(e => h('li', `vg-log-item ${e.kind}`,
      h('span', 'vg-log-icon', icon(EVENT_ICON[e.kind] || 'star', 14)),
      h('div', 'vg-log-body', el('strong', e.title), e.detail ? el('span', e.detail, 'vd-sub') : null),
      h('div', 'vg-log-meta', el('span', shortDate(e.occurredAt), 'vd-sub'), e.tokens && ['shipped', 'spend'].includes(e.kind) ? el('span', tok(e.tokens), 'vd-sub') : null)))));
    if (d.events.length > 6) box.append(btn(logOpen ? 'Show less' : `Show all ${d.events.length}`, () => { logOpen = !logOpen; paint(); }, 'vg-link'));
    return box;
  }

  // Every venture is a save slot: pick one to play, or start another.
  function slots() {
    const active = ventures.filter(v => !v.archivedAt), archived = ventures.length - active.length, canCreate = !limit || limit.canCreate;
    if (active.length < 2 && !archived && !(canCreate && active.length)) return null;
    const row = h('nav', 'vg-slots'); row.setAttribute('aria-label', 'Your ventures');
    for (const v of active) {
      const flags = clearedFlags(facts(v)), cur = currentStage(flags);
      const slot = h('a', `vg-slot${v.id === selected ? ' active' : ''}`,
        h('span', 'vg-pips', ...flags.map((ok, i) => el('i', '', ok ? 'done' : i === cur ? 'now' : ''))),
        el('strong', v.title),
        el('span', cur >= STAGES.length ? 'Every stage cleared' : `Stage ${cur + 1} of ${STAGES.length} · ${STAGES[cur].name}`, 'vd-sub'));
      slot.href = url(v.id);
      if (v.id === selected) slot.setAttribute('aria-current', 'page');
      slot.onclick = e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); if (v.id !== selected) go(v.id); };
      row.append(slot);
    }
    if (canCreate && active.length) row.append(h('button', 'vg-slot new', icon('plus', 18), el('strong', 'New venture'), el('span', 'Empty slot', 'vd-sub')));
    const add = row.querySelector('.vg-slot.new'); if (add) { add.type = 'button'; add.onclick = newVentureDialog; }
    if (archived) row.append(link(`Archived (${archived})`, '/venture/dashboard', 'vg-link vg-slot-archived'));
    return row;
  }

  // ---- paint --------------------------------------------------------------
  function paint() {
    hud();
    if (!data) return paintStart();
    const d = data, r = d.assessment?.contentJson?.recommendation;
    const f = facts(null, d), flags = clearedFlags(f), cur = currentStage(flags);
    if (focus === null) focus = Math.min(cur, STAGES.length - 1);
    document.title = `${d.conversation.title} | LFG Ventures`;
    const id = encodeURIComponent(d.conversation.id);
    const head = h('div', 'vg-head',
      h('div', '', el('h1', d.conversation.title),
        h('div', 'vg-head-tags',
          el('span', cur >= STAGES.length ? 'Every stage cleared' : `Stage ${cur + 1} of ${STAGES.length} · ${STAGES[cur].name}`, 'vg-chip strong'),
          d.progress.week ? el('span', `Week ${d.progress.week}`, 'vg-chip') : null,
          r ? el('span', `Analyst: ${VERDICT[r.verdict]}`, 'vg-chip') : null,
          el('span', `${num(xpOf(f))} XP earned here`, 'vg-chip gold'),
          d.isOwner ? null : el('span', d.owner?.name ? `Viewing ${d.owner.name}’s mission` : 'Viewing as a reviewer', 'vg-chip'))),
      h('div', 'vg-head-actions', link('Full details', `/venture/dashboard?v=${id}`, 'vd-btn'), d.isOwner && !d.conversation.archivedAt ? link('Open chat', `/venture/chat?c=${id}`, 'vd-btn') : null));
    const main = h('div', 'vg-col', quests(d), crew(d, r), flightLog(d));
    const side = h('aside', 'vg-col', fuel(d, r), scoreboard(d), trophyCase(trophiesFor(d, f)));
    root.replaceChildren(...[slots(), head, map(flags, cur), banner(moveFor(d, f, cur), d), h('div', 'vg-grid', main, side),
      el('p', 'XP, levels and trophies are worked out from your venture’s real progress: saved assessments, signed deals, shipped work, finished quests and revenue. They never change your agreement or your funding. Market figures and timelines in the assessment are scenarios, not promises.', 'vg-footnote')].filter(Boolean));
  }
  // No active venture: the same map, with the rocket still on the pad.
  function paintStart() {
    document.title = 'Mission | LFG Ventures';
    const flags = STAGES.map(() => false), archived = ventures.filter(v => v.archivedAt).length;
    if (focus === null) focus = 0;
    const move = { who: 'you', title: 'Start your first venture', text: 'Describe your idea and the analyst takes it from there: the opportunity, your edge, and what it would take for LFG to fund it with tokens and build it with you.', action: ['Start a venture', newVentureDialog], hint: archived ? `You have ${archived} archived venture${archived === 1 ? '' : 's'}. Restore one from the classic view to pick it back up.` : null };
    root.replaceChildren(...[slots(),
      h('div', 'vg-head', h('div', '', el('h1', 'Your mission starts here'), h('div', 'vg-head-tags', el('span', 'Seven stages from idea to the next tranche', 'vg-chip strong')))),
      map(flags, 0), banner(move, null),
      el('p', 'LFG invests tokens and the agent work they pay for, not cash. Each tranche funds one milestone, and results unlock the next.', 'vg-footnote')].filter(Boolean));
  }

  load();
})();
