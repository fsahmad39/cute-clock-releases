/* Cute Clock: Settings › Team & weekly email.
 * Everyone sees their account, the weekly email schedule and can carry over hours from the
 * previous team. Admins also edit who receives the weekly timesheet and manage members.
 * Rendered inside the Settings page built by extras.js; uses the team bridge from preload.js. */
(function () {
  'use strict';
  const t = window.cuteClockTeamClient, bridge = window.cuteClockTeam;
  if (!t || !bridge) return;
  const X = () => window.CuteClockExtras;
  const HOURS = Array.from({ length: 24 }, (_, h) => [h, new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' })]);
  const cache = { members: null, requests: null, previous: null, loading: false, loadedAt: 0, message: '', error: false, busy: false };

  const mailSettings = () => t.state.mailSettings || { enabled: false, to: '', cc: '', sendHour: 11 };
  const hourName = (h) => (HOURS[Number(h)] || HOURS[11])[1];
  const isAdmin = () => !!t.state.admin;

  async function load(force) {
    if (cache.loading || (!force && Date.now() - cache.loadedAt < 30000)) return;
    if (!t.uid || t.state.pending) return;
    cache.loading = true;
    try {
      const prev = await bridge.previousAccounts();
      cache.previous = prev && prev.ok ? prev.accounts : [];
      if (isAdmin()) {
        const [members, requests] = await Promise.all([bridge.members(), bridge.joinRequests()]);
        cache.members = members && members.ok ? members.members : null;
        cache.requests = requests && requests.ok ? requests.requests : null;
        if (!members.ok || !requests.ok) say((members.ok ? requests : members).message || 'The member list could not load.', true);
      }
      cache.loadedAt = Date.now();
    } finally { cache.loading = false; redraw(); }
  }
  function say(text, error) { cache.message = text || ''; cache.error = !!error; }
  function redraw() {
    // Don't replace the page while someone is typing in it.
    const active = document.activeElement;
    if (active && active.closest && active.closest('#ccSettingsView') && /^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName)) return;
    X() && X().refreshSettings('team');
  }
  async function run(button, task) {
    if (cache.busy) return;
    cache.busy = true; if (button) button.disabled = true;
    try {
      const result = await task();
      if (result && result.ok === false) say(result.message || 'That could not finish.', true);
    } catch (error) { say((error && error.message) || 'That could not finish.', true); }
    finally { cache.busy = false; redraw(); }
  }

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const list = (value) => String(value || '').split(/[,;\s]+/).filter(Boolean);

  function render({ card, ICONS }) {
    const s = t.state || {}, m = mailSettings(), mail = s.mail || {};
    load(false);
    if (!t.uid || s.authRequired) {
      return `${card(ICONS.team, 'Not signed in', 'Sign in from the Team button to sync your hours and be included in the weekly timesheet.',
        '<button type="button" class="cc-x-btn" data-team="open-dialog">Sign in</button>')}`;
    }
    const message = cache.message ? `<p class="cc-s-note${cache.error ? ' cc-s-error' : ''}" role="status">${esc(cache.message)}</p>` : '';
    const role = s.pending ? 'Waiting for approval' : s.admin ? 'Admin' : 'Employee';
    let html = `${message}<h3>Your account</h3>
      ${card(ICONS.team, esc(s.displayName || s.email), `${esc(s.email)} · ${role}<br>${esc(s.message || '')}`,
        `<button type="button" class="cc-x-btn" data-team="sync">Sync now</button>`,
        `<div class="cc-s-extra"><div class="cc-s-row"><span>Sign out, or switch to another person</span><button type="button" class="cc-x-btn" data-team="open-dialog">Sign out…</button></div><div class="cc-s-row"><span>Remove your hours and login from this PC (they stay online)</span><button type="button" class="cc-x-btn" data-team="forget">Remove</button></div></div>`)}`;

    // Weekly email summary (everyone).
    const to = list(m.to), cc = list(m.cc);
    const status = !mail.installed ? 'The weekly sender has not checked in yet.' :
      (mail.message || (m.enabled ? 'On.' : 'Paused.')) + (mail.lastRun ? ` Last check ${new Date(mail.lastRun).toLocaleString()}.` : '');
    html += `<h3>Weekly timesheet email</h3>
      ${card(ICONS.mail, m.enabled ? 'On' : 'Off',
        `Each Monday–Sunday week, a preliminary PDF goes out Sunday at ${esc(hourName(m.sendHour))} Central, then a FINAL copy after Sunday only if something changed.`,
        '',
        `<div class="cc-s-extra"><div class="cc-s-row"><span>From</span><span>${esc(s.senderEmail || '')}</span></div>
          <div class="cc-s-row"><span>Send to</span><span>${to.length ? to.map(esc).join('<br>') : '<em>Nobody yet</em>'}</span></div>
          ${cc.length ? `<div class="cc-s-row"><span>Copy to</span><span>${cc.map(esc).join('<br>')}</span></div>` : ''}
          <div class="cc-s-row"><span>Sender status</span><span>${esc(status)}</span></div></div>`)}`;

    if (isAdmin()) {
      html += `<h3>Weekly email settings <small>(admins)</small></h3>
        ${card(ICONS.mail, 'Who gets the timesheet', 'Separate several addresses with commas. Changes apply from the next send.', '',
          `<div class="cc-s-extra cc-team-form">
            <label class="cc-s-row"><span>Send to</span><input type="text" class="cc-s-input" data-team-field="to" value="${esc(m.to)}" placeholder="boss@example.com"></label>
            <label class="cc-s-row"><span>Copy to (CC)</span><input type="text" class="cc-s-input" data-team-field="cc" value="${esc(m.cc)}" placeholder="optional"></label>
            <label class="cc-s-row"><span>Sunday send time</span><select class="cc-s-select" data-team-field="sendHour">${HOURS.map(([h, name]) => `<option value="${h}" ${Number(m.sendHour) === h ? 'selected' : ''}>${name}</option>`).join('')}</select></label>
            <label class="cc-s-row"><span>Sending</span><span class="cc-s-toggle"><span>${m.enabled ? 'On' : 'Off'}</span><input type="checkbox" class="cc-x-switch" data-team-field="enabled" ${m.enabled ? 'checked' : ''}></span></label>
            <div class="cc-s-row"><span>${m.updatedBy ? `Last changed by ${esc(m.updatedBy)}` : ''}</span><span><button type="button" class="cc-x-btn primary" data-team="save-mail">Save</button></span></div>
          </div>`)}
        ${card(ICONS.mail, 'The sender', `Runs in Google Apps Script under ${esc(s.senderEmail || 'the timesheet Gmail')}. Open it to check its log or run a test.`,
          '<button type="button" class="cc-x-btn" data-team="open-sender">Open</button>')}`;

      const requests = cache.requests || [], members = cache.members || [];
      html += `<h3>Join requests</h3>`;
      html += !cache.requests ? `<p class="cc-s-note">${cache.loading ? 'Loading…' : 'Not loaded.'}</p>` :
        !requests.length ? '<p class="cc-s-note">No one is waiting.</p>' :
        requests.map((r) => card(ICONS.team, esc(r.displayName || r.email), esc(r.email),
          `<span class="cc-team-buttons"><button type="button" class="cc-x-btn primary" data-team="approve" data-uid="${esc(r.uid)}">Approve</button><button type="button" class="cc-x-btn" data-team="decline" data-uid="${esc(r.uid)}">Decline</button></span>`)).join('');
      html += `<h3>Members</h3>`;
      html += !cache.members ? `<p class="cc-s-note">${cache.loading ? 'Loading…' : 'Not loaded.'}</p>` :
        members.map((mem) => {
          const self = mem.uid === t.uid;
          const state = mem.active === false ? 'Paused' : mem.role === 'admin' ? 'Admin' : 'Employee';
          const controls = self ? '<span class="cc-s-note">You</span>' :
            `<span class="cc-team-buttons"><button type="button" class="cc-x-btn" data-team="role" data-uid="${esc(mem.uid)}" data-role="${mem.role === 'admin' ? 'employee' : 'admin'}">${mem.role === 'admin' ? 'Make employee' : 'Make admin'}</button>
             <button type="button" class="cc-x-btn" data-team="active" data-uid="${esc(mem.uid)}" data-active="${mem.active === false ? 'true' : 'false'}">${mem.active === false ? 'Resume' : 'Pause'}</button></span>`;
          return card(ICONS.team, esc(mem.displayName || mem.email), `${esc(mem.email)} · ${state}`, controls);
        }).join('');
      html += `<button type="button" class="cc-x-btn" data-team="reload">Refresh members</button>`;
    }

    const previous = cache.previous || [];
    if (previous.length && !s.pending) {
      html += `<h3>Hours from the previous team</h3>
        <p class="cc-s-note">This PC still has hours saved from the old online team. Carry yours into this account so they sync and appear in the weekly timesheet. Only hours saved under your own email are shown. The old copy is kept.</p>
        ${previous.map((p) => card(ICONS.shift || ICONS.team, esc(p.displayName || p.email || 'Saved account'),
          `${esc(p.email)} · ${p.shifts} shifts${p.running ? ' · a shift was still running' : ''}${p.other ? '<br><em>A different email than yours. Only admins see this.</em>' : ''}`,
          `<button type="button" class="cc-x-btn" data-team="carry" data-prev="${p.key}">Carry over</button>`)).join('')}`;
    }
    return html;
  }

  // Buttons on the Team page (attached once; the page HTML is re-drawn freely).
  document.addEventListener('click', (e) => {
    const b = e.target.closest('#ccSettingsView [data-team]'); if (!b) return;
    const action = b.dataset.team;
    say('');
    if (action === 'open-dialog') { document.getElementById('teamAccountButton')?.click(); return; }
    if (action === 'forget') {
      document.getElementById('teamAccountButton')?.click();
      setTimeout(() => document.getElementById('ccTeamForget')?.click(), 50);
      return;
    }
    if (action === 'sync') run(b, async () => { t.flush(); const r = await bridge.sync(); t.refresh(); say('Synced.'); return r; });
    if (action === 'reload') run(b, async () => { cache.loadedAt = 0; cache.busy = false; await load(true); return { ok: true }; });
    if (action === 'open-sender') run(b, () => bridge.openEmailSetup());
    if (action === 'save-mail') run(b, async () => {
      const view = document.getElementById('ccSettingsView');
      const field = (name) => view.querySelector(`[data-team-field="${name}"]`);
      const result = await bridge.saveMailSettings({
        to: field('to').value, cc: field('cc').value, sendHour: Number(field('sendHour').value), enabled: field('enabled').checked
      });
      if (result && result.ok) { t.refresh(); say('Weekly email settings saved.'); }
      return result;
    });
    if (action === 'approve') run(b, async () => {
      const r = await bridge.approveMember(b.dataset.uid);
      if (r && r.ok) { say('Approved.'); cache.loadedAt = 0; cache.busy = false; await load(true); }
      return r;
    });
    if (action === 'decline') run(b, async () => {
      if (!window.confirm('Decline this request? They will not be able to use the team.')) return { ok: true };
      const r = await bridge.declineMember(b.dataset.uid);
      if (r && r.ok) { say('Declined.'); cache.loadedAt = 0; cache.busy = false; await load(true); }
      return r;
    });
    if (action === 'role') run(b, async () => {
      const toAdmin = b.dataset.role === 'admin';
      if (!window.confirm(toAdmin ? 'Make this person an admin? Admins can approve people, change who gets the weekly email and change other members.' : 'Make this admin a regular employee?')) return { ok: true };
      const r = await bridge.updateMember({ uid: b.dataset.uid, role: b.dataset.role });
      if (r && r.ok) { say('Role changed.'); cache.loadedAt = 0; cache.busy = false; await load(true); }
      return r;
    });
    if (action === 'active') run(b, async () => {
      const resume = b.dataset.active === 'true';
      if (!resume && !window.confirm('Pause this member? They keep their hours but cannot sync, and they are left out of the weekly email.')) return { ok: true };
      const r = await bridge.updateMember({ uid: b.dataset.uid, active: resume });
      if (r && r.ok) { say(resume ? 'Resumed.' : 'Paused.'); cache.loadedAt = 0; cache.busy = false; await load(true); }
      return r;
    });
    if (action === 'carry') run(b, async () => {
      if (!window.confirm('Add these saved hours to your account? Shifts already in your account are not duplicated, and the old copy stays on this PC.')) return { ok: true };
      t.flush();
      const r = await bridge.importPrevious(Number(b.dataset.prev));
      if (r && r.ok) { t.refresh(); say(r.conflict ? 'Some shifts differ. Open the Team button to choose which to keep.' : `Carried over ${r.shifts} shifts.`); }
      return r;
    });
  });

  // The team state is announced on every save (about once a second during a shift), so only
  // re-draw when something this page shows has actually changed.
  let lastSignature = '';
  window.addEventListener('cute-clock-team-state', () => {
    const s = t.state || {};
    const signature = JSON.stringify([t.uid, s.pending, s.admin, s.message, s.mail, s.mailSettings, s.authRequired, s.displayName]);
    if (signature === lastSignature) return;
    lastSignature = signature; redraw();
  });
  window.CuteClockTeamSettings = { render, reload: () => load(true) };
})();
