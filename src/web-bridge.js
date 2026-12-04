/* Cute Clock web prototype: the browser version of preload.js.
 * Runs the shared TeamService inside the page and exposes the same three bridges the
 * screens already use (cuteClockTeam, cuteClockExtras; no cuteClockDesktop on the web).
 * Loaded after team-web-bundle.js and before team-bootstrap.js. */
(function () {
  'use strict';
  const req = window.__ccWebRequire;
  const { rawGet, rawSet } = req('./web-shims');
  const params = new URLSearchParams(location.search);
  const demo = params.has('demo');
  document.documentElement.classList.add('cc-web');
  if (demo) document.documentElement.classList.add('cc-web-demo');

  // ---------- Team ----------
  let service = null, startupError = null;
  const listeners = new Set();
  try {
    const Service = demo ? req('./team-demo').DemoTeamService : req('./team-service').TeamService;
    const fileName = demo ? 'cute-clock-web-demo.json' : undefined;
    const Store = req('./web-shims').BrowserStore;
    service = new Service({ store: new Store(null, null, fileName || req('./team-config.json').storeFile),
      notify(state) { for (const fn of listeners) { try { fn(state); } catch (_) {} } } });
    service.start();
  } catch (error) {
    startupError = (error && error.message) || 'Cute Clock could not start in this browser.';
  }

  // ---------- One active tab ----------
  // Every tab of this site shares one saved copy of the hours, but each tab keeps its own copy
  // in memory. If two tabs both saved, the older one could write over a shift started in the
  // newer one. So the newest tab takes over and every older tab stops saving and syncing
  // completely, showing a "Use Cute Clock here" screen instead.
  const OTHER_TAB = 'Cute Clock is open in another tab. Use that tab, or press "Use Cute Clock here".';
  let retired = false;
  function retire() {
    if (retired) return;
    retired = true;
    if (service) {
      service.stop();
      service.persist = () => {};
      service.sync = async () => {};
      service.schedule = () => {};
    }
    const show = () => {
      if (document.getElementById('ccWebOtherTab')) return;
      const box = document.createElement('div');
      box.id = 'ccWebOtherTab';
      box.setAttribute('role', 'alertdialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-labelledby', 'ccWebOtherTabTitle');
      box.innerHTML = '<div><strong id="ccWebOtherTabTitle">Cute Clock is open in another tab</strong>' +
        '<p>To keep your hours safe, only one tab can be used at a time. Nothing in this tab was lost.</p>' +
        '<button type="button">Use Cute Clock here</button></div>';
      box.querySelector('button').addEventListener('click', () => location.reload());
      document.body.appendChild(box);
      box.querySelector('button').focus();
    };
    if (document.body) show(); else document.addEventListener('DOMContentLoaded', show, { once: true });
  }
  const tabId = globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Math.random());
  const channel = 'BroadcastChannel' in window ? new BroadcastChannel(demo ? 'cute-clock-web-demo' : 'cute-clock-web') : null;
  if (channel) {
    channel.onmessage = event => { if (event.data && event.data.type === 'claim' && event.data.id !== tabId) retire(); };
    channel.postMessage({ type: 'claim', id: tabId });
  }

  const failure = () => ({ ok: false, message: retired ? OTHER_TAB : startupError || 'The team connection is not ready.' });
  const sync = action => payload => {
    if (retired) return { ok: false, message: OTHER_TAB };
    if (!service) return { ...failure(), fatal: true, uid: null, values: {} };
    try { return action(service, payload); }
    catch (_) { return { ok: false, message: 'This change could not be saved in this browser. Export a backup.' }; }
  };
  const handle = action => async payload => {
    if (retired || !service) return failure();
    try { return await action(service, payload); }
    catch (error) { return { ok: false, message: (error && error.message) || 'The team request could not finish. Local hours have been kept.' }; }
  };
  const view = sync(s => s.view());
  window.cuteClockTeam = {
    bootstrap: view(),
    getView: view,
    saveState: sync((s, p) => s.saveClient(p || {})),
    applyUndo: sync((s, p) => s.applyUndo(p || {})),
    importLegacy: sync((s, p) => s.importLegacy(p || {})),
    resolveConflict: choice => sync(s => ({ ...s.resolveConflict(choice), view: s.view() }))(),
    signIn: handle((s, p) => s.signIn(p || {})),
    signUp: handle((s, p) => s.signUp(p || {})),
    resendVerification: handle(s => s.resendVerification()),
    joinRequests: handle(async s => ({ ok: true, requests: await s.joinRequests() })),
    approveMember: uid => handle(s => s.approveMember(uid))(),
    signOut: handle((s, p) => s.signOut(p || {})),
    forgetThisPC: handle(s => s.forgetThisPC()),
    sync: handle(async s => { await s.sync(); return { ok: true, ...s.publicState() }; }),
    members: handle(async s => ({ ok: true, members: await s.members() })),
    addMember: handle((s, p) => s.addMember(p)),
    setMailEnabled: enabled => handle(s => s.setMailEnabled(enabled))(),
    saveMailSettings: handle((s, p) => s.saveMailSettings(p || {})),
    claimTeam: handle(s => s.claimTeam()),
    declineMember: uid => handle(s => s.declineMember(uid))(),
    updateMember: handle((s, p) => s.updateMember(p || {})),
    previousAccounts: handle(async s => ({ ok: true, accounts: s.previousAccounts() })),
    importPrevious: key => handle(s => s.importPrevious(key))(),
    openEmailSetup: handle(async s => {
      if (!s.publicState().admin) return { ok: false, message: 'Only a team admin can open the email sender.' };
      window.open('https://script.google.com/home', '_blank', 'noopener'); return { ok: true };
    }),
    openAccountSetup: handle(async s => {
      if (!s.publicState().admin) return { ok: false, message: 'Only a team admin can manage team logins.' };
      window.open('https://console.firebase.google.com/project/' + req('./team-config.json').projectId + '/authentication/users', '_blank', 'noopener');
      return { ok: true };
    }),
    onStatus(callback) { listeners.add(callback); return () => listeners.delete(callback); }
  };

  // Polling: light while the tab is hidden, an immediate check when it comes back.
  if (service) {
    document.addEventListener('visibilitychange', () => {
      if (retired) return;
      service.setBackground(document.hidden);
      if (!document.hidden) service.schedule(250);
    });
    service.setBackground(document.hidden);
    // A last upload attempt when the tab closes; the browser may not wait for it.
    window.addEventListener('pagehide', () => { if (!retired) service.sync().catch(() => {}); });
  }

  // ---------- Phones ----------
  // Narrow screens get the card at its 400px design width, scaled down to fit (see web.css).
  // Runs just after each resize so it comes after the page's own fitMaximizedShell, which
  // clears the zoom.
  const DESIGN_WIDTH = 400, DESIGN_HEIGHT = DESIGN_WIDTH * 849 / 490;
  function fitPhone() {
    const shell = document.getElementById('app');
    if (!shell) return;
    // A phone browser widens its layout viewport to fit an over-wide page, so innerWidth alone
    // would grow to the 400px card and stop counting as a phone; the screen width does not.
    const width = Math.min(window.innerWidth, (window.screen && window.screen.width) || window.innerWidth);
    const height = Math.min(window.innerHeight, (window.screen && window.screen.height) || window.innerHeight);
    const phone = width < DESIGN_WIDTH + 40;
    document.documentElement.classList.toggle('cc-web-phone', phone);
    shell.style.zoom = phone ? Math.min(width / DESIGN_WIDTH, (height - 4) / DESIGN_HEIGHT).toFixed(3) : '';
  }
  const fitSoon = () => setTimeout(fitPhone, 0);
  window.addEventListener('resize', fitSoon);
  window.addEventListener('orientationchange', fitSoon);
  document.addEventListener('DOMContentLoaded', fitSoon, { once: true });

  // ---------- Extras (settings, reminders) ----------
  const EXTRAS_KEY = demo ? 'ccweb.extras.demo' : 'ccweb.extras';
  const DEFAULTS = {
    goalHours: 8, remindLongShift: true, remindLongBreak: true, breakMinutes: 30, remindForgot: true, forgotHours: 10,
    hotkeys: false, taskbarProgress: false, skinMode: 'manual', lightSkin: 5, darkSkin: 6, accent: 'rose', uiScale: 1,
    miniCorner: 'bottom-right', miniOpacity: 100, miniShow: 'time'
  };
  function readSettings() {
    try { return { ...DEFAULTS, ...(JSON.parse(rawGet(EXTRAS_KEY) || '{}') || {}) }; } catch (_) { return { ...DEFAULTS }; }
  }
  let settings = readSettings();
  const config = () => ({ settings: { ...settings }, hotkeys: {}, hotkeyStatus: {} });
  window.cuteClockExtras = {
    version: 'web preview',
    get: config,
    set(patch) {
      settings = { ...settings, ...(patch || {}), hotkeys: false, taskbarProgress: false };
      try { rawSet(EXTRAS_KEY, JSON.stringify(settings)); } catch (_) {}
      return config();
    },
    // Browser notifications work only while the tab is open; permission is asked on first use.
    async notify({ title, body } = {}) {
      if (!('Notification' in window)) return false;
      if (Notification.permission === 'default') { try { await Notification.requestPermission(); } catch (_) {} }
      if (Notification.permission !== 'granted') return false;
      try { new Notification(title || 'Cute Clock', { body: body || '', icon: '../assets/cute-clock-small.svg' }); return true; } catch (_) { return false; }
    },
    setProgress() {},
    onHotkey() {},
    onOpen() {}
  };
})();
