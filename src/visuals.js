/* Cute Clock 1.4.3 visuals:
 *  - Coffee cup on the Clock page that fills up during a break (full at your break limit).
 *  - Alarm buddy mascot on the Clock page while idle, and on empty lists ("No shifts yet").
 *  - Month heat map: calendar days shaded by hours worked (the calendar in the newer skins, and a
 *    one-row strip on the Month page of the glitter skins, which have no calendar).
 * Reads the same saved data as the rest of the page; never writes anything. */
(function () {
  'use strict';
  const app = document.getElementById('app');
  const core = window.CuteClockCalendarCore;
  if (!app || !core) return;
  const byId = (id) => document.getElementById(id);
  const TIME = 'cuteClock.timeData.v1';
  const HOUR = 3600000, MIN = 60000;
  const settings = () => (window.CuteClockExtras && window.CuteClockExtras.settings()) || { breakMinutes: 30, goalHours: 8 };
  function readData() {
    try { const d = JSON.parse(localStorage.getItem(TIME) || 'null'); return d && typeof d === 'object' ? d : { sessions: [], activeSession: null }; }
    catch (_) { return { sessions: [], activeSession: null }; }
  }
  const words = (ms) => { const m = Math.floor(ms / MIN), h = Math.floor(m / 60); return h ? `${h} h ${m % 60} min` : `${m} min`; };

  /* ---------- Clock page: mascot while idle, coffee cup on a break ---------- */
  const panel = document.querySelector('.timer-panel');
  const art = document.createElement('div');
  art.id = 'ccTimerArt'; art.className = 'cc-timer-art'; art.setAttribute('aria-hidden', 'true');
  art.innerHTML = `
    <img class="cc-art-mascot" src="../assets/mascot.svg" alt="">
    <div class="cc-art-cup">
      <svg viewBox="0 0 64 64" width="64" height="64">
        <defs><clipPath id="ccCupInside"><path d="M13 22 h34 l-3 28 a6 6 0 0 1 -6 5 h-16 a6 6 0 0 1 -6 -5 z"/></clipPath></defs>
        <g class="cc-steam" fill="none" stroke-width="2.4" stroke-linecap="round">
          <path d="M24 17 q-3 -4 0 -8 q3 -4 0 -8"/><path d="M32 17 q-3 -4 0 -8 q3 -4 0 -8"/><path d="M40 17 q-3 -4 0 -8 q3 -4 0 -8"/>
        </g>
        <g clip-path="url(#ccCupInside)">
          <rect class="cc-cup-bg" x="10" y="20" width="40" height="38"/>
          <rect id="ccCupFill" class="cc-cup-fill" x="10" y="55" width="40" height="0"/>
        </g>
        <path class="cc-cup-line" d="M13 22 h34 l-3 28 a6 6 0 0 1 -6 5 h-16 a6 6 0 0 1 -6 -5 z" fill="none" stroke-width="3" stroke-linejoin="round"/>
        <path class="cc-cup-line" d="M46 28 h4 a6 6 0 0 1 0 12 h-5" fill="none" stroke-width="3" stroke-linecap="round"/>
        <path class="cc-cup-line" d="M8 59 h44" stroke-width="3" stroke-linecap="round"/>
      </svg>
      <span id="ccCupText" class="cc-cup-text"></span>
    </div>`;
  if (panel) panel.insertBefore(art, panel.firstChild);

  function updateClockArt() {
    const data = readData(), live = data.activeSession;
    const status = live && live.status === 'break' ? 'break' : live && live.status === 'running' ? 'running' : 'idle';
    app.classList.toggle('cc-state-break', status === 'break');
    app.classList.toggle('cc-state-idle', status === 'idle');
    art.dataset.show = status === 'break' ? 'cup' : status === 'idle' ? 'mascot' : '';
    if (status !== 'break') return;
    const limit = Math.max(1, Number(settings().breakMinutes) || 30) * MIN;
    const elapsed = Math.max(0, Date.now() - Number(live.segmentStartedAt || Date.now()));
    const share = Math.min(1, elapsed / limit);
    const fill = byId('ccCupFill');
    if (fill) { const h = 33 * share; fill.setAttribute('y', String(55 - h)); fill.setAttribute('height', String(h)); }
    art.classList.toggle('over', elapsed >= limit);
    const text = byId('ccCupText');
    if (text) text.textContent = elapsed >= limit ? `Over your ${words(limit)} break` : `${words(elapsed)} of ${words(limit)}`;
  }

  /* ---------- Mascot on empty lists ---------- */
  const EMPTY = '.empty-history, .timesheet-empty, .tax-empty';
  function decorateEmpty(root) {
    for (const el of root.querySelectorAll(EMPTY)) {
      if (el.querySelector('.cc-empty-mascot')) continue;
      const img = document.createElement('img');
      img.className = 'cc-empty-mascot'; img.src = '../assets/mascot-sleepy.svg'; img.alt = '';
      el.prepend(img); el.classList.add('cc-has-mascot');
    }
  }
  function decorateWeek() {
    const insight = document.querySelector('#ccWeekView .cc-x-insight, .cc-x-insight');
    if (!insight || insight.querySelector('.cc-empty-mascot')) return;
    if (!/No paid time/.test(insight.textContent)) return;
    const img = document.createElement('img');
    img.className = 'cc-empty-mascot'; img.src = '../assets/mascot-sleepy.svg'; img.alt = '';
    insight.prepend(img); insight.classList.add('cc-has-mascot');
  }
  new MutationObserver(() => { decorateEmpty(document); decorateWeek(); })
    .observe(app, { childList: true, subtree: true });

  /* ---------- Heat map ---------- */
  function monthNow() {
    const m = /^(\d{4})-(\d{2})$/.exec(app.dataset.selectedMonth || '');
    if (m) return { year: +m[1], month: +m[2] - 1 };
    const d = new Date(); return { year: d.getFullYear(), month: d.getMonth() };
  }
  // 0 = nothing; 1-4 = share of your shift goal (under a quarter, half, almost, goal or more).
  function level(paidMs) {
    if (!paidMs) return 0;
    const goal = Math.max(1, Number(settings().goalHours) || 8) * HOUR, share = paidMs / goal;
    return share >= 1 ? 4 : share >= .5 ? 3 : share >= .25 ? 2 : 1;
  }
  const hoursLabel = (ms) => { const m = Math.round(ms / MIN); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };

  // Newer skins: shade the existing calendar.
  function shadeCalendar() {
    const grid = byId('calendarGrid');
    if (!grid || !app.classList.contains('new-skin')) return;
    const { year, month } = monthNow();
    const days = core.report(readData(), year, month, Date.now()).days;
    for (const cell of grid.children) {
      const day = days.get(cell.dataset.date);
      const lv = cell.classList.contains('outside') ? 0 : level(day && day.paidMs);
      if (cell.dataset.heat !== String(lv)) cell.dataset.heat = String(lv);
    }
  }

  // Glitter skins: a one-row strip on the Month page.
  const strip = document.createElement('section');
  strip.className = 'cc-heat'; strip.setAttribute('aria-label', 'Hours worked each day this month');
  strip.innerHTML = `<div class="cc-heat-head"><span>Hours each day</span><span class="cc-heat-key" aria-hidden="true">less
    <i data-heat="0"></i><i data-heat="1"></i><i data-heat="2"></i><i data-heat="3"></i><i data-heat="4"></i> goal</span></div>
    <div class="cc-heat-row" role="list"></div>`;
  const summary = document.querySelector('#monthlyView .monthly-summary');
  if (summary) summary.insertAdjacentElement('afterend', strip);
  let stripKey = '';
  function drawStrip() {
    if (!summary || app.classList.contains('new-skin')) return;
    const { year, month } = monthNow(), now = Date.now();
    const days = core.report(readData(), year, month, now).days;
    const count = new Date(year, month + 1, 0).getDate(), today = core.key(now);
    const cells = [];
    for (let d = 1; d <= count; d++) {
      const date = core.key(new Date(year, month, d)), day = days.get(date), paid = day ? day.paidMs : 0;
      const weekend = [0, 6].includes(new Date(year, month, d).getDay());
      const label = new Date(year, month, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) +
        (paid ? ` · ${hoursLabel(paid)} paid` : ' · no work');
      cells.push(`<span role="listitem" data-heat="${level(paid)}" class="${date === today ? 'today' : ''}${weekend ? ' weekend' : ''}" title="${label}" aria-label="${label}">${d === 1 || d % 5 === 0 ? `<b>${d}</b>` : ''}</span>`);
    }
    const html = cells.join('');
    if (html === stripKey) return;
    stripKey = html;
    strip.querySelector('.cc-heat-row').innerHTML = html;
    strip.querySelector('.cc-heat-row').style.setProperty('--days', count);
  }

  function tick() {
    updateClockArt();
    if (app.classList.contains('view-monthly')) { shadeCalendar(); drawStrip(); }
  }
  tick();
  setInterval(tick, 1000);
  window.addEventListener('storage', tick);
  window.addEventListener('cute-clock-team-remote', tick);
  document.addEventListener('click', () => setTimeout(tick, 60), true);
  decorateEmpty(document);
})();
