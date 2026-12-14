// Mission view: the main venture page, shaped like a game. One venture is one mission.
//  - a seven-stage map shows where the venture stands and what clears next;
//  - one banner says whose move it is (the founder's or LFG's) and what to do;
//  - tabs hold everything else: the mission (verdict, quests, crew, fuel, score,
//    trophies), the analyst's full report, the deal, and the flight log;
//  - the analyst chat opens in a side panel, so the mission stays in view.
// Reviewers also get "All founders": every founder's mission, the binding
// decision (Fund or Not yet), the deal, the conversation and an agent to ask.
// Verdicts are two: Fund, or Not yet (which always says what would make it a
// yes). Not eligible is the separate safety block for illegal or harmful ideas.
// Everything comes from /api/venture. XP, levels and trophies are derived here
// and stored nowhere, so they never disagree with the venture's real state.
// Server content is rendered with textContent, except sanitized Markdown.
(() => {
  'use strict';
  const root = document.getElementById('vg');
  const params = new URLSearchParams(location.search);
  const TABS = ['mission', 'report', 'deal', 'log'];
  let selected = params.get('v'), scope = params.get('scope') === 'all' ? 'all' : 'mine', tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'mission';
  let ventures = [], limit = null, isAdmin = false, data = null, focus = null, trophyNote = null, rosterFilter = 'all';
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
  const act = ([label, target], className) => typeof target === 'function' ? btn(label, target, className) : link(label, target, className);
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
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
    external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    gavel: '<path d="m14 13-7.5 7.5a2.12 2.12 0 0 1-3-3L11 10M16 16l6-6M8 8l6-6M9 7l8 8M21 11l-8-8"/>',
  };
  function icon(name, size = 18) {
    const s = document.createElementNS(SVG, 'svg');
    for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
    s.innerHTML = ICONS[name] || ICONS.star;
    return s;
  }
  const md = (node, text, sources) => { window.ventureMarkdown ? window.ventureMarkdown.into(node, text, sources || new Map()) : (node.textContent = text); return node; };

  // ---- formatting ---------------------------------------------------------
  const compact = n => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
  const num = n => new Intl.NumberFormat('en').format(n);
  const tok = n => n === null || n === undefined ? '—' : `${compact(n)} tokens`;
  const usd = n => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
  const usdShort = n => n === null || n === undefined ? 'Unknown' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 }).format(n);
  const shortDate = d => d ? new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
  const date = d => d ? new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '';
  function ago(d) {
    const days = Math.floor((Date.now() - new Date(d).getTime()) / 86_400_000);
    return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 30 ? `${days} days ago` : date(d);
  }
  const metricValue = (name, v) => name === 'revenue_usd' ? usd(v) : name === 'conversion_rate' ? `${v}%` : compact(v);
  const WORK = { landing_page: 'Landing page', content_strategy: 'Content strategy', mvp: 'MVP', product_feature: 'Product feature', integration: 'Integration', support_tooling: 'Support tooling', security: 'Security', maintenance: 'Maintenance', marketing: 'Marketing', sales: 'Sales', analytics: 'Analytics', operations: 'Operations' };
  const TIER = { micro: 'Micro business', small_business: 'Small business', venture_scale: 'Venture scale' };
  const DEAL = { equity: 'Equity', revenue_share: 'Revenue share', profit_share: 'Profit share' };
  const AGREEMENT = { awaiting_signatures: ['Awaiting signatures', 'warn'], changes_requested: ['Renegotiating', 'warn'], active: ['Signed', 'good'] };
  // Two verdicts: Fund or Not yet. Older records may say decline/declined; they read as Not yet.
  // Not eligible is the safety block for illegal or harmful ideas, not a verdict.
  const VERDICT = { fund: ['Fund', 'good'], needs_more_info: ['Not yet', 'warn'], decline: ['Not yet', 'warn'], prohibited: ['Not eligible', 'bad'] };
  const DECISION = { approved: ['Approved', 'good'], needs_more_info: ['Not yet', 'warn'], declined: ['Not yet', 'warn'], prohibited: ['Not eligible', 'bad'] };
  const isNotYet = v => v === 'needs_more_info' || v === 'decline' || v === 'declined';
  const pill = ([label, tone]) => el('span', label, `vd-pill ${tone}`);
  const ENGAGEMENT = { active: ['Talking now', 'good'], quiet: ['Gone quiet', 'warn'], dropped: ['Dropped off', 'bad'], not_started: ['Not started', 'muted'] };
  const dealLine = d => d.structure === 'equity' ? `${d.equityPercent}% equity` : `${d.revenueSharePercent}% of ${d.structure === 'revenue_share' ? 'revenue' : 'profit'} until ${d.capMultiple}× the tranche value or ${d.termMonths} months`;
  // A reviewer looking at someone else's venture (or at their own from All founders).
  const reviewing = d => Boolean(d?.isAdmin) && (!d.isOwner || scope === 'all');

  // ---- the rules of the game ----------------------------------------------
  // XP comes only from things that really happened to the venture.
  const XP = { assessed: 100, fund: 150, approved: 250, signed: 300, shipped: 100, quest: 50, revenue: 300, k1: 500, k10: 1000 };
  const LEVELS = [[0, 'Dreamer'], [100, 'Pitcher'], [300, 'Contender'], [600, 'Backed'], [1000, 'Builder'], [1500, 'Shipper'], [2200, 'Earner'], [3200, 'Operator'], [4500, 'Scaler'], [6500, 'Trailblazer']];
  const STAGES = [
    { key: 'pitch', name: 'Pitch', icon: 'chat', what: 'Talk your idea through with the analyst, then save your plan.', clears: 'your plan is saved', reward: `+${XP.assessed} XP` },
    { key: 'verdict', name: 'Analyst verdict', icon: 'doc', what: 'The analyst sizes the market, your edge and a first tranche, then says Fund or Not yet. Not yet always says what would make it a yes.', clears: 'the analyst says Fund', reward: `+${XP.fund} XP` },
    { key: 'greenlight', name: 'Green light', icon: 'flag', what: 'A person on LFG’s venture team reads the assessment and makes the call: Fund or Not yet.', clears: 'LFG approves a tranche of tokens', reward: `+${XP.approved} XP` },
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
  const stageText = cur => cur >= STAGES.length ? 'Every stage cleared' : `Stage ${cur + 1} of ${STAGES.length} · ${STAGES[cur].name}`;
  function xpParts(f) {
    return [
      f.assessed && ['Plan saved', XP.assessed],
      (f.verdict === 'fund') && ['Analyst says fund', XP.fund],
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
      ['record', 'On the record', 'doc', f.assessed, 'Save your first plan.'],
      ['fund', 'Analyst says fund', 'star', f.verdict === 'fund', 'Get a Fund verdict from the analyst.'],
      ['green', 'Green light', 'flag', f.approved, 'LFG approves a tranche.'],
      ['signed', 'Signed', 'pen', f.dealActive, 'Both sides sign the agreement.'],
      ['word', 'Kept your word', 'check', f.questsDone > 0, 'Finish your first quest.'],
      ['sweep', 'Clean sweep', 'target', quests > 0 && f.questsDone >= quests, 'Finish every quest in the plan.'],
      ['ship', 'First ship', 'box', f.shipped > 0, 'LFG ships the first piece of work.'],
      ['tranche', 'Tranche shipped', 'wrench', f.total > 0 && f.shipped >= f.total, 'Everything in the tranche ships.'],
      ['signup', 'First sign-up', 'users', latest('signups') > 0 || latest('waitlist') > 0, 'Someone signs up or joins the waitlist.'],
      ['customer', 'First customer', 'users', latest('paying_customers') > 0, 'Someone pays.'],
      ['dollar', 'First dollar', 'coin', f.revenue > 0, 'Record the first revenue.'],
      ['k1', '$1K month', 'chart', f.revenue >= 1000, 'Reach $1,000 in monthly revenue.'],
      ['k10', '$10K month', 'chart', f.revenue >= 10000, 'Reach $10,000 in monthly revenue.'],
      ['comeback', 'Not yet is not no', 'refresh', comeback, 'Turn a Not yet from LFG into a green light.'],
      ['refuel', 'Refuelled', 'fuel', f.tranches > 1, 'Results unlock a second tranche.'],
    ].map(([id, name, glyph, earned, hint]) => ({ id, name, glyph, earned: Boolean(earned), hint }));
  }

  // The decision that still stands: one on an older assessment no longer blocks, LFG looks at the new one.
  function standingDecision(d) {
    const dec = d.decision;
    if (!dec) return null;
    return d.assessment && dec.assessmentVersion !== null && dec.assessmentVersion < d.assessment.version ? null : dec;
  }

  // Whose move it is, and the one thing to do about it.
  function moveFor(d, f, cur) {
    const a = d.assessment?.contentJson, r = a?.recommendation, ag = d.agreements.current, dec = standingDecision(d), ruling = dec?.decision;
    const review = reviewing(d), founder = d.owner?.name || 'The founder';
    const chat = [review ? 'Read the conversation' : 'Chat with the analyst', openChat];
    const report = ['Read the full report', () => setTab('report', true)];
    const deal = label => [label, () => setTab('deal', true)];
    const decide = ['Make the call', focusDecision];
    if (d.conversation.archivedAt) return { who: 'none', title: 'This mission is archived', text: 'It is out of the active list. Restore it from the classic view to pick it back up.', action: ['Open classic view', `/venture/dashboard?v=${encodeURIComponent(d.conversation.id)}`] };
    if (ruling === 'prohibited' || (!ruling && f.verdict === 'prohibited')) return { who: 'none', title: 'This idea is not eligible', text: dec?.founderNote || r?.summary || 'It falls under what LFG cannot fund: ideas that are illegal or harmful.', hint: review ? null : 'You can archive it from the classic view and start a different venture.', more: report };
    switch (STAGES[cur]?.key) {
      case 'pitch':
        return review
          ? { who: 'you', title: `${founder} is still pitching`, text: 'No plan is saved yet. The verdict appears here once the founder saves one from the chat.', action: chat }
          : { who: 'you', title: 'Pitch your idea to the analyst', text: 'Tell the analyst what you are building, who it is for and what you bring. When it has enough, press “Save plan to mission” in the chat. That writes your verdict and clears this stage.', action: chat };
      case 'verdict':
      case 'greenlight': {
        if (!r) return { who: 'you', title: review ? 'This plan predates verdicts' : 'Save a fresh plan', text: 'This assessment was written before verdicts existed. A new plan saved from the chat gets a verdict and a token tranche.', action: chat };
        const missing = a.missingInputs || [];
        if (isNotYet(ruling)) return { who: 'you', title: 'Not yet: here is what would make it a yes', text: dec.founderNote ? `LFG says: “${dec.founderNote}”` : r.summary, list: missing, listTitle: 'What would make it a yes', action: review ? report : ['Work on it with the analyst', openChat], more: review ? chat : report, hint: review ? null : 'When you have the answers, save a new plan from the chat and LFG looks again.' };
        if (isNotYet(f.verdict)) return { who: 'you', title: review ? `Not yet: ${founder} has gaps to fill` : 'Not yet: the analyst says what would make it a yes', text: r.summary, list: missing, listTitle: 'What would make it a yes', action: review ? report : ['Work on it with the analyst', openChat], more: review ? ['Record Not yet', focusDecision] : report, hint: review ? 'The analyst’s verdict is a recommendation. You can still record LFG’s call.' : 'When the gaps are filled, save a new plan from the chat. Not yet is not no.' };
        if (review) return { who: 'lfg', title: 'Your call: Fund or Not yet', text: `The analyst says Fund, with a first tranche of ${tok(r.tokenTranche.totalTokens)}. Read the report, then record LFG’s decision.`, action: decide, more: report, mine: true };
        return { who: 'lfg', title: 'LFG is reviewing your plan', text: `The analyst says Fund, with a first tranche of ${tok(r.tokenTranche.totalTokens)}. A person on LFG’s venture team makes the call, and the answer shows up here.`, more: report };
      }
      case 'deal':
        if (!ag) return { who: 'lfg', title: 'LFG is preparing the agreement', text: `LFG approved ${tok(d.progress.tokensApproved)}. The terms appear in the Deal tab to read and sign.` };
        if (ag.status === 'changes_requested') return review
          ? { who: 'lfg', title: `${founder} asked to change the terms`, text: 'Reply with revised terms to sign, or keep the current ones.', action: deal('Respond in the Deal tab'), mine: true }
          : { who: 'lfg', title: 'LFG is looking at the changes you asked for', text: 'You will get revised terms to sign, or a reply that keeps the current ones.', more: deal('Open the deal') };
        if (!ag.founderSignedAt) return review
          ? { who: 'you', title: `Waiting for ${founder === 'The founder' ? 'the founder' : founder} to sign`, text: `The deal: ${ag.summary}.`, more: deal('Open the deal') }
          : { who: 'you', title: 'Read and sign your agreement', text: `LFG approved ${tok(ag.tokensCommitted)}. The deal: ${ag.summary}. Nothing is built until both sides sign.`, action: deal('Read and sign'), hint: 'Want different terms? You can ask to renegotiate in the same place.' };
        return review
          ? { who: 'lfg', title: 'The founder signed. Countersign for LFG', text: 'Verify the details, then sign for LFG. The tokens are released when both signatures are in.', action: deal('Countersign'), mine: true }
          : { who: 'lfg', title: 'You signed. LFG signs next', text: 'Someone from LFG’s team verifies the details and countersigns. The tokens are released when both signatures are in.', more: deal('Open the deal') };
      case 'build': {
        if (!f.total) return { who: 'lfg', title: 'LFG is lining up the build', text: 'The agreement is signed. The work for this tranche will show up in the crew panel.' };
        const building = d.workItems.filter(w => w.status === 'in_progress').length, blocked = d.workItems.filter(w => w.status === 'blocked').length;
        const status = `${f.shipped} of ${f.total} shipped${building ? `, ${building} in progress` : ''}${blocked ? `, ${blocked} blocked` : ''}`;
        const quest = d.tasks.find(t => !t.done);
        if (quest) return { who: 'you', title: `Next quest: ${quest.action}`, text: `LFG’s agents are building (${status}). ${review ? 'Quests are the founder’s part.' : 'Your quests are the part only you can do.'}`, hint: quest.successSignal ? `Done when: ${quest.successSignal}` : null, action: review ? chat : ['Get help from the analyst', openChat], more: ['Go to quests', () => { setTab('mission'); document.getElementById('vg-quests')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' }); }] };
        return { who: 'lfg', title: 'LFG’s agents are building', text: `${status}. Each piece lands in the crew panel and the flight log.`, more: chat };
      }
      case 'revenue':
        return { who: 'you', title: 'Land the first paying customer', text: 'Everything in this tranche has shipped. This stage clears on the first revenue reading.', action: review ? chat : ['Plan the push with the analyst', openChat] };
      case 'next':
        return { who: 'lfg', title: 'Results unlock the next tranche', text: `Monthly revenue is at ${usd(f.revenue)}. LFG reviews results${r?.checkInWeeks ? ` every ${r.checkInWeeks} weeks` : ''} and decides whether to release more tokens.`, action: review ? decide : null, more: review ? null : ['Plan the next tranche with the analyst', openChat] };
      default:
        return { who: 'lfg', title: `Tranche ${f.tranches} is in play`, text: 'More fuel is approved. New work shows up in the crew panel as LFG plans it.', more: chat };
    }
  }

  // ---- data and routing ---------------------------------------------------
  async function api(path, options = {}) {
    const response = await fetch(path, { ...options, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', ...options.headers } });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(body.error || 'Request failed. Please retry.'), { status: response.status, code: body.code, requestId: body.requestId });
    return body;
  }
  const errorText = e => `${e.message}${e.requestId ? ` (ref ${String(e.requestId).slice(0, 8)})` : ''}`;
  function url(id = selected, t = tab) {
    const q = new URLSearchParams();
    if (scope === 'all') q.set('scope', 'all');
    if (id) q.set('v', id);
    if (id && t !== 'mission') q.set('tab', t);
    return `${location.pathname}${q.size ? `?${q}` : ''}`;
  }
  const firstActive = () => scope === 'all' ? null : (ventures.find(v => !v.archivedAt)?.id ?? null);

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
    const list = await api(`/api/venture/dashboard${scope === 'all' ? '?scope=all' : ''}`);
    ventures = list.ventures; limit = list.ventureLimit; isAdmin = list.isAdmin; showViewer(list.viewer);
  }
  async function load() {
    root.replaceChildren(el('p', 'Loading your mission…', 'vg-loading'));
    try {
      await refreshList();
      if (!selected) selected = firstActive();
      await open(selected, true);
    } catch (error) {
      // Signed-out visitors sign in on the analyst page, then come straight back here.
      if (error.status === 401 || error.code === 'GOOGLE_LINK_REQUIRED') { location.replace('/venture/chat?next=mission'); return; }
      if (error.code === 'ADMIN_REQUIRED') { scope = 'mine'; history.replaceState(null, '', url()); load(); return; }
      fail(error, load);
    }
  }
  const fail = (error, retry) => root.replaceChildren(h('div', 'vg-state', el('p', errorText(error), 'vd-error'), btn('Retry', retry), selected ? btn('Back', () => go(null)) : null));
  async function open(id, keepTab = false) {
    selected = id; data = null; focus = null; trophyNote = null;
    if (!keepTab) tab = 'mission';
    if (id) {
      try { data = await api(`/api/venture/conversations/${encodeURIComponent(id)}/overview`); }
      catch (error) { if (id === selected) fail(error, () => open(id, keepTab)); return; }
      if (id !== selected) return;
    }
    paint(); celebrate();
    if (chatBox && !chatBox.hidden) data ? openChat() : closeChat();
  }
  // Fresh data for the open venture, keeping the tab, the focused stage and scroll.
  let refreshing = null;
  function refreshData() {
    if (!selected) return Promise.resolve();
    refreshing ??= (async () => {
      try {
        const id = selected;
        const [overview] = await Promise.all([api(`/api/venture/conversations/${encodeURIComponent(id)}/overview`), refreshList()]);
        if (id !== selected) return;
        data = overview; paint(); celebrate();
      } catch (error) { toast('Could not refresh', errorText(error), 'alert'); }
      finally { refreshing = null; }
    })();
    return refreshing;
  }
  function go(id) {
    if (!id) id = firstActive();
    history.pushState(null, '', url(id, 'mission'));
    root.classList.add('vg-switching');
    open(id).finally(() => root.classList.remove('vg-switching'));
    window.scrollTo(0, 0);
  }
  function setScope(next) {
    if (scope === next) return;
    scope = next; selected = null; rosterFilter = 'all'; tab = 'mission';
    history.pushState(null, '', url(null));
    load();
  }
  function setTab(next, reveal = false) {
    tab = next; history.replaceState(null, '', url());
    paint();
    if (reveal) root.querySelector('.vg-tabs')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  }
  addEventListener('popstate', () => {
    const q = new URLSearchParams(location.search), nextScope = q.get('scope') === 'all' ? 'all' : 'mine';
    tab = TABS.includes(q.get('tab')) ? q.get('tab') : 'mission';
    if (nextScope !== scope) { scope = nextScope; selected = q.get('v'); load(); return; }
    open(q.get('v') || firstActive(), true);
  });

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
    if (!data || !data.isOwner || scope === 'all') return;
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
  function confirmDialog(title, text, label, run) {
    const dialog = modal(el('h2', title), el('p', text, 'vd-muted'), h('div', 'vd-new-actions', btn('Cancel', () => dialog.close()), btn(label, async () => { dialog.close(); await run(); }, 'vd-btn primary')));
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
    form.append(el('h2', 'Start a new venture'), el('p', 'Describe the idea, who it helps and what you bring to it. The analyst picks it up in the chat beside your new mission.', 'vd-muted'), input, h('div', 'vd-new-actions', btn('Cancel', () => dialog.close()), start), feedback);
    input.onkeydown = e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); form.requestSubmit(); } };
    form.onsubmit = async e => {
      e.preventDefault(); const text = input.value.trim(); if (!text) return;
      start.disabled = true; feedback.textContent = 'Fuelling up…';
      try {
        const { conversation } = await api('/api/venture/conversations', { method: 'POST', body: JSON.stringify({ title: text.replace(/\s+/g, ' ').slice(0, 80) }) });
        // The chat sends this once as the first message, then forgets it.
        try { sessionStorage.setItem(`va-pending:${conversation.id}`, text); } catch { /* storage unavailable: founder retypes */ }
        dialog.close();
        if (scope === 'all') { scope = 'mine'; }
        await refreshList();
        history.pushState(null, '', url(conversation.id, 'mission'));
        await open(conversation.id);
        openChat();
      } catch (error) { start.disabled = false; feedback.textContent = errorText(error); }
    };
    input.focus();
  }
  function xpDialog() {
    const xp = totalXp(), level = levelFor(xp), earned = new Map();
    for (const v of ventures) for (const [label, points] of xpParts(facts(v))) { const key = label.replace(/ × \d+$/, ''); earned.set(key, (earned.get(key) || 0) + points); }
    const row = (label, points) => h('li', '', el('span', label), el('span', `+${num(points)} XP`, 'vg-xp'));
    const rules = [['Save a plan', XP.assessed], ['Analyst says fund', XP.fund], ['Green light from LFG', XP.approved], ['Sign the deal', XP.signed], ['Each piece of work shipped', XP.shipped], ['Each quest you finish', XP.quest], ['First revenue', XP.revenue], ['$1K month', XP.k1], ['$10K month', XP.k10]];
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
    const chip = document.getElementById('vg-level');
    const id = selected ? encodeURIComponent(selected) : null;
    document.getElementById('vg-classic').href = `/venture/dashboard${scope === 'all' ? `?scope=all${id ? `&v=${id}` : ''}` : id ? `?v=${id}` : ''}`;
    // Reviewing every founder: the level is the viewer's own, so it stays out of the way.
    if (scope === 'all') { chip.hidden = true; return; }
    const xp = totalXp(), level = levelFor(xp);
    const pct = level.next === null ? 100 : Math.round(100 * (xp - level.floor) / (level.next - level.floor));
    const bar = el('span'); bar.style.width = `${pct}%`;
    chip.replaceChildren(el('span', `LV ${level.n}`, 'vg-level-n'), h('span', 'vg-level-text', el('strong', level.name), h('span', 'vg-level-track', bar)), el('span', `${num(xp)} XP`, 'vg-level-xp'));
    chip.title = level.next === null ? 'Top level reached' : `${num(level.next - xp)} XP to ${level.nextName}`;
    chip.hidden = false; chip.onclick = xpDialog;
  }
  // Reviewers switch between their own missions and every founder's.
  function scopeBar() {
    if (!isAdmin) return null;
    const seg = h('div', 'vd-seg vg-scope', ...[['mine', 'My ventures'], ['all', 'All founders']].map(([key, label]) => {
      const b = btn(label, () => setScope(key), `vd-seg-btn${scope === key ? ' active' : ''}`);
      b.setAttribute('aria-pressed', String(scope === key)); return b;
    }));
    seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Whose ventures');
    return seg;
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
    const review = reviewing(d), openQuests = d ? d.tasks.filter(t => !t.done).length : 0;
    const label = move.who === 'none' ? 'Mission on hold' : move.who === 'you' ? (review ? 'Founder’s move' : 'Your move') : move.mine ? 'Your move as LFG' : 'LFG’s move';
    const tag = h('span', 'vg-move-tag', el('i'), el('span', label));
    const actions = h('div', 'vg-move-actions');
    if (move.action) actions.append(act(move.action, 'vg-cta'));
    if (move.more) actions.append(act(move.more, 'vg-cta ghost'));
    return h('section', `vg-move ${move.who === 'lfg' && move.mine ? 'you' : move.who}`,
      h('div', 'vg-move-main', tag, el('h2', move.title), el('p', move.text),
        move.list?.length ? h('div', 'vg-move-list', el('span', move.listTitle, 'vg-kicker'), h('ul', '', ...move.list.slice(0, 5).map(x => el('li', x))), move.list.length > 5 ? el('span', `and ${move.list.length - 5} more in the report`, 'vg-move-hint') : null) : null,
        move.hint ? el('p', move.hint, 'vg-move-hint') : null,
        move.who === 'lfg' && !move.mine && openQuests && d.isOwner ? el('p', `While you wait: ${openQuests} quest${openQuests === 1 ? '' : 's'} still open below.`, 'vg-move-hint') : null),
      actions.childElementCount ? actions : null);
  }

  // ---- shared bits --------------------------------------------------------
  const panel = (title, glyph, aside, id) => { const p = h('section', 'vg-panel', h('header', 'vg-panel-head', h('h2', '', icon(glyph, 16), el('span', title)), aside ? (typeof aside === 'string' ? el('span', aside, 'vd-sub') : aside) : null)); if (id) p.id = id; return p; };
  const meter = (pct, cls = '') => { const bar = el('span'); bar.style.width = `${Math.min(100, Math.max(0, pct))}%`; return h('div', `vg-meter ${cls}`, bar); };
  const card = (title, ...children) => h('section', 'vd-card', title ? el('h2', title) : null, ...children);
  const barOf = pct => { const bar = el('span'); bar.style.width = `${Math.min(100, Math.max(0, pct))}%`; return bar; };
  function claims(list, sources) {
    if (!list?.length) return el('p', 'None recorded.', 'vd-muted');
    return h('ul', 'vd-claims', ...list.map(c => {
      const li = h('li', '', el('span', c.text));
      if (c.kind && c.kind !== 'estimate') li.prepend(el('span', c.kind === 'self-report' ? 'Founder says' : c.kind, `vd-tag ${c.kind}`));
      for (const id of c.sourceIds || []) {
        const src = sources.get(id); if (!src) continue;
        try { const u = new URL(src.url); if (!['http:', 'https:'].includes(u.protocol)) continue; const a = link(src.title || u.hostname, u.href, 'vd-source'); a.target = '_blank'; a.rel = 'noopener noreferrer'; li.append(a); } catch { /* skip */ }
      }
      return li;
    }));
  }
  const sourcesOf = d => new Map((d.sources || []).map(s => [s.id, s]));

  // ---- mission tab: the analyst's verdict, quests, crew, fuel, score ---------
  function verdictPanel(d) {
    const a = d.assessment?.contentJson, r = a?.recommendation, sources = sourcesOf(d), review = reviewing(d);
    const box = panel('The analyst’s verdict', 'doc', d.assessment ? `Plan v${d.assessment.version} · ${shortDate(d.assessment.createdAt)}` : null, 'vg-verdict');
    if (!a) {
      box.append(el('p', review ? 'No plan saved yet. The verdict, what it would fund and what is missing show up here once the founder saves a plan from the chat.' : 'No verdict yet. Talk your idea through with the analyst, then press “Save plan to mission” in the chat. The verdict, what it would fund and what is missing show up here.', 'vg-muted'),
        review ? null : btn('Chat with the analyst', openChat, 'vd-btn primary'));
      return box;
    }
    if (!r) { box.append(el('p', 'This plan was saved before verdicts existed. Save a fresh plan from the chat to get Fund or Not yet.', 'vg-muted')); return box; }
    const [label, tone] = VERDICT[r.verdict] || ['Unknown', 'neutral'];
    box.append(h('div', 'vg-verdict-top',
      h('div', `vg-verdict-badge ${tone}`, el('small', 'Analyst says'), el('strong', label)),
      h('div', 'vg-verdict-sum', el('p', r.summary, 'vg-lead'),
        el('span', [r.tier ? TIER[r.tier] : null, 'The analyst recommends. LFG’s venture team makes the call.'].filter(Boolean).join(' · '), 'vd-sub'))));
    const dec = standingDecision(d);
    if (dec) {
      const [dl, dt] = DECISION[dec.decision] || [dec.decision, 'neutral'];
      box.append(h('div', `vd-callout ${dt}`, el('strong', dec.decision === 'approved' ? `LFG’s call: Approved, ${tok(dec.tokensApproved)} on ${date(dec.createdAt)}` : `LFG’s call: ${dl}`),
        dec.founderNote ? el('p', `“${dec.founderNote}”`) : null, review && dec.internalNote ? el('p', `Internal: ${dec.internalNote}`, 'vd-sub') : null));
    }
    if (r.verdict === 'fund') {
      const stat = (k, v) => h('div', 'vg-vstat', el('span', k, 'vg-kicker'), el('strong', v));
      box.append(h('div', 'vg-vstats', stat('First tranche', tok(r.tokenTranche.totalTokens)), stat('Work items', String(r.tokenTranche.lineItems.length)),
        stat('Proposed deal', r.deal ? dealLine(r.deal) : '—'), stat('Check-in', r.checkInWeeks ? `Every ${r.checkInWeeks} weeks` : '—')));
    }
    box.append(el('h3', 'Why', 'vg-sub-h'), claims(r.rationale, sources));
    if (r.complianceFlags?.length) box.append(h('div', 'vd-flags', el('h3', 'Compliance flags', 'vg-sub-h'), claims(r.complianceFlags, sources)));
    if (a.missingInputs?.length) box.append(el('h3', r.verdict === 'fund' ? 'Still to firm up' : 'What would make it a yes', 'vg-sub-h'), h('ul', 'vg-checklist', ...a.missingInputs.map(m => h('li', '', icon('target', 14), el('span', m)))));
    if (r.nextSteps?.length) box.append(el('h3', 'Next steps', 'vg-sub-h'), h('ol', 'vd-steps', ...r.nextSteps.map(s => el('li', s))));
    box.append(h('div', 'vg-panel-foot', btn('Read the full report: market, founder fit, go-to-market, risks', () => setTab('report', true), 'vg-link')));
    return box;
  }

  function quests(d) {
    const done = d.tasks.filter(t => t.done).length;
    const box = panel('Quests', 'target', d.tasks.length ? `${done} of ${d.tasks.length} done` : null, 'vg-quests');
    if (!d.tasks.length) { box.append(el('p', d.assessment ? 'This plan set no quests yet. The analyst adds them as the venture moves.' : 'The analyst sets the quests when the plan is saved. They are the part of the mission only the founder can do.', 'vg-muted')); return box; }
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
    if (d.isOwner && !d.conversation.archivedAt) box.append(h('p', 'vg-panel-foot', el('span', 'Tick a quest when it is done. The analyst sees it and helps with the next one. '), btn('Ask the analyst', openChat, 'vg-link')));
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
      box.append(el('p', 'LFG’s agents build these with the tokens in the tank.', 'vg-muted'), h('ul', 'vg-builds', ...d.workItems.map(w => item(w.workType, w.title, w.deliverable, CREW[w.status] ? w.status : 'planned', w.tokensSpent, w.tokensBudgeted,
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
    else note = h('div', 'vg-fuel-lines', el('p', 'The tank is empty. LFG invests tokens, not cash: its agents spend them building the venture once a tranche is approved.', 'vd-sub'));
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

  // Older events were stored with the old verdict words; show them as the two verdicts we use now.
  const eventTitle = t => String(t).replace(/: (Needs more info|Decline|Declined|No)$/i, ': Not yet').replace(/: Prohibited$/i, ': Not eligible');
  const EVENT_ICON = { assessment: 'doc', decision: 'flag', shipped: 'box', work: 'wrench', spend: 'fuel', metric: 'chart', founder: 'check', checkin: 'target', agreement: 'pen', archive: 'lock' };
  function flightLog(d, all) {
    if (!d.events.length) { if (!all) return null; const empty = panel('Flight log', 'scroll'); empty.append(el('p', 'Nothing logged yet. Plans, decisions, shipped work and results land here.', 'vg-muted')); return empty; }
    const box = panel('Flight log', 'scroll', d.progress.week ? `Week ${d.progress.week} since funding` : `${d.events.length} entries`);
    const shown = all ? d.events : d.events.slice(0, 4);
    box.append(h('ol', 'vg-log', ...shown.map(e => h('li', `vg-log-item ${e.kind}`,
      h('span', 'vg-log-icon', icon(EVENT_ICON[e.kind] || 'star', 14)),
      h('div', 'vg-log-body', el('strong', eventTitle(e.title)), e.detail ? el('span', e.detail, 'vd-sub') : null),
      h('div', 'vg-log-meta', el('span', shortDate(e.occurredAt), 'vd-sub'), e.tokens && ['shipped', 'spend'].includes(e.kind) ? el('span', tok(e.tokens), 'vd-sub') : null)))));
    if (!all && d.events.length > 4) box.append(btn(`See all ${d.events.length} in the flight log`, () => setTab('log', true), 'vg-link'));
    return box;
  }

  // ---- report tab: the analyst's full assessment ----------------------------
  function provenance(c) {
    if (c.amount === null) return null;
    const kind = c.rationale?.kind;
    return el('span', kind === 'sourced' ? 'Sourced' : kind === 'self-report' ? 'Founder' : 'Estimate', `vd-tag ${kind === 'sourced' ? 'sourced' : kind === 'self-report' ? 'self-report' : 'estimate'}`);
  }
  function market(a, sources) {
    const { market: m, revenue: rev, units } = a;
    const max = Math.max(...[m.tam, m.sam, m.som].map(c => c.amount || 0), 1);
    const funnel = h('div', 'vd-funnel', ...[['TAM', 'Total market', m.tam], ['SAM', 'Serviceable', m.sam], ['SOM', 'Obtainable', m.som]].map(([label, name, c]) => h('div', 'vd-funnel-row',
      h('div', 'vd-stack', el('strong', label), el('span', name, 'vd-sub'), provenance(c)),
      h('div', 'vd-track wide tall', barOf(c.amount ? Math.max(4, Math.round(100 * Math.sqrt(c.amount / max))) : 0)),
      h('div', 'vd-stack vd-right', el('strong', usdShort(c.amount)), el('span', c.customers !== null && c.pricePerCustomer !== null ? `${compact(c.customers)} × ${usdShort(c.pricePerCustomer)}` : 'Input needed', 'vd-sub')))));
    const scenario = (label, c) => h('div', 'vd-scenario', h('div', 'vd-scenario-top', el('span', label, 'vd-stat-label'), provenance(c)), el('strong', usdShort(c.amount)), el('span', c.customers !== null ? `${compact(c.customers)} customers / ${units.period}` : 'Input needed', 'vd-sub'));
    const estimated = [m.tam, m.sam, m.som, rev.conservative, rev.base, rev.upside].some(c => c.amount !== null && c.rationale?.kind !== 'sourced');
    return card('Market opportunity',
      el('p', `${units.geography} · US dollars per ${units.period}`, 'vd-muted vd-tight'),
      estimated ? el('p', 'Figures marked Estimate are the analyst’s, built from stated assumptions, not verified data. See how they were built below.', 'vd-note') : null,
      h('div', 'vd-beachhead',
        el('strong', `These figures size the beachhead: ${units.geography}.`),
        el('p', 'They are not the whole opportunity. The same product may reach other regions, adjacent industries and customer types.'),
        a.marketExpansion?.length ? h('div', '', el('h3', 'Larger markets'), claims(a.marketExpansion, sources)) : null),
      funnel,
      el('h3', 'Revenue scenarios'),
      h('div', 'vd-scenarios', scenario('Conservative', rev.conservative), scenario('Base', rev.base), scenario('Upside', rev.upside)),
      h('div', 'vd-two', h('div', '', el('h3', 'Customer pain'), claims(a.opportunity.customerPain, sources)), h('div', '', el('h3', 'Competition'), claims(a.opportunity.competition, sources))),
      a.opportunity.opportunity?.length ? h('div', '', el('h3', 'The opportunity'), claims(a.opportunity.opportunity, sources)) : null,
      h('details', 'vd-assumptions', el('summary', 'How these numbers were built'),
        ...[['TAM', m.tam], ['SAM', m.sam], ['SOM', m.som], ['Conservative', rev.conservative], ['Base', rev.base], ['Upside', rev.upside]].map(([label, c]) => h('div', '', el('strong', label), claims([c.rationale, ...(c.assumptions || [])], sources)))));
  }
  function trancheCard(r, sources) {
    if (r.verdict !== 'fund' || !r.tokenTranche.lineItems.length) return card('Recommended tranche', el('p', 'No tranche yet. A Fund verdict comes with one.', 'vd-muted'), el('h3', 'Reasoning'), claims([r.tokenTranche.expectedReturn], sources));
    const total = r.tokenTranche.totalTokens;
    return card('Recommended tranche',
      h('div', 'vd-total', el('span', 'First tranche', 'vd-stat-label'), h('div', 'vd-stack vd-right', el('strong', tok(total)), el('span', `${r.tokenTranche.lineItems.length} pieces of work`, 'vd-sub'))),
      h('div', 'vd-lines', ...r.tokenTranche.lineItems.map(item => h('div', 'vd-line',
        h('div', 'vd-line-top', h('div', 'vd-work-title', item.workType ? el('span', WORK[item.workType] || item.workType, 'vd-type') : null, el('strong', item.item)), el('span', tok(item.tokens), 'vd-line-amount')),
        h('div', 'vd-track wide', barOf(Math.max(3, Math.round(100 * item.tokens / total)))),
        item.deliverable ? el('p', item.deliverable, 'vd-deliverable') : null,
        el('p', item.rationale, 'vd-sub')))),
      el('h3', 'Expected return'), claims([r.tokenTranche.expectedReturn], sources),
      r.founderCommitments?.length ? h('div', '', el('h3', 'Founder commitments'), h('ul', 'vd-plain', ...r.founderCommitments.map(c => el('li', `${c.action}${c.dueWeek !== null ? ` (week ${c.dueWeek})` : ''}. Done when: ${c.successSignal}`)))) : null);
  }
  function milestones(a, sources) {
    const ms = a.milestones; if (!ms) return null;
    const row = (label, m) => h('div', 'vg-milestone', h('div', 'vg-milestone-head', el('strong', label), el('span', m.earliestWeek !== null ? `Week ${m.earliestWeek}${m.latestWeek !== m.earliestWeek ? `–${m.latestWeek}` : ''}` : 'Timing unknown', 'vd-pill neutral')),
      claims([m.plan], sources), m.dependencies?.length ? el('p', `Depends on: ${m.dependencies.join(', ')}`, 'vd-sub') : null);
    return card('Milestones', el('p', 'Timelines are scenarios, not promises.', 'vd-muted vd-tight'), row('Validation', ms.validation), row('MVP', ms.mvp), row('First user', ms.firstUser), row('First revenue', ms.firstRevenue));
  }
  function reportTab(d) {
    const a = d.assessment?.contentJson, r = a?.recommendation, sources = sourcesOf(d);
    if (!a) return h('div', 'vg-empty-tab', el('p', 'No report yet. It is written when a plan is saved from the chat.', 'vg-muted'), d.isOwner ? btn('Chat with the analyst', openChat, 'vd-btn primary') : null);
    const main = h('div', 'vd-main'), side = h('aside', 'vd-side');
    if (r) main.append(card('Why this verdict', h('div', 'vg-report-verdict', pill(VERDICT[r.verdict] || ['Unknown', 'neutral']), r.tier ? el('span', TIER[r.tier], 'vd-sub') : null), el('p', r.summary, 'vd-lead'), claims(r.rationale, sources)), trancheCard(r, sources));
    if (r?.complianceFlags?.length) main.append(h('section', 'vd-card vd-flags', el('h2', 'Compliance flags'), claims(r.complianceFlags, sources)));
    const f = a.founderFit;
    main.append(market(a, sources),
      card('Founder fit', h('div', 'vd-two',
        h('div', '', el('h3', 'Strengths'), claims(f.rationale, sources)), h('div', '', el('h3', 'Recommended changes'), claims(f.recommendedChanges, sources)),
        h('div', '', el('h3', 'Capability gaps'), claims(f.capabilityGaps, sources)), h('div', '', el('h3', 'Distribution gaps'), claims(f.distributionGaps, sources)))),
      card('Go-to-market',
        h('div', 'vd-two', h('div', '', el('h3', 'Target segment'), claims(a.gtm.targetSegment, sources)), h('div', '', el('h3', 'Channels'), claims(a.gtm.channels, sources))),
        el('h3', 'Experiments'),
        h('ul', 'vd-experiments', ...a.gtm.experiments.map(x => h('li', '', el('span', x.experiment.text), x.suggestedBudget !== null ? el('span', usd(x.suggestedBudget), 'vd-pill neutral') : null)))),
      milestones(a, sources),
      a.financing ? card('Financing', h('div', 'vd-two', h('div', '', el('h3', 'Venture funding'), claims(a.financing.venture, sources)), h('div', '', el('h3', 'Bootstrapping'), claims(a.financing.bootstrapping, sources))), el('h3', 'Profit sharing'), claims(a.financing.profitSharing, sources)) : null,
      card('Risks and uncertainties', claims(a.uncertainties, sources)),
      card('Assumptions', claims(a.assumptions, sources)));
    if (a.missingInputs?.length) side.append(card(r?.verdict === 'fund' ? 'Still to firm up' : 'What would make it a yes', h('ul', 'vd-plain', ...a.missingInputs.map(m => el('li', m)))));
    if (r?.nextSteps?.length) side.append(card('Next steps', h('ol', 'vd-steps', ...r.nextSteps.map(s => el('li', s)))));
    side.append(card('About this report', el('p', `Version ${d.assessment.version}, saved ${date(d.assessment.createdAt)}. ${d.assessment.status === 'provisional' || a.status === 'provisional' ? 'Provisional: some inputs are still unknown.' : 'Ready.'}`, 'vd-muted'),
      el('p', 'Figures and timelines are scenarios, not promises. Founder fit is about experience, access and capacity, never personal worth.', 'vd-sub')));
    return h('div', 'vd-detail-grid vg-report', main, side);
  }

  // ---- deal tab: terms, signing, renegotiation ----------------------------
  function termFields(initial = {}, optional = false) {
    const structure = el('select'); structure.setAttribute('aria-label', 'Deal structure');
    if (optional) structure.append(new Option('No change', ''));
    Object.entries(DEAL).forEach(([k, v]) => structure.append(new Option(v, k)));
    structure.value = initial.structure ?? (optional ? '' : 'revenue_share');
    const numIn = (label, value, step) => { const i = el('input'); i.type = 'number'; i.step = step; i.min = '0'; i.setAttribute('aria-label', label); if (value !== null && value !== undefined) i.value = String(value); return i; };
    const equity = numIn('Equity %', initial.equityPercent, '0.1'), share = numIn('Share %', initial.revenueSharePercent, '0.5'), cap = numIn('Cap multiple', initial.capMultiple, '0.5'), term = numIn('Term in months', initial.termMonths, '1');
    const f = (label, input) => h('label', 'vd-field', el('span', label), input);
    const eqField = f('Equity %', equity), shareField = f('Share %', share), capField = f('Cap (× tranche value)', cap), termField = f('Term (months)', term);
    const sync = () => { const v = structure.value; eqField.hidden = v !== 'equity'; [shareField, capField, termField].forEach(x => { x.hidden = !v || v === 'equity'; }); };
    structure.onchange = sync; sync();
    const n = i => i.value === '' ? null : Number(i.value);
    return {
      node: h('div', 'vd-terms-form', f('Deal', structure), eqField, shareField, capField, termField),
      read: () => {
        const v = structure.value; if (!v) return null;
        return v === 'equity' ? { structure: v, equityPercent: n(equity), revenueSharePercent: null, capMultiple: null, termMonths: null }
          : { structure: v, equityPercent: null, revenueSharePercent: n(share), capMultiple: n(cap), termMonths: n(term) };
      },
    };
  }
  const failToast = error => toast('That did not go through', errorText(error), 'alert');
  function dealTab(d) {
    const ag = d.agreements.current, r = d.assessment?.contentJson?.recommendation, review = reviewing(d);
    if (!ag && !r?.deal) return h('div', 'vg-empty-tab', el('p', 'No deal yet. When the analyst says Fund it proposes terms, and LFG sets the final ones when it approves.', 'vg-muted'));
    if (!ag) return card('Proposed deal', h('div', 'vg-report-verdict', el('span', DEAL[r.deal.structure], 'vd-type'), pill(['Not proposed by LFG yet', 'muted'])),
      el('p', `The analyst recommends ${DEAL[r.deal.structure].toLowerCase()}: ${dealLine(r.deal)}, for a first tranche of ${tok(r.tokenTranche.totalTokens)}.`, 'vd-lead'), el('p', r.deal.rationale, 'vd-muted'),
      el('p', 'LFG proposes the final terms when it approves. Both sides then sign the agreement before any work starts.', 'vd-sub'));
    const box = h('section', 'vd-card vd-deal-open');
    box.append(h('div', 'vd-deal-title', el('h2', 'Deal'), el('span', DEAL[ag.structure], 'vd-type'), pill(AGREEMENT[ag.status] || [ag.status, 'neutral'])), el('p', ag.summary, 'vd-sub'));
    const term = (label, value) => h('div', 'vd-term', el('span', label, 'vd-stat-label'), el('strong', value));
    box.append(h('div', 'vd-terms',
      term('Structure', DEAL[ag.structure]),
      ag.structure === 'equity' ? term('LFG stake', `${ag.equityPercent}%`) : term(ag.structure === 'revenue_share' ? 'Share of revenue' : 'Share of profit', `${ag.revenueSharePercent}%`),
      ag.structure === 'equity' ? null : term('Repayment cap', `${ag.capMultiple}× the tranche value`),
      ag.structure === 'equity' ? null : term('Term', `${ag.termMonths} months`),
      term('Tokens committed', tok(ag.tokensCommitted)),
      term('Version', `v${ag.version}${ag.activatedAt ? ` · active ${date(ag.activatedAt)}` : ''}`)));
    box.append(md(el('div', '', 'vd-agreement'), ag.body));
    const signature = (side, label, signedName, signedAt, canSign) => {
      const block = h('div', `vd-signature${signedAt ? ' signed' : ''}`, el('span', label, 'vd-stat-label'));
      if (signedAt) { block.append(el('strong', signedName, 'vd-signed-name'), el('span', `Signed ${date(signedAt)}`, 'vd-sub')); return block; }
      if (!canSign) { block.append(el('span', ag.status === 'changes_requested' ? 'Waiting for LFG to respond' : 'Not signed yet', 'vd-sub')); return block; }
      const name = el('input'); name.placeholder = 'Type your full name'; name.setAttribute('aria-label', `${label} signature`);
      const consent = el('input'); consent.type = 'checkbox';
      const sign = btn('Sign agreement', async () => {
        if (name.value.trim().length < 2 || !consent.checked) { toast('Not signed yet', 'Type your full name and tick the box to sign.', 'pen'); return; }
        sign.disabled = true;
        try { await api(`/api/venture/agreements/${encodeURIComponent(ag.id)}/sign`, { method: 'POST', body: JSON.stringify({ side, name: name.value.trim(), consent: true }) }); await refreshData(); }
        catch (error) { sign.disabled = false; failToast(error); }
      }, 'vd-btn primary small');
      block.append(name, h('label', 'vd-consent', consent, el('span', `I have read this agreement and agree to it on behalf of ${side === 'founder' ? 'myself as the founder' : 'LFG'}.`)), sign);
      return block;
    };
    box.append(h('div', 'vd-signatures',
      signature('founder', 'Founder', ag.founderSignedName, ag.founderSignedAt, d.isOwner && ag.status === 'awaiting_signatures'),
      signature('lfg', 'LFG', ag.lfgSignedName, ag.lfgSignedAt, d.isAdmin && ag.status === 'awaiting_signatures')));
    const messages = d.agreements.messages, versions = d.agreements.versions;
    if (messages.length || ag.status !== 'active') {
      const thread = h('div', 'vd-thread', el('h3', 'Negotiation'));
      if (!messages.length) thread.append(el('p', 'No change requests. The founder can ask to renegotiate before signing; LFG reviews every request by hand.', 'vd-sub'));
      const KIND = { change_request: 'asked for changes', reply: 'replied', revision: 'revised the terms' };
      for (const m of messages) {
        const proposed = m.proposedTerms && m.proposedTerms.structure ? dealLine(m.proposedTerms) : null;
        thread.append(h('div', `vd-msg ${m.side}`, h('div', 'vd-msg-head', el('strong', m.side === 'lfg' ? 'LFG' : (m.authorName || 'Founder')), el('span', `${KIND[m.kind]} · ${date(m.createdAt)}`, 'vd-sub')), el('p', m.message), proposed ? el('p', `Proposed: ${proposed}`, 'vd-sub') : null));
      }
      if (d.isOwner && ag.status === 'awaiting_signatures' && !ag.founderSignedAt) {
        const text = el('textarea'); text.rows = 3; text.placeholder = 'What would you like to change, and why?'; text.setAttribute('aria-label', 'Change request');
        const fields = termFields({}, true);
        const send = btn('Request changes', async () => {
          if (text.value.trim().length < 5) { toast('Almost', 'Say what you would like to change.', 'pen'); return; }
          send.disabled = true;
          try { const proposed = fields.read(); await api(`/api/venture/agreements/${encodeURIComponent(ag.id)}/changes`, { method: 'POST', body: JSON.stringify({ message: text.value.trim(), ...(proposed ? { proposed } : {}) }) }); await refreshData(); }
          catch (error) { send.disabled = false; failToast(error); }
        }, 'vd-btn small');
        thread.append(h('details', 'vd-renegotiate', el('summary', 'Want different terms? Ask to renegotiate'), el('p', 'LFG reviews requests by hand and replies here, either with revised terms (a new version to sign) or keeping these.', 'vd-sub'), text, el('span', 'Proposed terms (optional)', 'vd-stat-label'), fields.node, send));
      }
      if (review && ag.status === 'changes_requested') {
        const text = el('textarea'); text.rows = 3; text.placeholder = 'Reply to the founder'; text.setAttribute('aria-label', 'Reply to change request');
        const fields = termFields(ag);
        const tokensInput = el('input'); tokensInput.type = 'number'; tokensInput.value = String(ag.tokensCommitted); tokensInput.setAttribute('aria-label', 'Tokens committed');
        const respond = async revise => {
          if (text.value.trim().length < 2) { toast('Almost', 'Write a reply to the founder.', 'pen'); return; }
          try {
            const revised = revise ? { ...fields.read(), tokens: Number(tokensInput.value) || ag.tokensCommitted } : undefined;
            await api(`/api/venture/admin/agreements/${encodeURIComponent(ag.id)}/respond`, { method: 'POST', body: JSON.stringify({ message: text.value.trim(), ...(revised ? { revised } : {}) }) }); await refreshData();
          } catch (error) { failToast(error); }
        };
        thread.append(h('div', 'vd-respond', el('h3', 'Respond to the change request'), text, fields.node, h('label', 'vd-field', el('span', 'Tokens committed'), tokensInput),
          h('div', 'vd-new-actions', btn('Keep current terms', () => respond(false), 'vd-btn small'), btn('Send revised terms', () => respond(true), 'vd-btn primary small'))));
      }
      box.append(thread);
    }
    if (versions.length > 1) box.append(h('details', 'vd-history', el('summary', `Versions (${versions.length})`), ...versions.map(v => el('p', `v${v.version} · ${v.status.replace('_', ' ')} · ${v.summary} · ${date(v.createdAt)}`, 'vd-sub'))));
    return box;
  }

  // ---- reviewers: the binding decision ----------------------------------------
  function decisionPanel(d) {
    const r = d.assessment?.contentJson?.recommendation;
    const box = panel('LFG’s call', 'gavel', 'Reviewers only', 'vg-decide');
    const form = el('form', '', 'vd-decide vg-decide');
    const choice = el('select'); choice.setAttribute('aria-label', 'Decision');
    [['approved', 'Fund: approve a tranche'], ['needs_more_info', 'Not yet: say what would make it a yes'], ['prohibited', 'Not eligible (illegal or harmful)']].forEach(([v, l]) => choice.append(new Option(l, v)));
    const suggested = { fund: 'approved', needs_more_info: 'needs_more_info', decline: 'needs_more_info', prohibited: 'prohibited' };
    choice.value = suggested[r?.verdict] || 'needs_more_info';
    if (d.decision) choice.value = d.decision.decision === 'declined' ? 'needs_more_info' : d.decision.decision;
    const amount = el('input'); amount.type = 'number'; amount.min = '0'; amount.step = '1000'; amount.setAttribute('aria-label', 'Tokens approved');
    amount.value = String(d.decision?.decision === 'approved' ? d.decision.tokensApproved : r?.verdict === 'fund' ? r.tokenTranche.totalTokens : 0);
    const amountNote = el('span', '', 'vd-sub');
    const deal = termFields(d.agreements.current ?? r?.deal ?? {});
    const dealBox = h('div', 'vd-deal-terms', el('span', 'Deal terms (the agreement both sides sign)', 'vd-stat-label'), deal.node);
    const sync = () => { amount.disabled = choice.value !== 'approved'; dealBox.hidden = amount.disabled; if (amount.disabled) amount.value = '0'; amountNote.textContent = Number(amount.value) ? tok(Number(amount.value)) : ''; };
    choice.onchange = sync; amount.oninput = sync; sync();
    const note = el('textarea'); note.rows = 3; note.maxLength = 2000; note.placeholder = 'Note to the founder (they see this). For Not yet, say what would make it a yes.'; note.setAttribute('aria-label', 'Note to the founder');
    if (d.decision?.founderNote) note.value = d.decision.founderNote;
    const internal = el('textarea'); internal.rows = 2; internal.maxLength = 4000; internal.placeholder = 'Internal note (LFG only)'; internal.setAttribute('aria-label', 'Internal note');
    const submit = el('button', d.decision ? 'Update the decision' : 'Record the decision', 'vd-btn primary'); submit.type = 'submit';
    const feedback = el('p', '', 'vd-muted'); feedback.setAttribute('role', 'status');
    const field = (label, input, extra) => h('label', 'vd-field', el('span', label), input, extra || null);
    form.append(
      r ? el('p', `The analyst says ${VERDICT[r.verdict]?.[0] || 'unknown'}${r.verdict === 'fund' ? `, ${tok(r.tokenTranche.totalTokens)}` : ''}. LFG’s decision is the binding one.`, 'vd-sub') : el('p', 'No plan saved yet. You can still record a decision.', 'vd-sub'),
      field('Decision', choice), field('Tokens approved', amount, amountNote), dealBox, note, internal,
      el('p', 'Fund generates the agreement. Work starts only after the founder and LFG both sign it.', 'vd-sub'), submit, feedback);
    form.onsubmit = async e => {
      e.preventDefault(); submit.disabled = true; feedback.textContent = 'Saving…';
      try {
        await api(`/api/venture/admin/conversations/${encodeURIComponent(d.conversation.id)}/decision`, { method: 'POST', body: JSON.stringify({ decision: choice.value, tokensApproved: Number(amount.value) || 0, founderNote: note.value.trim() || undefined, internalNote: internal.value.trim() || undefined, ...(choice.value === 'approved' ? { deal: deal.read() } : {}) }) });
        toast('Decision recorded', DECISION[choice.value][0], 'flag');
        await refreshData();
      } catch (error) { feedback.textContent = errorText(error); submit.disabled = false; }
    };
    box.append(form);
    if (d.decisions.length > 1) box.append(h('details', 'vd-history', el('summary', `Decision history (${d.decisions.length})`), ...d.decisions.map(x => el('p', `${date(x.createdAt)} · ${DECISION[x.decision]?.[0] || x.decision} · ${tok(x.tokensApproved)}${x.internalNote ? ` · ${x.internalNote}` : ''}`, 'vd-sub'))));
    box.append(h('p', 'vg-panel-foot', el('span', 'Work items and results are recorded in the '), link('classic view', `/venture/dashboard?scope=all&v=${encodeURIComponent(d.conversation.id)}`, 'vg-link'), el('span', '.')));
    return box;
  }
  function focusDecision() {
    if (tab !== 'mission') setTab('mission');
    const target = document.getElementById('vg-decide');
    target?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    target?.querySelector('select')?.focus({ preventScroll: true });
  }

  // ---- tabs ---------------------------------------------------------------
  function tabsBar(d) {
    const ag = d.agreements.current, r = d.assessment?.contentJson?.recommendation;
    const needsDeal = ag && ((ag.status === 'awaiting_signatures' && ((d.isOwner && !ag.founderSignedAt) || (reviewing(d) && !ag.lfgSignedAt))) || (ag.status === 'changes_requested' && reviewing(d)));
    const items = [
      ['mission', 'Mission', 'rocket', null],
      ['report', 'Analyst report', 'doc', d.assessment ? `v${d.assessment.version}` : null],
      ['deal', 'Deal', 'pen', ag ? (AGREEMENT[ag.status]?.[0] || null) : r?.deal ? 'Proposed' : null],
      ['log', 'Flight log', 'scroll', d.events.length ? String(d.events.length) : null],
    ];
    const bar = h('div', 'vg-tabs', ...items.map(([key, label, glyph, badge]) => {
      const b = h('button', `vg-tab${tab === key ? ' active' : ''}`, icon(glyph, 15), el('span', label), badge ? el('small', badge) : null, key === 'deal' && needsDeal ? el('i', '', 'vg-tab-alert') : null);
      b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(tab === key));
      b.onclick = () => setTab(key);
      return b;
    }));
    bar.setAttribute('role', 'tablist'); bar.setAttribute('aria-label', 'Mission sections');
    return bar;
  }

  // ---- chat side panel ----------------------------------------------------
  // Founders: the analyst's own chat, framed. Reviewers: the conversation, and an agent to ask.
  const chatBox = h('aside', 'vg-chat'); chatBox.hidden = true; chatBox.setAttribute('aria-label', 'Chat');
  document.body.append(chatBox);
  let chatFor = null, chatReturn = null;
  function openChat() {
    if (!data) return;
    const id = data.conversation.id, review = reviewing(data), key = `${id}:${review}`;
    if (chatFor !== key) { chatFor = key; review ? buildReviewerChat(data) : buildFounderChat(data); }
    if (chatBox.hidden) chatReturn = document.activeElement;
    chatBox.hidden = false; document.body.classList.add('vg-chat-open');
    syncChatButtons();
    chatBox.querySelector('.vg-chat-close')?.focus({ preventScroll: true });
  }
  function closeChat() {
    if (chatBox.hidden) return;
    chatBox.hidden = true; document.body.classList.remove('vg-chat-open');
    syncChatButtons();
    if (chatReturn?.isConnected) chatReturn.focus({ preventScroll: true });
  }
  const syncChatButtons = () => root.querySelectorAll('[data-chat-toggle]').forEach(b => b.setAttribute('aria-expanded', String(!chatBox.hidden)));
  function chatHead(title, sub, extra) {
    const close = h('button', 'vg-chat-close', icon('close', 18)); close.type = 'button'; close.setAttribute('aria-label', 'Close the chat'); close.onclick = closeChat;
    return h('header', 'vg-chat-head', h('span', 'vg-chat-avatar', icon('bot', 18)), h('div', 'vg-chat-title', el('strong', title), el('span', sub, 'vd-sub')), extra, close);
  }
  function buildFounderChat(d) {
    const id = encodeURIComponent(d.conversation.id);
    const full = h('a', 'vg-chat-icon', icon('external', 16)); full.href = `/venture/chat?c=${id}`; full.target = '_top'; full.title = 'Open the chat on its own page'; full.setAttribute('aria-label', 'Open the chat on its own page');
    const frame = el('iframe', '', 'vg-chat-frame'); frame.src = `/venture/chat?c=${id}&embed=1`; frame.title = 'Chat with the venture analyst';
    chatBox.replaceChildren(chatHead('Venture Analyst', d.conversation.title, full), frame);
  }
  function buildReviewerChat(d) {
    const sources = sourcesOf(d), body = el('div', '', 'vg-chat-body');
    const views = { conversation: () => transcript(d, sources), ask: () => askAgent(d, sources) };
    const cache = {};
    const tabs = h('div', 'vg-chat-tabs', ...[['conversation', 'Conversation'], ['ask', 'Ask the agent']].map(([key, label]) => {
      const b = btn(label, () => show(key), 'vg-chat-tab'); b.dataset.view = key; b.setAttribute('role', 'tab'); return b;
    }));
    tabs.setAttribute('role', 'tablist');
    function show(key) {
      cache[key] ??= views[key]();
      body.replaceChildren(cache[key]);
      tabs.querySelectorAll('button').forEach(b => { const on = b.dataset.view === key; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); });
    }
    chatBox.replaceChildren(chatHead(d.owner?.name ? `${d.owner.name}’s venture` : 'Founder’s venture', d.conversation.title), tabs, body);
    show('conversation');
  }
  function transcript(d, sources) {
    const box = el('div', '', 'vg-transcript'); box.append(el('p', 'Loading the conversation…', 'vd-muted'));
    api(`/api/venture/conversations/${encodeURIComponent(d.conversation.id)}`).then(({ messages }) => {
      box.replaceChildren(el('p', 'What the founder and the analyst said. Read only.', 'vd-sub'));
      for (const m of messages.filter(x => x.content && x.role !== 'system')) {
        if (m.role === 'team') { box.append(h('div', 'va-message team', el('span', `LFG team · ${date(m.createdAt)}`, 'va-team-label'), el('p', m.content))); continue; }
        if (m.role === 'user') { box.append(el('div', m.content, 'va-message user')); continue; }
        box.append(md(el('div', '', 'va-message'), m.content, sources));
      }
      if (box.childElementCount < 2) box.append(el('p', 'No messages yet.', 'vd-muted'));
      box.scrollTop = box.scrollHeight;
    }).catch(error => box.replaceChildren(el('p', errorText(error), 'vd-error')));
    return box;
  }
  const SUGGESTIONS = ['How can I help this founder move forward?', 'What is this business, in plain words?', 'What would turn this Not yet into a Fund?', 'Draft a message to the founder'];
  function askAgent(d, sources) {
    const wrap = el('div', '', 'vd-help vg-ask');
    const turns = [];
    const log = el('div', '', 'vd-chat-log'); log.setAttribute('role', 'log'); log.setAttribute('aria-live', 'polite');
    const input = el('textarea'); input.rows = 2; input.maxLength = 4000; input.placeholder = 'Ask anything about this founder’s business…'; input.setAttribute('aria-label', 'Ask the venture agent');
    const askBtn = el('button', 'Ask', 'vd-btn primary'); askBtn.type = 'button';
    const chips = h('div', 'vd-chat-chips', ...SUGGESTIONS.map(q => btn(q, () => ask(q), 'vd-chip')));
    const message = el('textarea'); message.rows = 5; message.maxLength = 4000; message.placeholder = 'Write to the founder as the LFG team, or use one of the agent’s drafts…'; message.setAttribute('aria-label', 'Message to the founder');
    const email = el('input'); email.type = 'checkbox'; email.checked = true;
    const sent = el('p', '', 'vd-sub'); sent.setAttribute('role', 'status');
    const send = el('button', 'Send to founder', 'vd-btn primary'); send.type = 'button';
    let busy = false;
    const bubble = (role, text) => { const b = el('div', '', `vd-chat-msg ${role}`); if (role === 'user') b.textContent = text; else if (text) md(b, text, sources); log.append(b); log.scrollTop = log.scrollHeight; return b; };
    async function ask(text) {
      text = (text ?? input.value).trim();
      if (!text || busy) return;
      busy = true; askBtn.disabled = true; chips.hidden = true; input.value = '';
      turns.push({ role: 'user', content: text }); bubble('user', text);
      const reply = bubble('agent', ''); reply.append(el('span', 'Reading the conversation…', 'vd-sub'));
      let answer = '';
      try {
        const response = await fetch(`/api/venture/admin/conversations/${encodeURIComponent(d.conversation.id)}/chat`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: turns }) });
        if (!response.ok || !response.body) { const e = await response.json().catch(() => ({})); throw Object.assign(new Error(e.error || 'The agent could not answer. Retry in a moment.'), { requestId: e.requestId }); }
        const reader = response.body.getReader(), decoder = new TextDecoder();
        let shown = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          answer += decoder.decode(value, { stream: true });
          if (answer.length - shown > 40) { shown = answer.length; md(reply, answer, sources); log.scrollTop = log.scrollHeight; }
        }
        if (!answer.trim()) throw new Error('The agent returned no answer. Retry in a moment.');
        md(reply, answer, sources);
        turns.push({ role: 'assistant', content: answer });
        reply.append(h('div', 'vd-chat-actions', btn('Use as message to founder', () => { message.value = answer.trim(); message.focus(); }, 'vd-link-btn')));
      } catch (error) { turns.pop(); reply.replaceChildren(el('p', errorText(error), 'vd-error')); }
      finally { busy = false; askBtn.disabled = false; log.scrollTop = log.scrollHeight; input.focus(); }
    }
    askBtn.onclick = () => ask();
    input.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask(); } };
    send.onclick = () => {
      const text = message.value.trim();
      if (!text) { sent.textContent = 'Write a message first.'; message.focus(); return; }
      confirmDialog('Send this to the founder?', `It appears in their chat as a message from the LFG team${email.checked && d.owner?.email ? `, and is emailed to ${d.owner.email}` : ''}. The analyst sees it too.`, 'Send', async () => {
        send.disabled = true; sent.textContent = 'Sending…';
        try {
          const res = await api(`/api/venture/admin/conversations/${encodeURIComponent(d.conversation.id)}/team-message`, { method: 'POST', body: JSON.stringify({ message: text, email: email.checked }) });
          message.value = ''; sent.textContent = res.emailed ? 'Sent, and emailed to the founder.' : 'Sent to the founder’s chat.';
        } catch (error) { sent.textContent = errorText(error); }
        finally { send.disabled = false; }
      });
    };
    wrap.append(el('p', 'The agent has read the whole conversation with this founder. Only LFG reviewers see this.', 'vd-sub'),
      log, chips, h('div', 'vd-chat-input', input, askBtn),
      h('div', 'vd-help-send', el('span', 'Message to the founder, from the LFG team', 'vd-stat-label'), message,
        h('label', 'vd-check', email, el('span', d.owner?.email ? `Also email ${d.owner.email}` : 'Also email the founder')),
        h('div', 'vd-help-actions', send), sent));
    return wrap;
  }
  // The framed chat tells the mission when a plan is saved or a reply lands.
  addEventListener('message', e => {
    if (e.origin !== location.origin || e.data?.source !== 'venture-chat' || !data || e.data.id && e.data.id !== data.conversation.id) return;
    if (e.data.event === 'assessment' || e.data.event === 'turn') refreshData();
    if (e.data.event === 'show') { closeChat(); refreshData().then(() => setTab('mission')); }
  });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !chatBox.hidden && !document.querySelector('dialog[open]')) closeChat(); });

  // ---- save slots and the founders roster -----------------------------------
  // Every venture is a save slot: pick one to play, or start another.
  function slots() {
    if (scope === 'all') return null;
    const active = ventures.filter(v => !v.archivedAt), archived = ventures.length - active.length, canCreate = !limit || limit.canCreate;
    if (active.length < 2 && !archived && !(canCreate && active.length)) return null;
    const row = h('nav', 'vg-slots'); row.setAttribute('aria-label', 'Your ventures');
    for (const v of active) {
      const flags = clearedFlags(facts(v)), cur = currentStage(flags);
      const slot = h('a', `vg-slot${v.id === selected ? ' active' : ''}`,
        h('span', 'vg-pips', ...flags.map((ok, i) => el('i', '', ok ? 'done' : i === cur ? 'now' : ''))),
        el('strong', v.title),
        el('span', stageText(cur), 'vd-sub'));
      slot.href = url(v.id, 'mission');
      if (v.id === selected) slot.setAttribute('aria-current', 'page');
      slot.onclick = e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); if (v.id !== selected) go(v.id); };
      row.append(slot);
    }
    if (canCreate && active.length) { const add = h('button', 'vg-slot new', icon('plus', 18), el('strong', 'New venture'), el('span', 'Empty slot', 'vd-sub')); add.type = 'button'; add.onclick = newVentureDialog; row.append(add); }
    if (archived) row.append(link(`Archived (${archived})`, '/venture/dashboard', 'vg-link vg-slot-archived'));
    return row;
  }
  const lfgStatus = v => v.deal && AGREEMENT[v.deal.status] ? AGREEMENT[v.deal.status] : v.decision ? DECISION[v.decision.decision] : v.assessment?.verdict ? ['Your call', 'info'] : ['Pitching', 'muted'];
  const ROSTER = [
    ['all', 'All', () => true],
    ['call', 'Your call', v => !v.decision && Boolean(v.assessment?.verdict) && v.assessment.verdict !== 'prohibited'],
    ['notyet', 'Not yet', v => isNotYet(v.decision?.decision || v.assessment?.verdict)],
    ['signing', 'Signing', v => ['awaiting_signatures', 'changes_requested'].includes(v.deal?.status)],
    ['building', 'Building', v => v.progress.total > 0],
    ['pitching', 'Pitching', v => !v.assessment],
    ['quiet', 'Gone quiet', v => v.engagement?.engagement === 'quiet'],
    ['dropped', 'Dropped off', v => v.engagement?.engagement === 'dropped'],
    ['blocked', 'Not eligible', v => (v.decision?.decision || v.assessment?.verdict) === 'prohibited'],
    ['archived', 'Archived', v => Boolean(v.archivedAt)],
  ];
  const rosterMatch = (key, v) => key === 'archived' ? Boolean(v.archivedAt) : !v.archivedAt && ROSTER.find(f => f[0] === key)[2](v);
  function paintRoster() {
    document.title = 'All founders | LFG Ventures';
    const active = ventures.filter(v => !v.archivedAt);
    const founders = new Set(active.map(v => v.owner?.email || v.id)).size;
    const stat = (label, value, hint) => h('div', 'vg-rstat', el('span', label, 'vg-kicker'), el('strong', value), hint ? el('span', hint, 'vd-sub') : null);
    const callCount = active.filter(ROSTER[1][2]).length;
    const stats = h('div', 'vg-rstats',
      stat('Founders', String(founders), `${active.length} active venture${active.length === 1 ? '' : 's'}`),
      stat('Your call', String(callCount), callCount ? 'Plans waiting for Fund or Not yet' : 'Nothing waiting'),
      stat('Building', String(active.filter(v => v.progress.total > 0).length), `${active.reduce((s, v) => s + v.progress.shipped, 0)} pieces shipped`),
      stat('Tokens approved', compact(active.reduce((s, v) => s + (v.tokensApproved || 0), 0)), `${compact(active.reduce((s, v) => s + v.progress.tokensSpent, 0))} burned`));
    const chips = h('div', 'vd-chips', ...ROSTER.map(([key, label]) => {
      const count = ventures.filter(v => rosterMatch(key, v)).length;
      if (key !== 'all' && !count) return null;
      const chip = btn('', () => { rosterFilter = key; paintRoster(); }, `vd-chip${rosterFilter === key ? ' active' : ''}`);
      chip.append(el('span', label), el('span', String(count), 'vd-chip-count')); chip.setAttribute('aria-pressed', String(rosterFilter === key));
      return chip;
    }));
    const shown = ventures.filter(v => rosterMatch(rosterFilter, v));
    const rows = h('div', 'vg-roster', ...shown.map(v => {
      const flags = clearedFlags(facts(v)), cur = currentStage(flags), name = v.owner?.name || v.owner?.email || 'Founder';
      const initials = name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(s => s[0].toUpperCase()).join('');
      const row = h('a', 'vg-rrow',
        h('span', 'vg-avatar', initials || '?'),
        h('div', 'vg-rrow-who', el('strong', name), v.owner?.email && v.owner.email !== name ? el('span', v.owner.email, 'vd-sub') : null),
        h('div', 'vg-rrow-what', el('strong', v.title), el('span', v.assessment?.summary || 'Still talking with the analyst', 'vd-sub vd-clamp')),
        h('div', 'vg-rrow-stage', h('span', 'vg-pips', ...flags.map((ok, i) => el('i', '', ok ? 'done' : i === cur ? 'now' : ''))), el('span', cur >= STAGES.length ? 'All cleared' : STAGES[cur].name, 'vd-sub')),
        h('div', 'vg-rrow-status', pill(lfgStatus(v)), v.assessment?.verdict ? el('span', `Analyst: ${VERDICT[v.assessment.verdict]?.[0] || v.assessment.verdict}`, 'vd-sub') : null),
        h('div', 'vg-rrow-end', v.engagement ? el('span', ENGAGEMENT[v.engagement.engagement]?.[0] || '', `vd-dot ${ENGAGEMENT[v.engagement.engagement]?.[1] || ''}`) : null, el('span', ago(v.updatedAt), 'vd-sub')));
      row.href = url(v.id, 'mission');
      row.onclick = e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); go(v.id); };
      return row;
    }));
    root.replaceChildren(scopeBar(),
      h('div', 'vg-head', h('div', '', el('h1', 'Every founder’s mission'), h('div', 'vg-head-tags', el('span', 'Reviewer view', 'vg-chip strong'), el('span', 'Open a mission to see its map, report, deal and conversation', 'vg-chip')))),
      stats, chips,
      shown.length ? rows : h('div', 'vg-empty-tab', el('p', ventures.length ? 'No ventures match this filter.' : 'No ventures yet. When founders talk to the analyst, their missions appear here.', 'vg-muted')));
  }

  // ---- paint --------------------------------------------------------------
  function paint() {
    hud();
    if (!data) return scope === 'all' ? paintRoster() : paintStart();
    const d = data, r = d.assessment?.contentJson?.recommendation, review = reviewing(d);
    const f = facts(null, d), flags = clearedFlags(f), cur = currentStage(flags);
    if (focus === null) focus = Math.min(cur, STAGES.length - 1);
    if (tab === 'deal' && !d.agreements.current && !r?.deal) tab = 'mission';
    document.title = `${d.conversation.title} | LFG Ventures`;
    const chatBtn = d.conversation.archivedAt && !review ? null : h('button', 'vd-btn primary vg-chat-btn', icon('chat', 16), el('span', review ? 'Conversation' : 'Chat with the analyst'));
    if (chatBtn) { chatBtn.type = 'button'; chatBtn.dataset.chatToggle = ''; chatBtn.setAttribute('aria-expanded', String(!chatBox.hidden)); chatBtn.onclick = () => chatBox.hidden ? openChat() : closeChat(); }
    const back = scope === 'all' ? link('← All founders', url(null), 'vg-back') : null;
    if (back) back.onclick = e => { e.preventDefault(); go(null); };
    const owner = review && d.owner ? h('span', 'vg-chip', icon('users', 13), el('span', [d.owner.name, d.owner.email].filter(Boolean).join(' · '))) : null;
    const head = h('div', 'vg-head',
      h('div', '', back, el('h1', d.conversation.title),
        h('div', 'vg-head-tags',
          el('span', stageText(cur), 'vg-chip strong'),
          r ? el('span', `Analyst: ${VERDICT[r.verdict]?.[0] || r.verdict}`, `vg-chip verdict ${VERDICT[r.verdict]?.[1] || ''}`) : null,
          d.progress.week ? el('span', `Week ${d.progress.week}`, 'vg-chip') : null,
          review ? owner : el('span', `${num(xpOf(f))} XP earned here`, 'vg-chip gold'),
          review && d.engagement ? el('span', ENGAGEMENT[d.engagement.engagement]?.[0] || '', `vg-chip dot ${ENGAGEMENT[d.engagement.engagement]?.[1] || ''}`) : null)),
      h('div', 'vg-head-actions', chatBtn));
    let body;
    if (tab === 'report') body = reportTab(d);
    else if (tab === 'deal') body = dealTab(d);
    else if (tab === 'log') body = flightLog(d, true);
    else {
      const main = h('div', 'vg-col', verdictPanel(d), quests(d), crew(d, r), flightLog(d, false));
      const side = h('aside', 'vg-col', review ? decisionPanel(d) : null, fuel(d, r), scoreboard(d), review ? null : trophyCase(trophiesFor(d, f)));
      body = h('div', 'vg-grid', main, side);
    }
    root.replaceChildren(...[scopeBar(), slots(), head, map(flags, cur), banner(moveFor(d, f, cur), d), tabsBar(d), h('div', 'vg-tabpanel', body),
      el('p', review ? 'You are viewing this mission as an LFG reviewer. The founder sees the same map, verdict and report, without the reviewer panel.' : 'XP, levels and trophies are worked out from your venture’s real progress: saved plans, signed deals, shipped work, finished quests and revenue. They never change your agreement or your funding. Market figures and timelines in the report are scenarios, not promises.', 'vg-footnote')].filter(Boolean));
  }
  // No active venture: the same map, with the rocket still on the pad.
  function paintStart() {
    document.title = 'Mission | LFG Ventures';
    const flags = STAGES.map(() => false), archived = ventures.filter(v => v.archivedAt).length;
    if (focus === null) focus = 0;
    const move = { who: 'you', title: 'Start your first venture', text: 'Describe your idea and the analyst takes it from there: the opportunity, your edge, and whether LFG should fund it now with tokens or what would make it a yes.', action: ['Start a venture', newVentureDialog], hint: archived ? `You have ${archived} archived venture${archived === 1 ? '' : 's'}. Restore one from the classic view to pick it back up.` : null };
    root.replaceChildren(...[scopeBar(), slots(),
      h('div', 'vg-head', h('div', '', el('h1', 'Your mission starts here'), h('div', 'vg-head-tags', el('span', 'Seven stages from idea to the next tranche', 'vg-chip strong')))),
      map(flags, 0), banner(move, null),
      el('p', 'LFG invests tokens and the agent work they pay for, not cash. Each tranche funds one milestone, and results unlock the next.', 'vg-footnote')].filter(Boolean));
  }

  load();
})();
