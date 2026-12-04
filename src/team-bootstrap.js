/* Runs before the existing clock. Team records stay in memory here and in the
 * encrypted native cache; the previous anonymous localStorage is preserved. */
(function () {
  'use strict';
  const bridge = window.cuteClockTeam, Core = window.CuteClockTeamCore;
  if (!bridge || !Core) return;
  const initial = bridge.bootstrap || { uid: null, values: {} };
  const get = Storage.prototype.getItem, set = Storage.prototype.setItem, remove = Storage.prototype.removeItem;
  const scheduleKey = 'cuteClock.autoEmail.schedule.v1';
  const tracked = new Set(Core.TRACKED_KEYS.concat(scheduleKey));
  const stackKey = 'cuteClock.undoStack.v1', pendingKey = 'cuteClock.undoPending.v1';
  const t = {
    uid: initial.uid || null, viewId: initial.viewId, values: { ...(initial.values || {}) },
    state: initial, uiOpen: !initial.uid || initial.authRequired || initial.pending || initial.fatal,
    switching: false, remotePending: false, lastError: '', undoBlocked: false
  };
  window.cuteClockTeamClient = t;
  try {
    if (sessionStorage.getItem('cuteClock.team.undoUid') !== (t.uid || '')) {
      sessionStorage.removeItem(stackKey); sessionStorage.removeItem(pendingKey);
      for (const key of ['cuteClock.editSession.return.v1', 'cuteClock.editSession.toast.v1',
        'cuteClock.deleteSession.return.v3', 'cuteClock.deleteSession.toast.v3',
        'cuteClock.calendar.return.v1']) sessionStorage.removeItem(key);
      sessionStorage.setItem('cuteClock.team.undoUid', t.uid || '');
    }
  } catch (_) { t.undoBlocked = true; }
  function announce() { window.dispatchEvent(new CustomEvent('cute-clock-team-state')); }
  function save() {
    if (!t.uid || t.state.authRequired || t.state.pending || t.switching) return;
    const result = bridge.saveState({ uid: t.uid, viewId: t.viewId, values: { ...t.values } });
    if (result && result.uid === t.uid) t.state = { ...t.state, ...result };
    if (result && result.ok) t.lastError = '';
    if (result && result.message && !result.ok) t.lastError = result.message;
    if (result && result.conflict) { t.state = { ...t.state, ...result }; t.remotePending = true; }
    if (result && result.remoteAvailable) t.remotePending = true;
    announce();
  }
  let saveQueued = false;
  function queueSave() {
    if (saveQueued) return;
    saveQueued = true;
    queueMicrotask(() => { if (saveQueued) { saveQueued = false; save(); } });
  }
  t.flush = function () { if (saveQueued) { saveQueued = false; save(); } };
  window.addEventListener('beforeunload', t.flush);
  window.addEventListener('pagehide', t.flush);
  Storage.prototype.getItem = function (key) {
    key = String(key);
    if (this === window.localStorage && tracked.has(key)) {
      return Object.prototype.hasOwnProperty.call(t.values, key) ? t.values[key] : null;
    }
    return get.call(this, key);
  };
  Storage.prototype.setItem = function (key, value) {
    key = String(key);
    if (this === window.localStorage && tracked.has(key)) {
      if (!t.uid || t.state.authRequired || t.state.pending || t.switching) return;
      t.values[key] = String(value); queueSave(); return;
    }
    return set.call(this, key, value);
  };
  Storage.prototype.removeItem = function (key) {
    key = String(key);
    if (this === window.localStorage && tracked.has(key)) {
      if (!t.uid || t.state.authRequired || t.state.pending || t.switching) return;
      delete t.values[key]; queueSave(); return;
    }
    return remove.call(this, key);
  };
  t.legacyValues = function () {
    if (!t.state.owner) return {};
    const values = {};
    Core.TRACKED_KEYS.concat(scheduleKey).forEach(key => {
      const value = get.call(window.localStorage, key);
      if (value !== null) values[key] = value;
    });
    return values;
  };
  t.legacySummary = function () {
    if (!t.state.owner) return { count: 0, active: false };
    try {
      const data = Core.fromStorage(t.legacyValues());
      return { count: data.sessions.length, active: !!data.activeSession,
        employee: data.prefs['cuteClock.timesheet.employee.v1'] || '' };
    } catch (_) { return { count: 0, active: false, invalid: true }; }
  };
  function rebaseUndo(before, after) {
    try {
      const stack = JSON.parse(sessionStorage.getItem(stackKey) || '[]');
      stack.forEach(entry => {
        if (!entry || !entry.snapshot || !entry.snapshot.storage) return;
        const rebased = Core.rebaseUndo(entry.snapshot.storage, before, after);
        entry.snapshot.storage = rebased.storage;
        entry.snapshot.teamRebaseConflict = !!entry.snapshot.teamRebaseConflict || !!rebased.conflicts.length;
      });
      for (;;) {
        try { sessionStorage.setItem(stackKey, JSON.stringify(stack)); break; }
        catch (error) {
          if (!stack.length) throw error;
          stack.shift();
          t.lastError = 'Older Undo steps were dropped because the Undo cache was full.';
        }
      }
      t.undoBlocked = false;
    } catch (_) {
      t.undoBlocked = true; t.lastError = 'The Undo cache could not be updated safely. Your hours are preserved.';
    }
  }
  function applyView(view, options) {
    if (!view || view.uid !== t.uid || !view.values) return false;
    let changed = false;
    try {
      const before = Core.fromStorage(t.values), after = Core.fromStorage(view.values);
      changed = !Core.sameSnapshot(before, after);
      if (changed && (!options || options.rebaseUndo !== false)) rebaseUndo(before, after);
    } catch (_) { changed = true; }
    t.viewId = view.viewId; t.values = { ...view.values }; t.state = view;
    t.remotePending = false;
    if (changed) {
      const inputs = {
        timesheetEmployee: 'cuteClock.timesheet.employee.v1', timesheetCompany: 'cuteClock.timesheet.company.v1',
        timesheetStart: 'cuteClock.timesheet.start.v1', timesheetEnd: 'cuteClock.timesheet.end.v1'
      };
      Object.keys(inputs).forEach(id => {
        const field = document.getElementById(id);
        if (field) field.value = t.values[inputs[id]] || '';
      });
      window.dispatchEvent(new CustomEvent('cute-clock-team-remote'));
      window.dispatchEvent(new Event('storage'));
    }
    announce(); return changed;
  }
  t.applyView = applyView;
  t.refresh = function () {
    if (!t.uid || t.switching) return false;
    return applyView(bridge.getView());
  };
  t.prepareUndo = function () {
    t.flush();
    t.refresh();
    if (t.undoBlocked) { announce(); return false; }
    let stack;
    try { stack = JSON.parse(sessionStorage.getItem(stackKey) || '[]'); } catch (_) { return false; }
    const entry = stack[stack.length - 1];
    if (!entry || !entry.snapshot) return true;
    if (entry.snapshot.teamRebaseConflict &&
        !window.confirm('Another computer also changed these hours or settings. Undo will replace those newer changes. Undo anyway?')) return false;
    if (!Object.keys(entry.snapshot.storage || {}).some(key => Core.TRACKED_KEYS.includes(key))) return true;
    const result = bridge.applyUndo({ uid: t.uid, viewId: t.viewId, storage: entry.snapshot.storage });
    if (!result || !result.ok) {
      t.lastError = result && result.message || 'Undo needs your review.';
      t.remotePending = true; t.refresh(); announce(); return false;
    }
    applyView(result.view, { rebaseUndo: false });
    return true;
  };
  function safeToRefresh() {
    if (t.uiOpen || t.switching) return false;
    const active = document.activeElement;
    if (active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return false;
    const editor = document.getElementById('sessionEditorOverlay');
    if (editor && editor.classList.contains('open')) return false;
    // Existing session editor and confirmation overlays expose aria-hidden.
    if (document.querySelector('.session-editor-overlay[aria-hidden="false"], .cc-clear-dialog:not([hidden])')) return false;
    return true;
  }
  bridge.onStatus(state => {
    if (state.uid !== t.uid) {
      if (!t.switching) window.location.reload();
      return;
    }
    if (t.state.pending && !state.pending) {
      t.switching = true; window.location.reload(); return;
    }
    t.state = { ...t.state, ...state };
    t.remotePending = true;
    if (safeToRefresh() || state.conflict || state.authRequired) t.refresh();
    announce();
  });
  window.addEventListener('focus', () => { bridge.sync(); if (safeToRefresh()) t.refresh(); });
  window.addEventListener('online', () => bridge.sync());
  document.addEventListener('focusout', () => {
    setTimeout(() => { if (t.remotePending && safeToRefresh()) t.refresh(); }, 0);
  });
  document.addEventListener('click', event => {
    const target = event.target && event.target.closest &&
      event.target.closest('button.action, .session-edit-button, .session-delete-button, #calendarClearConfirm');
    if (!target) return;
    if (!t.uid || t.state.authRequired || t.state.pending || t.state.conflict || t.uiOpen) {
      event.preventDefault(); event.stopImmediatePropagation(); return;
    }
    if (t.remotePending) t.refresh();
  }, true);
  window.addEventListener('keydown', event => {
    if (!t.uid || t.state.authRequired || t.state.pending || t.state.conflict || t.uiOpen) {
      if (event.key === 'Escape' && t.onEscape) t.onEscape();
      event.stopImmediatePropagation();
      return;
    }
    if (t.remotePending && !/^(INPUT|TEXTAREA|SELECT)$/.test((event.target || {}).tagName || '')) t.refresh();
  }, true);
  setInterval(() => { if (t.remotePending && safeToRefresh()) t.refresh(); }, 750);

  // One-time notices from the team service (e.g. "Brought over 3 shifts from your old login.").
  const noticeKey = 'cuteClock.team.noticeSeen';
  function showNotice(notice) {
    if (!notice || !notice.id || !notice.text) return;
    try { if (get.call(localStorage, noticeKey) === notice.id) return; set.call(localStorage, noticeKey, notice.id); } catch (_) {}
    const show = () => {
      const box = document.createElement('div');
      box.className = 'cc-team-toast'; box.setAttribute('role', 'status');
      box.textContent = notice.text;
      const close = document.createElement('button');
      close.type = 'button'; close.textContent = 'OK'; close.addEventListener('click', () => box.remove());
      box.appendChild(close);
      document.body.appendChild(box); // stays until OK, so it is not missed while the app opens
    };
    if (document.body) show(); else document.addEventListener('DOMContentLoaded', show, { once: true });
  }
  showNotice(initial.notice);
  bridge.onStatus(state => { if (state.uid === t.uid) showNotice(state.notice); });
})();
