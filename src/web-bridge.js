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
    onStatus(callback) { listeners.add(callback); return () => listeners.delete(callback); },
    // Web only: Firebase emails a link to choose a new password. The answer is the same whether
    // or not the email has a login, so the page never reveals who has an account.
    async resetPassword(email) {
      if (demo) return { ok: false, message: 'The demo cannot reset passwords. Open Cute Clock without ?demo.' };
      const sent = { ok: true, message: 'If ' + email + ' has a Cute Clock login, a reset link is on its way. Check your inbox and spam folder, choose a new password, then sign in here.' };
      try {
        const response = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=' + encodeURIComponent(req('./team-config.json').apiKey), {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ requestType: 'PASSWORD_RESET', email }), signal: AbortSignal.timeout(20000)
        });
        if (response.ok) return sent;
        const code = String(((await response.json().catch(() => ({}))).error || {}).message || '');
        if (/EMAIL_NOT_FOUND/.test(code)) return sent;
        if (/INVALID_EMAIL/.test(code)) return { ok: false, message: 'That does not look like an email address. Check it and try again.' };
        if (/TOO_MANY|EXCEED/.test(code)) return { ok: false, message: 'Too many reset requests. Wait a while, then try again.' };
        return { ok: false, message: 'The reset email could not be sent right now. Try again later or ask a team admin.' };
      } catch (_) {
        return { ok: false, message: 'Offline. Connect to the internet, then press Forgot password? again.' };
      }
    }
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
  let lastApplied = '|';
  function fitPhone() {
    const shell = document.getElementById('app');
    if (!shell) return;
    // A phone browser widens its layout viewport to fit an over-wide page, so innerWidth alone
    // would grow to the 400px card and stop counting as a phone; the screen width does not.
    const width = Math.min(window.innerWidth, (window.screen && window.screen.width) || window.innerWidth);
    const height = Math.min(window.innerHeight, (window.screen && window.screen.height) || window.innerHeight);
    const phone = width < DESIGN_WIDTH + 40;
    document.documentElement.classList.toggle('cc-web-phone', phone);
    // Clean Minimal is flat, so on a phone it can grow taller to use the whole screen (more
    // room for the Week chart and lists). Picture skins keep their shape so the art is not stretched.
    const tall = phone && shell.classList.contains('theme-minimal');
    if (tall) {
      const zoom = width / DESIGN_WIDTH;
      shell.style.zoom = zoom.toFixed(3);
      shell.style.height = Math.round(Math.min(DESIGN_WIDTH * 2.3, Math.max(DESIGN_HEIGHT, (height - 30) / zoom))) + 'px';
    } else {
      shell.style.zoom = phone ? Math.min(width / DESIGN_WIDTH, (height - 4) / DESIGN_HEIGHT).toFixed(3) : '';
      shell.style.height = '';
    }
    document.documentElement.classList.toggle('cc-web-tall', tall);
    // The Week and Settings pages are positioned in pixels by extras.js, which re-measures on
    // window resize. Tell it when the card's phone size changed. Compared with the size this
    // function last applied (not the live style, which the page's own resize handler clears),
    // so the resize it sends cannot start a loop.
    const applied = shell.style.zoom + '|' + shell.style.height;
    if (applied !== lastApplied) { lastApplied = applied; window.dispatchEvent(new Event('resize')); }
  }
  const fitSoon = () => { setTimeout(fitPhone, 0); queueFitText(); };
  window.addEventListener('resize', fitSoon);
  window.addEventListener('orientationchange', fitSoon);
  document.addEventListener('DOMContentLoaded', () => {
    fitSoon();
    // Numbers change as time passes and pages open, so re-check whenever the card's text changes.
    const app = document.getElementById('app');
    if (app) new MutationObserver(queueFitText).observe(app, { childList: true, subtree: true, characterData: true });
    // Switching pages only changes classes, so also re-check after every click.
    // A skin change can switch between the tall and fixed-shape phone layouts.
    document.addEventListener('click', fitSoon, true);
  }, { once: true });

  // Safety net for long numbers on phones (a 100-hour month, a $1,000 week): any value that
  // still does not fit its box is shrunk a little, down to 60% of its size, instead of
  // spilling out or being cut off with "…". Desktop sizes are left untouched.
  const VALUES = ['.cc-x-stats strong', '.monthly-card-value', '.tax-card-value', '.timesheet-card-value', '.money',
    '.break-time', '#mainTimer', '.footer-strip .value', '.cc-metric-value', '.timesheet-row-metrics span',
    '.session-metrics span', '.tax-day-metrics span', '.cc-calendar-footer strong'].join(',');
  let fitTextTimer = 0;
  function queueFitText() { clearTimeout(fitTextTimer); fitTextTimer = setTimeout(fitText, 60); }
  function fitText() {
    const phone = document.documentElement.classList.contains('cc-web-phone');
    for (const el of document.querySelectorAll(VALUES)) {
      if (el.style.getPropertyValue('font-size')) el.style.removeProperty('font-size');
      if (!phone || !el.clientWidth) continue;
      let size = parseFloat(getComputedStyle(el).fontSize);
      const min = size * 0.6;
      while (el.scrollWidth > el.clientWidth + 1 && size > min) {
        size -= 0.5;
        el.style.setProperty('font-size', size + 'px', 'important');
      }
    }
  }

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
    version: "1.4.5 (web)", // filled in by build-web.js from package.json, e.g. "1.4.5 (web)"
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
