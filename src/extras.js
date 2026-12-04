/* Cute Clock 1.4.0 extras.
 *  - Monthly page: Month / Week / Taxes switcher (the old Taxes tab is folded in here).
 *  - Settings tab with a Windows 11-style layout: Appearance (skin picker, follow Windows
 *    light/dark, accent colour, size), Shift & reminders, Keyboard shortcuts, Mini widget, What's new.
 *  - Reminders, global shortcuts, taskbar progress, mini widget buttons and break display.
 * Reads the saved shift data directly and presses the app's own buttons, so undo, team sync
 * and every skin keep working as before. */
(function () {
  'use strict';
  const byId = (id) => document.getElementById(id);
  const app = byId('app');
  if (!app) return;

  const bridge = window.cuteClockExtras || null;
  const TIME_KEY = 'cuteClock.timeData.v1';
  const SEEN_KEY = 'cuteClock.lastSeenVersion';
  const FIRED_KEY = 'cuteClock.reminders.v1';
  const UNDO_STACK = 'cuteClock.undoStack.v1';
  const THEME_KEY = 'cuteClock.themeIndex';
  const HOUR = 3600000;
  const VERSION = (bridge && bridge.version) || '';

  const SKINS = [
    { name: 'Glitter Cheetah', note: 'Pink leopard chrome' },
    { name: 'Y2K Bubble', note: 'Pastel lilac bubbles' },
    { name: 'Glitter Goth', note: 'Black and hot pink' },
    { name: 'Digital Future', note: 'Neon blue circuitry' },
    { name: 'Classic Matte', note: 'Black and silver' },
    { name: 'Clean Minimal', note: 'Light, simple, accent colour' },
    { name: 'Clean Minimal Dark', note: 'Dark, simple, accent colour' }
  ];
  const ACCENTS = [
    ['rose', 'Rose', '#e0457b'], ['violet', 'Violet', '#7c3aed'], ['blue', 'Blue', '#2563eb'], ['teal', 'Teal', '#0d9488'],
    ['green', 'Green', '#16a34a'], ['orange', 'Orange', '#ea580c'], ['graphite', 'Graphite', '#52525b']
  ];

  const CHANGELOG = [
    { version: '1.4.5', title: 'Breaks in your colours', items: [
      'On a break, the mini widget now uses your skin’s colour instead of amber, and flashes in that colour once the break runs long.'
    ] },
    { version: '1.4.4', title: 'A smarter Undo', items: [
      'Ctrl+Z in a text box now undoes your typing, not the last app action.',
      'Switching pages no longer fills up Undo, so a deleted shift can still be brought back after you look around.',
      'Undo works on the Settings and Week pages and takes you back to where the change was made.',
      'Choosing a skin in Settings can be undone.'
    ] },
    { version: '1.4.3', title: 'Cosier, clearer and safer', items: [
      'A coffee cup on the Clock page fills up during your break, full at your break limit.',
      'The calendar is shaded by how many hours you worked each day. The glitter skins get a strip of days on the Month page.',
      'Alarm buddy keeps you company while you are clocked out and on empty pages.',
      'Shifts you add by hand or change later are marked on the Timesheet, PDF, CSV and weekly email.',
      'Carry over only shows hours saved under your own email.',
      'New: Remove my data from this PC, in the Team box and Settings › Team.',
      'Tidier screens: buttons you can’t press are dimmed, Add Session is in every skin, break times show AM/PM, and times use the same format everywhere.'
    ] },
    { version: '1.4.2', title: 'Your old hours come back on their own', items: [
      'If you used the old team login with the same email as your new Cute Clock login, your saved hours are now brought over automatically, and a note tells you how many shifts came across.',
      'If anything needs a decision, such as a different email or a shift that differs between the two, the Carry over button in Settings › Team & weekly email still does it by hand.'
    ] },
    { version: '1.4.1', title: 'A new icon', items: [
      'Cute Clock has a new icon, a smiling pink alarm clock, on the taskbar, Start menu, tray and desktop shortcut.',
      'Weekly timesheets now arrive as one email with everyone\'s PDF attached, titled like "Cute Clock Timesheets - Nov. 30 to Dec. 6".'
    ] },
    { version: '1.4.0', title: 'Settings, reminders, shortcuts and more', items: [
      'A new Settings tab, laid out like Windows Settings.',
      'Appearance: pick any skin from previews, use one skin for Windows light mode and another for dark mode, choose an accent colour for the Clean Minimal skins, and make everything smaller or larger.',
      'Monthly is now Financials, with Month, Week and Taxes in one place. Week runs Monday to Sunday, like the pay period, and shows paid hours per day, earnings, shift count, average shift and your busiest day.',
      'A new team system. Everyone creates their own Cute Clock login, and team admins approve people, make others admins and choose who gets the weekly timesheet email, all in Settings › Team & weekly email.',
      'Weekly timesheets are now emailed from the team\'s own address, cuteclocktimesheet@gmail.com, so they no longer depend on one person\'s Gmail. Use Carry over in Settings to bring hours from the old team login.',
      'Reminders: a notification when you reach your shift goal, when a break runs long, and when it looks like you forgot to clock out.',
      'Keyboard shortcuts that work from anywhere: Ctrl+Alt+C clocks in or out, Ctrl+Alt+B starts or ends a break, Ctrl+Alt+K shows or hides Cute Clock.',
      'The mini widget has Clock In/Out and Break buttons. On a break it turns amber and counts the break, and it flashes once the break runs long.',
      'Mini widget options: choose its corner, how see-through it is, and whether it shows time or earnings.',
      'Clean Minimal Dark, a dark version of the default look.',
      'Your taskbar icon fills up as you work toward your shift goal and turns yellow on breaks.',
      'The maximize button now fills the screen.'
    ] },
    { version: '1.3.0', title: 'Clean Minimal', items: ['A new, cleaner default look. All the other skins are still available.'] },
    { version: '1.2.0', title: 'Automatic updates', items: ['Cute Clock now updates itself. New versions download in the background and install on restart.'] }
  ];

  const DEFAULTS = {
    goalHours: 8, remindLongShift: true, remindLongBreak: true, breakMinutes: 30, remindForgot: true, forgotHours: 10,
    hotkeys: true, taskbarProgress: true, skinMode: 'manual', lightSkin: 5, darkSkin: 6, accent: 'rose', uiScale: 1,
    miniCorner: 'bottom-right', miniOpacity: 100, miniShow: 'time'
  };
  let config = bridge ? bridge.get() : { settings: { ...DEFAULTS }, hotkeys: {}, hotkeyStatus: {} };
  const settings = () => config.settings;
  function update(patch) {
    if (bridge) config = bridge.set(patch);
    else config.settings = { ...config.settings, ...patch };
    applyLook();
    tick();
  }

  // ---------- Data ----------
  function readData() {
    try {
      const data = JSON.parse(localStorage.getItem(TIME_KEY) || 'null');
      return data && typeof data === 'object' ? data : { sessions: [], activeSession: null };
    } catch (_) { return { sessions: [], activeSession: null }; }
  }
  const segs = (list) => (Array.isArray(list) ? list : [])
    .map((s) => ({ start: Number(s && s.start), end: Number(s && s.end) }))
    .filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end) && s.end >= s.start);
  const clip = (start, end, left, right) => Math.max(0, Math.min(end, right) - Math.max(start, left));

  function activeInfo(data, now) {
    const a = data && data.activeSession;
    if (!a || (a.status !== 'running' && a.status !== 'break')) return null;
    const segStart = Number(a.segmentStartedAt), startedAt = Number(a.startedAt);
    if (!Number.isFinite(segStart) || !Number.isFinite(startedAt)) return null;
    const paidClosed = segs(a.paidSegments).reduce((t, s) => t + s.end - s.start, 0);
    return {
      id: String(a.id || startedAt), status: a.status, startedAt, segStart,
      rate: Math.max(0, Number(a.hourlyRate) || 0),
      paidMs: paidClosed + (a.status === 'running' ? Math.max(0, now - segStart) : 0),
      breakOpenMs: a.status === 'break' ? Math.max(0, now - segStart) : 0
    };
  }

  // Paid time and earnings inside [left, right), counting a running shift up to now.
  function paidBetween(data, left, right, now) {
    let ms = 0, gross = 0, shifts = 0;
    for (const s of Array.isArray(data.sessions) ? data.sessions : []) {
      const rate = Math.max(0, Number(s && s.hourlyRate) || 0);
      const list = segs(s && s.paidSegments);
      let part = list.reduce((t, g) => t + clip(g.start, g.end, left, right), 0);
      if (!list.length && Number(s && s.startedAt) >= left && Number(s && s.startedAt) < right) part = Math.max(0, Number(s.paidMs) || 0);
      ms += part; gross += part / HOUR * rate;
      if (Number(s && s.startedAt) >= left && Number(s && s.startedAt) < right) shifts += 1;
    }
    const a = data.activeSession;
    if (a && (a.status === 'running' || a.status === 'break')) {
      const rate = Math.max(0, Number(a.hourlyRate) || 0);
      let part = segs(a.paidSegments).reduce((t, g) => t + clip(g.start, g.end, left, right), 0);
      if (a.status === 'running') part += clip(Number(a.segmentStartedAt), now, left, right);
      ms += part; gross += part / HOUR * rate;
      if (Number(a.startedAt) >= left && Number(a.startedAt) < right) shifts += 1;
    }
    return { ms, gross, shifts };
  }

  const money = (v) => Number(v || 0).toLocaleString(undefined, { style: 'currency', currency: 'USD' });
  // 1.4.3: same hh:mm:ss as the Monthly and Timesheet pages; short h:mm for chart labels.
  const hoursText = (ms) => { const m = Math.round(ms / 60000); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
  const clockText = (ms) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };
  const durationWords = (ms) => {
    const m = Math.round(ms / 60000), h = Math.floor(m / 60);
    return h ? `${h} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`;
  };
  const timeOfDay = (t) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const startOfWeek = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; }; // Monday–Sunday, same as the pay period and weekly email
  const addDays = (date, n) => { const d = new Date(date); d.setDate(d.getDate() + n); return d; };
  const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const svg = (paths, size = 18) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const ICONS = {
    appearance: svg('<circle cx="13.5" cy="6.5" r="1.5"/><circle cx="17.5" cy="10.5" r="1.5"/><circle cx="8.5" cy="7.5" r="1.5"/><circle cx="6.5" cy="12.5" r="1.5"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.6-.75 1.6-1.69 0-.44-.18-.84-.44-1.13-.29-.29-.44-.65-.44-1.13a1.64 1.64 0 0 1 1.67-1.67h2c3.05 0 5.56-2.5 5.56-5.55C21.97 6.01 17.46 2 12 2z"/>'),
    shift: svg('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>'),
    keys: svg('<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>'),
    mini: svg('<rect x="2" y="4" width="20" height="16" rx="2"/><rect x="12" y="12" width="8" height="6" rx="1"/>'),
    news: svg('<path d="M12 3l1.9 5.8H20l-4.9 3.6 1.9 5.8-5-3.6-5 3.6 1.9-5.8L4 8.8h6.1z"/>'),
    team: svg('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>'),
    mail: svg('<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>'),
    chevron: svg('<path d="m9 18 6-6-6-6"/>', 16),
    back: svg('<path d="m15 18-6-6 6-6"/>', 18),
    skin: svg('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/>'),
    sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>'),
    drop: svg('<path d="M12 2.7 5.6 9.1a8 8 0 1 0 12.8 0z"/>'),
    size: svg('<path d="M4 7V4h16v3M9 20h6M12 4v16"/>'),
    goal: svg('<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>'),
    bar: svg('<rect x="2" y="9" width="20" height="6" rx="3"/><path d="M6 12h6"/>'),
    coffee: svg('<path d="M17 8h1a4 4 0 1 1 0 8h-1M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><path d="M6 2v2M10 2v2M14 2v2"/>'),
    alarm: svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M5 3 2 6M22 6l-3-3"/>'),
    corner: svg('<path d="M15 3h6v6M9 21H3v-6"/>'),
    eye: svg('<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>'),
    dollar: svg('<path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>')
  };

  // Save/restore the undo stack around navigation we do on the user's behalf.
  function withoutUndo(action) {
    const stack = sessionStorage.getItem(UNDO_STACK);
    try { action(); } finally {
      if (stack === null) sessionStorage.removeItem(UNDO_STACK); else sessionStorage.setItem(UNDO_STACK, stack);
    }
  }

  // ---------- Page scaffolding ----------
  const tabs = byId('viewTabs');
  const taxesTab = byId('taxesTab'), monthlyTab = byId('monthlyTab'), clockTab = byId('clockTab');
  if (taxesTab) taxesTab.classList.add('cc-folded-tab'); // Taxes now lives inside Monthly

  const settingsTab = document.createElement('button');
  settingsTab.id = 'settingsTab'; settingsTab.type = 'button'; settingsTab.className = 'view-tab';
  settingsTab.setAttribute('aria-selected', 'false');
  settingsTab.innerHTML = `<img class="cc-icon" src="../assets/icons/settings.svg" alt="" aria-hidden="true" />Settings`;
  const afterTimesheet = byId('timesheetTab');
  tabs.insertBefore(settingsTab, afterTimesheet ? afterTimesheet.nextSibling : null);

  const moneyNav = document.createElement('nav');
  moneyNav.id = 'ccMoneyNav'; moneyNav.className = 'cc-subnav no-drag'; moneyNav.setAttribute('aria-label', 'Financials sections');
  moneyNav.innerHTML = '<button type="button" data-sub="month">Month</button><button type="button" data-sub="week">Week</button><button type="button" data-sub="taxes">Taxes</button>';
  app.appendChild(moneyNav);

  const weekView = document.createElement('section');
  weekView.id = 'ccWeekView'; weekView.className = 'cc-page cc-week no-drag'; weekView.setAttribute('aria-label', 'This week');
  app.appendChild(weekView);

  const settingsView = document.createElement('section');
  settingsView.id = 'ccSettingsView'; settingsView.className = 'cc-page cc-settings no-drag'; settingsView.setAttribute('aria-label', 'Settings');
  app.appendChild(settingsView);

  // The new pages copy the size and panel look of the Taxes page in the current skin.
  function measureReference() {
    const ref = byId('taxesView') || app.querySelector('.taxes-view');
    if (!ref) return null;
    // Measure without the sub-navigation offset, whatever page is showing.
    const hadMoney = app.classList.contains('cc-money');
    app.classList.add('cc-measure'); app.classList.remove('cc-money');
    const box = { top: ref.offsetTop, left: ref.offsetLeft, width: ref.offsetWidth, height: ref.offsetHeight };
    const cs = getComputedStyle(ref);
    const look = { background: cs.background, border: cs.border, borderRadius: cs.borderRadius, boxShadow: cs.boxShadow, padding: cs.padding };
    app.classList.remove('cc-measure'); if (hadMoney) app.classList.add('cc-money');
    return { box, look };
  }
  function layout() {
    const ref = measureReference();
    if (!ref) return;
    const { box, look } = ref;
    const tabsBottom = tabs.offsetTop + tabs.offsetHeight;
    // Sub-navigation sits under the main tabs; the Month/Week/Taxes pages move down to make room.
    const navTop = Math.max(tabsBottom + 8, box.top);
    const navHeight = 32;
    const offset = Math.max(0, navTop + navHeight + 8 - box.top);
    Object.assign(moneyNav.style, { top: `${navTop}px`, left: `${box.left}px`, width: `${box.width}px`, height: `${navHeight}px` });
    app.style.setProperty('--cc-sub-offset', `${offset}px`);
    const place = (el, extraTop) => Object.assign(el.style, {
      top: `${box.top + extraTop}px`, left: `${box.left}px`, width: `${box.width}px`, height: `${box.height - extraTop}px`,
      background: look.background, border: look.border, borderRadius: look.borderRadius, boxShadow: look.boxShadow
    });
    place(weekView, offset);
    place(settingsView, 0);
  }
  window.addEventListener('resize', () => requestAnimationFrame(layout));

  // ---------- Navigation ----------
  function setTabActive(tab, on) { if (!tab) return; tab.classList.toggle('active', on); tab.setAttribute('aria-selected', String(on)); }
  function clearExtraViews() { app.classList.remove('view-week', 'view-settings'); setTabActive(settingsTab, false); }
  // Any real tab click leaves our pages first.
  tabs.addEventListener('click', (e) => { if (e.target.closest('.view-tab') && e.target.closest('.view-tab') !== settingsTab) clearExtraViews(); }, true);

  function showMonth() { clearExtraViews(); monthlyTab.click(); }
  function showTaxes() { clearExtraViews(); taxesTab.click(); }
  function showWeek() {
    withoutUndo(() => { clearExtraViews(); if (!app.classList.contains('view-monthly')) monthlyTab.click(); });
    app.classList.remove('calendar-detail');
    app.classList.add('view-week');
    renderWeek();
    syncNav();
  }
  let settingsPage = 'home';
  function showSettings(page = 'home') {
    withoutUndo(() => clockTab.click());
    app.classList.add('view-settings');
    setTabActive(clockTab, false); setTabActive(settingsTab, true);
    settingsPage = page;
    layout(); renderSettings();
    settingsView.scrollTop = 0;
  }
  settingsTab.addEventListener('click', () => showSettings('home'));
  moneyNav.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sub]'); if (!b) return;
    ({ month: showMonth, week: showWeek, taxes: showTaxes })[b.dataset.sub]();
  });

  // Keep the Monthly tab lit for Month/Week/Taxes and show the switcher there.
  function syncNav() {
    const sub = app.classList.contains('view-week') ? 'week' : app.classList.contains('view-taxes') ? 'taxes' : app.classList.contains('view-monthly') ? 'month' : '';
    const inMoney = Boolean(sub) && !app.classList.contains('view-settings');
    if (app.classList.contains('cc-money') !== inMoney) app.classList.toggle('cc-money', inMoney);
    if (inMoney) {
      setTabActive(monthlyTab, true); setTabActive(taxesTab, false);
      for (const b of moneyNav.querySelectorAll('[data-sub]')) b.classList.toggle('active', b.dataset.sub === sub);
    }
  }
  new MutationObserver(syncNav).observe(app, { attributes: true, attributeFilter: ['class'] });

  // ---------- Week page ----------
  let weekOffset = 0, lastWeekRender = 0;
  function renderWeek() {
    const now = Date.now(), data = readData();
    lastWeekRender = now;
    const start = addDays(startOfWeek(now), weekOffset * 7);
    const days = [];
    for (let i = 0; i < 7; i++) {
      const left = addDays(start, i), right = addDays(start, i + 1);
      days.push({ date: left, ...paidBetween(data, left.getTime(), right.getTime(), now) });
    }
    const total = paidBetween(data, start.getTime(), addDays(start, 7).getTime(), now);
    const prev = paidBetween(data, addDays(start, -7).getTime(), start.getTime(), now);
    const busiest = days.reduce((best, d) => (d.ms > (best ? best.ms : 0) ? d : best), null);
    const goalMs = settings().goalHours * HOUR;
    const scaleMs = Math.max(goalMs, ...days.map((d) => d.ms)) * 1.08;
    const todayKey = new Date(now).toDateString();
    const rangeText = `${start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${addDays(start, 6).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`;
    const label = weekOffset === 0 ? 'This week' : weekOffset === -1 ? 'Last week' : `${-weekOffset} weeks ago`;
    const diff = total.ms - prev.ms;
    let insight = total.ms ? `Busiest day: <strong>${busiest.date.toLocaleDateString(undefined, { weekday: 'long' })}</strong> (${durationWords(busiest.ms)}).` : 'No paid time recorded this week yet.';
    if (prev.ms || total.ms) insight += ` ${Math.abs(diff) < 60000 ? 'Same as' : `${durationWords(Math.abs(diff))} ${diff > 0 ? 'more than' : 'less than'}`} the week before.`;
    const bars = days.map((d) => {
      const pct = scaleMs ? d.ms / scaleMs * 100 : 0;
      const isToday = d.date.toDateString() === todayKey;
      const tip = `${d.date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · ${clockText(d.ms)} · ${money(d.gross)}`;
      const showValue = busiest && d === busiest && d.ms > 0;
      return `<div class="cc-x-col${isToday ? ' today' : ''}" data-tip="${esc(tip)}" tabindex="0" aria-label="${esc(tip)}">
        <div class="cc-x-bar-area">${showValue ? `<span class="cc-x-bar-value" style="bottom:${pct}%">${hoursText(d.ms)}</span>` : ''}
          <div class="cc-x-bar" style="height:${d.ms ? Math.max(pct, 1.5) : 0}%"></div></div>
        <span class="cc-x-day">${d.date.toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 3)}</span></div>`;
    }).join('');
    const goalPct = scaleMs ? goalMs / scaleMs : 0;
    weekView.innerHTML = `
      <div class="cc-x-weeknav">
        <button type="button" class="cc-x-icon-btn" data-week="-1" aria-label="Previous week">‹</button>
        <div><strong>${label}</strong><span>${rangeText}</span></div>
        <button type="button" class="cc-x-icon-btn" data-week="1" aria-label="Next week" ${weekOffset >= 0 ? 'disabled' : ''}>›</button>
      </div>
      <div class="cc-x-stats">
        <div><span>Paid time</span><strong>${clockText(total.ms)}</strong></div>
        <div><span>Earned</span><strong>${money(total.gross)}</strong></div>
        <div><span>Shifts</span><strong>${total.shifts}</strong></div>
        <div><span>Avg shift</span><strong>${total.shifts ? clockText(total.ms / total.shifts) : '–'}</strong></div>
      </div>
      <figure class="cc-x-chart">
        <figcaption>Paid time per day (hours:minutes)</figcaption>
        <div class="cc-x-plot">
          <div class="cc-x-goal" style="bottom:calc(18px + (100% - 18px) * ${goalPct.toFixed(4)})"><span>${settings().goalHours} h goal</span></div>
          ${bars}
          <div class="cc-x-tip" hidden></div>
        </div>
      </figure>
      <p class="cc-x-insight">${insight}</p>
      <table class="cc-x-table"><thead><tr><th>Day</th><th>Paid</th><th>Earned</th></tr></thead><tbody>
        ${days.map((d) => `<tr class="${d.ms ? '' : 'empty'}"><td>${d.date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</td><td>${d.ms ? clockText(d.ms) : '–'}</td><td>${d.ms ? money(d.gross) : '–'}</td></tr>`).join('')}
      </tbody></table>`;
  }
  weekView.addEventListener('click', (e) => {
    const b = e.target.closest('[data-week]'); if (!b || b.disabled) return;
    weekOffset = Math.min(0, weekOffset + Number(b.dataset.week)); renderWeek();
  });
  function showTip(col) {
    const plot = col.closest('.cc-x-plot'), tip = plot.querySelector('.cc-x-tip');
    tip.textContent = col.dataset.tip; tip.hidden = false;
    const p = plot.getBoundingClientRect(), c = col.getBoundingClientRect(), bar = col.querySelector('.cc-x-bar').getBoundingClientRect();
    const zoom = Number(app.style.zoom) || 1;
    const x = (c.left + c.width / 2 - p.left) / zoom, y = (Math.min(bar.top, c.bottom - 20) - p.top) / zoom;
    tip.style.left = `${Math.min(Math.max(x, tip.offsetWidth / 2), plot.offsetWidth - tip.offsetWidth / 2)}px`;
    tip.style.top = `${Math.max(0, y - tip.offsetHeight - 6)}px`;
  }
  weekView.addEventListener('mouseover', (e) => { const col = e.target.closest('.cc-x-col'); if (col) showTip(col); });
  weekView.addEventListener('focusin', (e) => { const col = e.target.closest('.cc-x-col'); if (col) showTip(col); });
  weekView.addEventListener('mouseleave', () => { const t = weekView.querySelector('.cc-x-tip'); if (t) t.hidden = true; });

  // ---------- Settings (Windows 11-style: home list -> category pages of setting cards) ----------
  const CATEGORIES = [
    ['appearance', 'Appearance', 'Skin, light and dark mode, accent colour, size', ICONS.appearance],
    ['shift', 'Shift & reminders', 'Shift goal, taskbar progress, reminders', ICONS.shift],
    ['keys', 'Keyboard shortcuts', 'Clock in, breaks and show/hide from any app', ICONS.keys],
    ['mini', 'Mini widget', 'Corner, what it shows, see-through', ICONS.mini],
    ['team', 'Team & weekly email', 'Your account, who gets the weekly timesheet, team members', ICONS.team],
    ['news', 'What’s new', VERSION ? `You’re on version ${VERSION}` : 'Release notes', ICONS.news]
  ];
  const card = (icon, title, desc, control = '', extra = '') =>
    `<div class="cc-s-card${extra ? ' has-extra' : ''}"><div class="cc-s-card-main"><span class="cc-s-icon">${icon}</span>
      <span class="cc-s-text"><strong>${title}</strong>${desc ? `<small>${desc}</small>` : ''}</span>${control}</div>${extra}</div>`;
  const toggleCtl = (key) => `<label class="cc-s-toggle"><span>${settings()[key] ? 'On' : 'Off'}</span><input type="checkbox" class="cc-x-switch" data-key="${key}" ${settings()[key] ? 'checked' : ''}></label>`;
  const numberCtl = (key, min, max, step, unit) => `<span class="cc-x-num"><input type="number" data-key="${key}" min="${min}" max="${max}" step="${step}" value="${settings()[key]}"><em>${unit}</em></span>`;
  const segCtl = (key, options) => `<div class="cc-x-seg" data-key="${key}">${options.map(([value, text]) =>
    `<button type="button" data-value="${value}" class="${String(settings()[key]) === String(value) ? 'active' : ''}">${text}</button>`).join('')}</div>`;
  const selectSkin = (key) => `<select class="cc-s-select" data-key="${key}">${SKINS.map((s, i) => `<option value="${i}" ${settings()[key] === i ? 'selected' : ''}>${s.name}</option>`).join('')}</select>`;
  const keyName = (accel) => String(accel || '').replace('CommandOrControl', 'Ctrl').split('+').map((k) => `<kbd>${k}</kbd>`).join('');
  const currentSkin = () => Number(localStorage.getItem(THEME_KEY)) || 0;

  function renderSettings() {
    const s = settings();
    const crumb = settingsPage === 'home' ? '<h2>Settings</h2>'
      : `<button type="button" class="cc-s-back" data-page="home" aria-label="Back to Settings">${ICONS.back}</button><h2><span data-page="home">Settings</span> <i>›</i> ${CATEGORIES.find((c) => c[0] === settingsPage)[1]}</h2>`;
    let body = '';
    if (settingsPage === 'home') {
      body = `<div class="cc-s-hero"><img src="../assets/skins/skin-${currentSkin()}.png" alt="" /><div><strong>Cute Clock</strong><span>${esc(SKINS[currentSkin()].name)} skin${VERSION ? ` · version ${esc(VERSION)}` : ''}</span>
          <button type="button" class="cc-x-btn" data-page="appearance">Change skin</button></div></div>
        <div class="cc-s-list">${CATEGORIES.map(([id, title, desc, icon]) => `<button type="button" class="cc-s-card cc-s-link" data-page="${id}"><div class="cc-s-card-main"><span class="cc-s-icon">${icon}</span><span class="cc-s-text"><strong>${title}</strong><small>${desc}</small></span><span class="cc-s-chevron">${ICONS.chevron}</span></div></button>`).join('')}</div>`;
    } else if (settingsPage === 'appearance') {
      const system = s.skinMode === 'system';
      body = `<h3>Skin</h3>
        <div class="cc-s-skins" role="radiogroup" aria-label="Skin">${SKINS.map((skin, i) => `<button type="button" role="radio" aria-checked="${currentSkin() === i}" class="cc-s-skin${currentSkin() === i ? ' active' : ''}" data-skin="${i}" title="${esc(skin.note)}">
          <img src="../assets/skins/skin-${i}.png" alt="" /><span>${esc(skin.name)}</span></button>`).join('')}</div>
        ${system ? `<p class="cc-s-note">Picking a skin here sets it for Windows ${matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'} mode, the mode Windows is using now.</p>` : ''}
        <h3>Light and dark</h3>
        ${card(ICONS.sun, 'Match Windows light and dark mode', 'Use one skin while Windows is in light mode and another in dark mode.', toggleCtl('skinModeSystem'),
          system ? `<div class="cc-s-extra"><div class="cc-s-row"><span>Skin in light mode</span>${selectSkin('lightSkin')}</div><div class="cc-s-row"><span>Skin in dark mode</span>${selectSkin('darkSkin')}</div></div>` : '')}
        <h3>Colour and size</h3>
        ${card(ICONS.drop, 'Accent colour', 'Used by the Clean Minimal skins for buttons, today’s date and charts.', '',
          `<div class="cc-s-extra"><div class="cc-s-swatches" role="radiogroup" aria-label="Accent colour">${ACCENTS.map(([id, name, hex]) => `<button type="button" role="radio" aria-checked="${s.accent === id}" class="cc-s-swatch${s.accent === id ? ' active' : ''}" data-accent="${id}" title="${name}" style="--sw:${hex}"><span></span><em>${name}</em></button>`).join('')}</div></div>`)}
        ${card(ICONS.size, 'Size', 'Make the whole window and its text smaller or larger.', segCtl('uiScale', [[0.9, 'Compact'], [1, 'Default'], [1.15, 'Large']]))}`;
    } else if (settingsPage === 'shift') {
      body = `<h3>Shift</h3>
        ${card(ICONS.goal, 'Goal per shift', 'Used for taskbar progress and the shift-goal reminder.', numberCtl('goalHours', 1, 24, 0.5, 'h'))}
        ${card(ICONS.bar, 'Taskbar progress', 'The taskbar icon fills up during a shift and turns yellow on breaks.', toggleCtl('taskbarProgress'))}
        <h3>Reminders</h3>
        ${card(ICONS.alarm, 'Shift goal reached', 'A notification when your paid time reaches the goal.', toggleCtl('remindLongShift'))}
        ${card(ICONS.coffee, 'Long break', 'Notify after this long on a break, then every 15 minutes. The mini widget flashes too.', toggleCtl('remindLongBreak'),
          `<div class="cc-s-extra"><div class="cc-s-row"><span>Break limit</span>${numberCtl('breakMinutes', 5, 240, 5, 'min')}</div></div>`)}
        ${card(ICONS.shift, 'Forgot to clock out?', 'Ask if you’re still clocked in this long after starting. Repeats hourly.', toggleCtl('remindForgot'),
          `<div class="cc-s-extra"><div class="cc-s-row"><span>Ask after</span>${numberCtl('forgotHours', 2, 24, 1, 'h')}</div></div>`)}
        <button type="button" class="cc-x-btn" data-action="test-notify">Send a test reminder</button>`;
    } else if (settingsPage === 'keys') {
      const hk = config.hotkeys || {}, st = config.hotkeyStatus || {};
      const row = (name, text) => `<div class="cc-s-row"><span>${text}</span><span class="cc-x-keys">${keyName(hk[name])}${s.hotkeys && st[name] === false ? '<em class="cc-x-warn" title="Another program already uses this combination">in use</em>' : ''}</span></div>`;
      body = `${card(ICONS.keys, 'Shortcuts work from any app', 'These keys work even while Cute Clock is hidden or minimized.', toggleCtl('hotkeys'),
        `<div class="cc-s-extra${s.hotkeys ? '' : ' off'}">${row('clock', 'Clock in / clock out')}${row('break', 'Start / end break')}${row('toggle', 'Show / hide Cute Clock')}</div>`)}`;
    } else if (settingsPage === 'mini') {
      body = `${card(ICONS.corner, 'Corner', 'Where the mini widget docks on your screen.', segCtl('miniCorner', [['top-left', '↖'], ['top-right', '↗'], ['bottom-left', '↙'], ['bottom-right', '↘']]))}
        ${card(ICONS.dollar, 'Shows', 'The big number while you work. Breaks always show the break timer.', segCtl('miniShow', [['time', 'Time'], ['earnings', 'Earnings']]))}
        ${card(ICONS.eye, 'See-through', `<span class="cc-s-opacity">${s.miniOpacity}% visible</span>`, `<input type="range" class="cc-x-range" data-key="miniOpacity" min="60" max="100" step="5" value="${s.miniOpacity}">`)}
        <button type="button" class="cc-x-btn" data-action="preview-mini">Show the mini widget</button>`;
    } else if (settingsPage === 'team') {
      // Built by team-settings.js (it owns the team data and its own buttons).
      body = window.CuteClockTeamSettings ? window.CuteClockTeamSettings.render({ card, ICONS, esc }) : '<p class="cc-s-note">Team features are not available in this window.</p>';
    } else if (settingsPage === 'news') {
      body = CHANGELOG.map((entry) => `<article class="cc-x-release${entry.version === VERSION ? ' current' : ''}">
        <h3><span>${esc(entry.version)}</span> ${esc(entry.title)}</h3>
        <ul>${entry.items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul></article>`).join('');
    }
    settingsView.innerHTML = `<header class="cc-s-head">${crumb}</header><div class="cc-s-body">${body}</div>`;
  }
  settingsView.addEventListener('click', (e) => {
    const page = e.target.closest('[data-page]');
    if (page) { settingsPage = page.dataset.page; renderSettings(); settingsView.scrollTop = 0; return; }
    const skin = e.target.closest('[data-skin]');
    if (skin) { chooseSkin(Number(skin.dataset.skin)); renderSettings(); return; }
    const accent = e.target.closest('[data-accent]');
    if (accent) { update({ accent: accent.dataset.accent }); renderSettings(); return; }
    const seg = e.target.closest('.cc-x-seg[data-key] button');
    if (seg) {
      const key = seg.closest('.cc-x-seg').dataset.key;
      update({ [key]: key === 'uiScale' ? Number(seg.dataset.value) : seg.dataset.value }); renderSettings(); return;
    }
    const action = e.target.closest('[data-action]'); if (!action) return;
    if (action.dataset.action === 'test-notify') notify('Cute Clock reminder', 'Reminders are working. You’ll see these when a shift or break runs long.');
    if (action.dataset.action === 'preview-mini') byId('cornerButton').click();
  });
  settingsView.addEventListener('change', (e) => {
    const input = e.target.closest('[data-key]'); if (!input) return;
    const key = input.dataset.key;
    if (key === 'skinModeSystem') {
      const patch = { skinMode: input.checked ? 'system' : 'manual' };
      // Turning it on: start from the skin in use for the current Windows mode.
      if (input.checked) patch[darkQuery.matches ? 'darkSkin' : 'lightSkin'] = currentSkin();
      update(patch); applySystemSkin();
    } else if (input.type === 'checkbox') update({ [key]: input.checked });
    else update({ [key]: Number(input.value) });
    if (key === 'lightSkin' || key === 'darkSkin') applySystemSkin();
    renderSettings();
  });
  settingsView.addEventListener('input', (e) => {
    const r = e.target.closest('.cc-x-range'); if (!r) return;
    const label = settingsView.querySelector('.cc-s-opacity'); if (label) label.textContent = `${r.value}% visible`;
  });

  // ---------- Skins ----------
  // The colour dot (and the calendar gem) now open the skin picker instead of stepping blindly.
  let cycling = false;
  const dot = byId('skinSwitcher');
  if (dot) {
    dot.title = 'Choose a skin';
    dot.addEventListener('click', (e) => { if (cycling) return; e.stopImmediatePropagation(); e.preventDefault(); showSettings('appearance'); }, true);
  }
  function setSkin(index) {
    if (!dot || currentSkin() === index) return;
    cycling = true;
    try { withoutUndo(() => { for (let i = 0; i < SKINS.length + 1 && currentSkin() !== index; i++) dot.click(); }); }
    finally { cycling = false; }
    layout();
  }
  const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
  function chooseSkin(index) {
    const undo = window.CuteClockUndo;
    if (undo && currentSkin() !== index) undo.record('Skin Change', [undo.keys.theme]);
    if (settings().skinMode === 'system') update({ [darkQuery.matches ? 'darkSkin' : 'lightSkin']: index });
    setSkin(index);
  }
  function applySystemSkin() {
    if (settings().skinMode !== 'system') return;
    setSkin(darkQuery.matches ? settings().darkSkin : settings().lightSkin);
  }
  darkQuery.addEventListener('change', () => { applySystemSkin(); if (app.classList.contains('view-settings')) renderSettings(); });

  function applyLook() {
    const darkSkin = app.classList.contains('theme-minimal-dark');
    if (darkSkin) app.classList.add('theme-minimal');
    app.classList.toggle('cc-dark', darkSkin);
    for (const [id] of ACCENTS) app.classList.toggle(`cc-accent-${id}`, settings().accent === id);
  }
  window.addEventListener('cute-clock-theme-changed', () => { applyLook(); requestAnimationFrame(layout); });

  // ---------- What's new: open once after an update (not on a first install) ----------
  (function showNewsOnce() {
    if (!VERSION || localStorage.getItem('cuteClock.devNoNews')) return;
    const seen = localStorage.getItem(SEEN_KEY);
    localStorage.setItem(SEEN_KEY, VERSION);
    const existingUser = seen !== null || (readData().sessions || []).length > 0;
    if (seen !== VERSION && existingUser) setTimeout(() => showSettings('news'), 900);
  })();
  if (bridge) bridge.onOpen((name) => (name === 'week' ? showWeek() : showSettings(name === 'news' ? 'news' : 'home')));

  // ---------- Mini widget: clock/break buttons and a status-aware readout ----------
  // Working: paid time (or earnings, per Settings). On break: the break's own elapsed time, the
  // widget in the skin's colour; past the long-break limit the time area flashes that colour until the break ends.
  const readout = app.querySelector('.corner-mini-readout');
  if (readout) readout.insertAdjacentHTML('beforeend', '<div id="ccMiniBig" class="corner-timer cc-x-mini-big"></div><div id="ccMiniSmall" class="corner-status cc-x-mini-small"></div>');
  const miniBottom = app.querySelector('.corner-mini-bottom');
  if (miniBottom) {
    const actions = document.createElement('div');
    actions.className = 'cc-x-mini-actions';
    actions.innerHTML = '<button id="ccMiniClock" class="mini-control" type="button">Clock In</button><button id="ccMiniBreak" class="mini-control" type="button">Break</button>';
    const gem = miniBottom.querySelector('.corner-gem-small');
    miniBottom.insertBefore(actions, gem || miniBottom.lastElementChild);
  }
  const pressMain = (id) => { const b = byId(id); if (b && !b.disabled) { b.click(); return true; } return false; };
  byId('ccMiniClock')?.addEventListener('click', () => { pressMain('clockIn') || pressMain('clockOut'); tick(); });
  byId('ccMiniBreak')?.addEventListener('click', () => { pressMain('startBreak') || pressMain('endBreak'); tick(); });

  function renderMini(now, info) {
    if (!document.body.classList.contains('corner-mode')) return;
    const s = settings();
    const onBreak = Boolean(info && info.status === 'break');
    const longBreak = onBreak && info.breakOpenMs >= s.breakMinutes * 60000;
    const custom = onBreak || s.miniShow === 'earnings';
    app.classList.toggle('cc-mini-custom', custom);
    app.classList.toggle('cc-mini-break', onBreak);
    app.classList.toggle('cc-mini-break-long', longBreak);
    app.classList.toggle('cc-mini-flash', longBreak && Math.floor(now / 1000) % 2 === 1);

    const clockBtn = byId('ccMiniClock'), breakBtn = byId('ccMiniBreak');
    if (clockBtn && breakBtn) {
      const canIn = !byId('clockIn').disabled;
      clockBtn.textContent = canIn ? 'Clock In' : 'Clock Out';
      clockBtn.title = canIn ? 'Clock in (Ctrl+Alt+C)' : 'Clock out (Ctrl+Alt+C)';
      clockBtn.classList.toggle('cc-x-mini-primary', canIn);
      const canStart = !byId('startBreak').disabled, canEnd = !byId('endBreak').disabled;
      breakBtn.textContent = canEnd ? 'End Break' : 'Break';
      breakBtn.disabled = !canStart && !canEnd;
      breakBtn.title = canEnd ? 'End the break (Ctrl+Alt+B)' : canStart ? 'Start a break (Ctrl+Alt+B)' : 'Clock in to take a break';
      breakBtn.classList.toggle('cc-x-mini-primary', canEnd);
    }
    if (!custom) return;
    const big = byId('ccMiniBig'), small = byId('ccMiniSmall');
    if (onBreak) {
      big.textContent = clockText(info.breakOpenMs);
      small.textContent = longBreak ? `Break over ${s.breakMinutes} min · ${clockText(info.paidMs)} paid` : `On break · ${clockText(info.paidMs)} paid`;
      return;
    }
    const mode = (byId('modeFooter') && byId('modeFooter').textContent) || '';
    if (info) { big.textContent = money(info.paidMs / HOUR * info.rate); small.textContent = `${clockText(info.paidMs)} paid · ${mode}`; }
    else { big.textContent = (byId('grossIncome') && byId('grossIncome').textContent) || money(0); small.textContent = `${(byId('cornerTimer') || {}).textContent || ''} paid · ${mode}`; }
  }

  // ---------- Notifications & reminders ----------
  function notify(title, body) {
    if (bridge) return bridge.notify({ title, body });
    try { new Notification(title, { body }); } catch (_) {}
  }
  function remindersFor(info, now) {
    let fired = {};
    try { fired = JSON.parse(localStorage.getItem(FIRED_KEY) || '{}'); } catch (_) {}
    if (fired.session !== info.id) fired = { session: info.id, keys: [] };
    const once = (key, title, body) => {
      if (fired.keys.includes(key)) return;
      fired.keys.push(key); fired.keys = fired.keys.slice(-50);
      localStorage.setItem(FIRED_KEY, JSON.stringify(fired));
      notify(title, body);
    };
    const s = settings();
    if (s.remindLongShift && info.paidMs >= s.goalHours * HOUR) {
      once('goal', 'Shift goal reached', `You’ve worked ${durationWords(info.paidMs)} — your ${s.goalHours} h goal. Time to wrap up?`);
    }
    const breakLimit = s.breakMinutes * 60000;
    if (s.remindLongBreak && info.status === 'break' && info.breakOpenMs >= breakLimit) {
      const n = Math.floor((info.breakOpenMs - breakLimit) / (15 * 60000));
      once(`break:${info.segStart}:${n}`, 'Your break is running long', `You’ve been on break for ${durationWords(info.breakOpenMs)}. End it with Ctrl+Alt+B or in Cute Clock.`);
    }
    const sinceStart = now - info.startedAt, forgot = s.forgotHours * HOUR;
    if (s.remindForgot && sinceStart >= forgot) {
      const n = Math.floor((sinceStart - forgot) / HOUR);
      once(`forgot:${n}`, 'Still clocked in?', `You clocked in at ${timeOfDay(info.startedAt)}, ${durationWords(sinceStart)} ago. Forgot to clock out?`);
    }
  }

  // ---------- Keyboard shortcuts ----------
  if (bridge) bridge.onHotkey((action) => handleHotkey(action));
  function handleHotkey(action) {
    const now = Date.now(), before = activeInfo(readData(), now);
    if (action === 'clock') {
      if (pressMain('clockIn')) notify('Clocked in', `Started at ${timeOfDay(now)}. Ctrl+Alt+C again to clock out.`);
      else if (pressMain('clockOut')) notify('Clocked out', before ? `${durationWords(before.paidMs)} paid · ${money(before.paidMs / HOUR * before.rate)} earned.` : 'Shift saved.');
    } else if (action === 'break') {
      if (pressMain('startBreak')) notify('Break started', 'Paid time is paused. Ctrl+Alt+B again to end the break.');
      else if (pressMain('endBreak')) notify('Break ended', before ? `Break lasted ${durationWords(before.breakOpenMs)}. Back on the clock.` : 'Back on the clock.');
      else notify('Not clocked in', 'Clock in first with Ctrl+Alt+C.');
    }
    tick();
  }

  // ---------- Main loop ----------
  let lastProgress = '';
  function tick() {
    const now = Date.now(), info = activeInfo(readData(), now);
    if (info) remindersFor(info, now);
    renderMini(now, info);
    if (bridge) {
      const value = info && settings().taskbarProgress ? info.paidMs / (settings().goalHours * HOUR) : -1;
      const mode = info && info.status === 'break' ? 'paused' : 'normal';
      const key = `${value < 0 ? -1 : Math.min(1, value).toFixed(3)}|${mode}`;
      if (key !== lastProgress) { lastProgress = key; bridge.setProgress(value, mode); }
    }
    // Keep the open Week page live during a shift, without fighting the hover tooltip.
    if (app.classList.contains('view-week') && weekOffset === 0 && info && info.status === 'running' && now - lastWeekRender > 30000) renderWeek();
  }
  applyLook();
  // Undoing a skin change while "Match Windows light and dark mode" is on: keep the restored skin
  // for the current Windows mode instead of switching straight back.
  const undone = window.CuteClockUndo && window.CuteClockUndo.restoredStorage;
  if (undone && undone['cuteClock.themeIndex'] && settings().skinMode === 'system') {
    update({ [darkQuery.matches ? 'darkSkin' : 'lightSkin']: currentSkin() });
  }
  applySystemSkin();
  layout();
  syncNav();
  // Undo returns you to the page where the change was made; these two pages live here.
  const undoView = window.CuteClockUndo && window.CuteClockUndo.restoredView;
  if (undoView === 'settings') showSettings(undone && undone['cuteClock.themeIndex'] ? 'appearance' : 'home');
  else if (undoView === 'week') showWeek();
  tick();
  setInterval(tick, 1000);
  let wasCorner = document.body.classList.contains('corner-mode');
  new MutationObserver(() => {
    const corner = document.body.classList.contains('corner-mode');
    if (corner !== wasCorner) { wasCorner = corner; tick(); if (!corner) requestAnimationFrame(layout); }
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  for (const id of ['clockIn', 'clockOut', 'startBreak', 'endBreak']) byId(id)?.addEventListener('click', () => setTimeout(tick, 0));

  window.CuteClockExtras = {
    open: (name) => (name === 'week' ? showWeek() : showSettings(name || 'home')),
    showSettings, showWeek, showMonth, showTaxes, layout,
    settings: () => ({ ...settings() }), hotkey: handleHotkey, tick, set: update,
    // Re-draw the Settings page that is showing (used by team-settings.js when team data changes).
    refreshSettings: (page) => { if (app.classList.contains('view-settings') && (!page || settingsPage === page)) renderSettings(); },
    settingsPage: () => (app.classList.contains('view-settings') ? settingsPage : null)
  };
})();
