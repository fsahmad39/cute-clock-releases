(function () {
  'use strict';
  const t = window.cuteClockTeamClient, bridge = window.cuteClockTeam, Core = window.CuteClockTeamCore;
  const app = document.getElementById('app'), tabs = document.getElementById('viewTabs');
  if (!t || !bridge || !app || !tabs) return;
  const byId = id => document.getElementById(id);
  app.classList.add('cc-has-team');
  const account = document.createElement('button');
  account.id = 'teamAccountButton'; account.type = 'button'; account.className = 'view-tab cc-team-tab';
  account.setAttribute('aria-label', 'Team account and sync');
  const tabLabel = document.createElement('span'); tabLabel.textContent = 'Team';
  const tabName = document.createElement('small'); tabName.id = 'teamAccountName';
  account.append(tabLabel, tabName); tabs.appendChild(account);
  // 1.4.3: Undo is an action, not a page, so it sits last, after the pages and Team.
  const undoAction = document.getElementById('undoActionButton'); if (undoAction) tabs.appendChild(undoAction);
  const overlay = document.createElement('div');
  overlay.id = 'ccTeamOverlay'; overlay.className = 'cc-team-overlay no-drag'; overlay.hidden = true;
  overlay.innerHTML = [
    '<section class="cc-team-dialog" role="dialog" aria-modal="true" aria-labelledby="ccTeamTitle">',
    '<header class="cc-team-heading"><div><small>CUTE CLOCK</small><h2 id="ccTeamTitle">Your team account</h2></div>',
    '<button id="ccTeamClose" type="button" aria-label="Close team account">×</button></header>',
    '<p id="ccTeamNotice" class="cc-team-notice" role="status" aria-live="polite"></p>',
    '<form id="ccTeamLoginForm"><label>Email<input id="ccTeamEmail" type="email" autocomplete="username" required maxlength="320"></label>',
    '<label id="ccTeamNameLabel" hidden>Your name<input id="ccTeamJoinName" autocomplete="name" maxlength="120"></label>',
    '<label>Password<input id="ccTeamPassword" type="password" autocomplete="current-password" required maxlength="256"></label>',
    '<button id="ccTeamLogin" type="submit">Sign in</button>',
    '<button id="ccTeamJoinToggle" type="button" class="cc-team-secondary">New employee? Create your login</button>',
    '<p id="ccTeamJoinHelp" class="cc-team-muted" hidden>Use at least 8 characters. Creating an account emails you a verification link. A team admin approves access.</p></form>',
    '<div id="ccTeamSignedIn" hidden><p id="ccTeamWho" class="cc-team-who"></p>',
    '<div class="cc-team-actions"><button id="ccTeamSync" type="button">Sync now</button>',
    '<button id="ccTeamSignOut" type="button" class="cc-team-secondary">Sign out / switch person</button></div>',
    '<button id="ccTeamForget" type="button" class="cc-team-link">Sign out and remove my data from this PC</button>',
    '<section id="ccTeamPending" hidden><h3>Join the team</h3><p>Your records stay separate from everyone else’s.</p>',
    '<button id="ccTeamVerify" type="button">Email verification link</button>',
    '<button id="ccTeamCheckApproval" type="button" class="cc-team-secondary">Check approval</button>',
    '<div id="ccTeamClaimBox" hidden><p>This team is brand new and has no admin yet. If you are setting it up, become its first admin. Only the first person can do this.</p>',
    '<button id="ccTeamClaim" type="button">Set up this team (become admin)</button></div></section>',
    '<section id="ccTeamConflict" hidden><h3>Review changes from two copies</h3>',
    '<p>Other shifts will be combined. Choose which version to keep for the differences shown below. Safety copies are kept on this PC.</p>',
    '<div class="cc-team-comparison"><div><h4 id="ccTeamLocalTitle"></h4><div id="ccTeamLocalDetails"></div></div>',
    '<div><h4 id="ccTeamRemoteTitle"></h4><div id="ccTeamRemoteDetails"></div></div></div>',
    '<div class="cc-team-actions"><button id="ccTeamKeepLocal" type="button"></button>',
    '<button id="ccTeamKeepRemote" type="button" class="cc-team-secondary"></button></div></section>',
    '<section id="ccTeamLegacy" hidden><h3>Saved hours from before team accounts</h3><p id="ccTeamLegacyInfo"></p>',
    '<button id="ccTeamImport" type="button" class="cc-team-secondary">Import my saved hours and settings</button></section>',
    '<section id="ccTeamMailSection"><h3>Weekly timesheet email</h3>',
    '<p id="ccTeamMailStatus" class="cc-team-notice"></p><div class="cc-team-actions">',
    '<button id="ccTeamOpenSettings" type="button" class="cc-team-secondary">Team & weekly email settings</button></div></section>',
    '</div><button id="ccTeamQuit" type="button" class="cc-team-secondary">Quit Cute Clock</button></section>'
  ].join('');
  app.appendChild(overlay);
  let joining = false, busy = false, restoringFull = false;
  const previousInert = new Map();
  function show() {
    if (overlay.hidden) {
      for (const child of app.children) {
        if (child !== overlay) { previousInert.set(child, child.inert); child.inert = true; }
      }
    }
    t.uiOpen = true; overlay.hidden = false; account.setAttribute('aria-expanded', 'true');
    if (document.body.classList.contains('corner-mode') && !restoringFull && window.cuteClockDesktop) {
      restoringFull = true;
      Promise.resolve(window.cuteClockDesktop.restoreWindow()).finally(() => { restoringFull = false; });
    }
  }
  function close() {
    if (!t.uid || t.state.pending || t.state.authRequired || t.state.conflict || t.state.fatal) return;
    t.uiOpen = false; overlay.hidden = true; account.setAttribute('aria-expanded', 'false');
    for (const [element, value] of previousInert) element.inert = value;
    previousInert.clear();
    t.flush(); t.refresh();
  }
  t.onEscape = close;
  account.addEventListener('click', () => { t.flush(); t.refresh(); show(); render(); });
  byId('ccTeamClose').addEventListener('click', close);
  byId('ccTeamQuit').addEventListener('click', () => window.cuteClockDesktop && window.cuteClockDesktop.quitApp());
  async function action(button, operation) {
    if (busy) return;
    busy = true; if (button) button.disabled = true;
    try {
      const result = await operation();
      if (result && result.ok === false) t.lastError = result.message || 'The request could not finish.';
      else t.lastError = '';
      return result;
    } catch (_) { t.lastError = 'The request could not finish. Your saved hours have been kept.'; }
    finally { busy = false; render(); }
  }
  byId('ccTeamJoinToggle').addEventListener('click', () => {
    joining = !joining; render();
  });
  byId('ccTeamLoginForm').addEventListener('submit', async event => {
    event.preventDefault();
    const email = byId('ccTeamEmail').value.trim(), password = byId('ccTeamPassword').value;
    const name = byId('ccTeamJoinName').value.trim();
    if (joining && (password.length < 8 || !name)) { t.lastError = 'Enter your name and a password with at least 8 characters.'; render(); return; }
    t.switching = true; byId('ccTeamPassword').value = '';
    const result = await action(byId('ccTeamLogin'), () => joining ?
      bridge.signUp({ email, password, displayName: name }) : bridge.signIn({ email, password }));
    if (result && result.ok) { window.location.reload(); return; }
    t.switching = false; render();
  });
  async function syncNow() { t.flush(); await bridge.sync(); t.refresh(); }
  byId('ccTeamSync').addEventListener('click', () => action(byId('ccTeamSync'), syncNow));
  byId('ccTeamCheckApproval').addEventListener('click', () => action(byId('ccTeamCheckApproval'), syncNow));
  byId('ccTeamVerify').addEventListener('click', () => action(byId('ccTeamVerify'), () => bridge.resendVerification()));
  byId('ccTeamSignOut').addEventListener('click', async () => {
    t.flush(); t.switching = true;
    let result = await action(byId('ccTeamSignOut'), () => bridge.signOut({}));
    if (result && result.needsConfirmation) {
      t.switching = false;
      if (!window.confirm(result.message)) { t.lastError = ''; render(); return; }
      t.switching = true;
      result = await action(byId('ccTeamSignOut'), () => bridge.signOut({ acceptPending: true, acceptActive: true }));
    }
    if (result && result.ok) { window.location.reload(); return; }
    t.switching = false; render();
  });
  byId('ccTeamForget').addEventListener('click', async () => {
    if (!window.confirm('Sign out and remove your saved hours and login from this PC?\n\nYour hours stay safe in the online team and come back when you sign in again. This only works when everything is already uploaded.')) return;
    t.flush(); t.switching = true;
    const result = await action(byId('ccTeamForget'), () => bridge.forgetThisPC());
    if (result && result.ok) { window.location.reload(); return; }
    t.switching = false; render();
  });
  byId('ccTeamImport').addEventListener('click', () => {
    const legacy = t.legacySummary();
    if (!window.confirm('Assign the saved pre-team hours on this PC to ' + (t.state.displayName || t.state.email) +
        '? ' + (legacy.employee ? 'The saved name is ' + legacy.employee + '. ' : '') +
        'Your original saved files will be kept.')) return;
    t.flush();
    const result = bridge.importLegacy({ uid: t.uid, values: t.legacyValues() });
    if (!result || !result.ok) t.lastError = result && result.message || 'The import could not finish.';
    else { t.lastError = ''; t.refresh(); }
    render();
  });
  function resolve(choice) {
    const result = bridge.resolveConflict(choice);
    if (result && result.ok) { t.lastError = ''; t.applyView(result.view); }
    else t.lastError = result && result.message || 'The differences could not be resolved.';
    render();
  }
  byId('ccTeamKeepLocal').addEventListener('click', () => resolve('local'));
  byId('ccTeamKeepRemote').addEventListener('click', () => resolve('remote'));
  byId('ccTeamOpenSettings').addEventListener('click', () => {
    close();
    if (window.CuteClockExtras) window.CuteClockExtras.showSettings('team');
  });
  byId('ccTeamClaim').addEventListener('click', () => action(byId('ccTeamClaim'), async () => {
    if (!window.confirm('Set up this team and become its first admin? Do this only if you are the person setting up Cute Clock for your team.')) return { ok: true };
    const result = await bridge.claimTeam();
    if (result && result.ok) { window.location.reload(); }
    return result;
  }));
  function detailsFor(snapshot, details, target) {
    target.replaceChildren();
    for (const detail of details.slice(0, 12)) {
      const line = document.createElement('p');
      if (detail.kind === 'setting') {
        const labels = {
          'cuteClock.hourlyRate': 'Hourly rate', 'cuteClock.taxReservePercent': 'Tax set-aside %',
          'cuteClock.timesheet.employee.v1': 'Timesheet name', 'cuteClock.timesheet.company.v1': 'Company',
          'cuteClock.timesheet.start.v1': 'Period start', 'cuteClock.timesheet.end.v1': 'Period end',
          'cuteClock.selectedAction.v1': 'Selected action'
        };
        line.textContent = (labels[detail.key] || 'Setting') + ': ' + (snapshot.prefs[detail.key] || 'Not set');
      } else {
        const row = detail.id ? snapshot.sessions.find(s => s.id === detail.id) ||
          (snapshot.activeSession && snapshot.activeSession.id === detail.id ? snapshot.activeSession : null) : snapshot.activeSession;
        line.textContent = !row ? 'Shift absent or deleted in this copy.' :
          new Date(row.startedAt).toLocaleString() + ' · ' +
          (row.status ? row.status === 'break' ? 'On break' : 'Clocked in' :
            (Number(row.paidMs || 0) / 3600000).toFixed(2) + ' paid hours') +
          ' · $' + Number(row.hourlyRate).toFixed(2) + '/hour';
      }
      target.appendChild(line);
    }
  }
  function render() {
    const state = t.state, locked = !t.uid || state.authRequired || state.fatal;
    if (locked || state.pending || state.conflict) show();
    tabName.textContent = t.uid ? (state.displayName || state.email || '').slice(0, 18) : 'Sign in';
    account.title = (state.displayName || 'Team account') + ' · ' + (t.lastError || state.message || '');
    account.dataset.pending = state.dirty || state.conflict || state.saveError ? 'true' : 'false';
    byId('ccTeamTitle').textContent = locked ? joining ? 'Create your Cute Clock login' : 'Sign in to Cute Clock' : 'Your team account';
    byId('ccTeamNotice').textContent = t.lastError || state.message || 'Sign in with your Cute Clock account.';
    byId('ccTeamLoginForm').hidden = !locked;
    byId('ccTeamSignedIn').hidden = locked;
    byId('ccTeamNameLabel').hidden = !joining; byId('ccTeamJoinName').required = joining;
    byId('ccTeamJoinHelp').hidden = !joining;
    byId('ccTeamLogin').textContent = joining ? 'Create account and email verification' : 'Sign in';
    byId('ccTeamLogin').disabled = busy || !!state.fatal;
    byId('ccTeamJoinToggle').textContent = joining ? 'I already have a login' : 'New employee? Create your login';
    byId('ccTeamWho').textContent = (state.displayName || '') + ' · ' + (state.email || '');
    byId('ccTeamClose').hidden = locked || state.pending || state.conflict;
    byId('ccTeamPending').hidden = !state.pending;
    byId('ccTeamVerify').hidden = state.emailVerified === true;
    byId('ccTeamMailSection').hidden = !!state.pending;
    byId('ccTeamClaimBox').hidden = !state.teamUnclaimed;
    const legacy = t.legacySummary();
    byId('ccTeamLegacy').hidden = !state.owner || state.pending || (!legacy.count && !legacy.active);
    byId('ccTeamLegacyInfo').textContent = legacy.count + ' saved shifts' +
      (legacy.active ? ' and an unfinished shift' : '') + (legacy.employee ? ' · ' + legacy.employee : '') +
      '. Import into your account to see them across computers.';
    const mail = state.mail || {}, mailSettings = state.mailSettings || {};
    byId('ccTeamQuit').hidden = !locked; // only needed while the sign-in box blocks the window
    byId('ccTeamMailStatus').textContent = !mailSettings.enabled ? 'Weekly email is off. A team admin turns it on in Settings.' :
      mail.installed ? mail.message || 'Weekly email is on.' : 'Weekly email is on, but the online sender has not checked in yet.';
    for (const id of ['ccTeamSync', 'ccTeamSignOut', 'ccTeamForget', 'ccTeamCheckApproval', 'ccTeamVerify', 'ccTeamClaim', 'ccTeamOpenSettings']) {
      byId(id).disabled = busy;
    }
    const conflict = state.conflictDetail;
    byId('ccTeamConflict').hidden = !state.conflict;
    if (state.conflict && conflict) {
      byId('ccTeamLocalTitle').textContent = conflict.localLabel; byId('ccTeamRemoteTitle').textContent = conflict.remoteLabel;
      byId('ccTeamKeepLocal').textContent = conflict.localLabel; byId('ccTeamKeepRemote').textContent = conflict.remoteLabel;
      detailsFor(conflict.local, conflict.details, byId('ccTeamLocalDetails'));
      detailsFor(conflict.remote, conflict.details, byId('ccTeamRemoteDetails'));
    } else if (state.conflict) setTimeout(() => t.refresh(), 0);
    const note = document.querySelector('.storage-note');
    if (note) note.textContent = state.dirty ? 'Saved here · Upload pending' : state.lastSync ? 'Synced to your account' : 'Saved on this PC';
  }
  const timesheetActions = document.querySelector('.timesheet-actions');
  if (timesheetActions) {
    const email = document.createElement('button'); email.id = 'timesheetAutoEmail'; email.type = 'button';
    email.className = 'timesheet-download timesheet-auto-email'; email.textContent = 'Weekly Email';
    email.title = 'Who gets the weekly timesheet, and whether it is on';
    // 1.4.3: one home for the weekly email: Settings › Team & weekly email.
    email.addEventListener('click', () => { if (window.CuteClockExtras) window.CuteClockExtras.showSettings('team'); });
    timesheetActions.appendChild(email);
  }
  window.addEventListener('cute-clock-team-state', render);
  render();
})();
