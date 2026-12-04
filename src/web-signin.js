/* Cute Clock web: "Forgot password?" on the sign-in box.
 * Loaded after team-ui.js, which builds the sign-in form. Web-only: the Windows app is unchanged.
 * Firebase sends its own reset email (free); the link opens Firebase's page to choose a new password. */
(function () {
  'use strict';
  const login = document.getElementById('ccTeamLogin');
  const email = document.getElementById('ccTeamEmail');
  const joinLabel = document.getElementById('ccTeamNameLabel');
  const bridge = window.cuteClockTeam;
  if (!login || !email || !bridge || typeof bridge.resetPassword !== 'function') return;

  const forgot = document.createElement('button');
  forgot.type = 'button'; forgot.id = 'ccWebForgot'; forgot.className = 'cc-team-link';
  forgot.textContent = 'Forgot password?';
  const note = document.createElement('p');
  note.id = 'ccWebForgotNote'; note.className = 'cc-team-muted';
  note.setAttribute('role', 'status'); note.setAttribute('aria-live', 'polite'); note.hidden = true;
  login.after(forgot, note);

  // Only offered on Sign in, not while creating a new login.
  const sync = () => { forgot.hidden = !joinLabel.hidden; if (forgot.hidden) note.hidden = true; };
  new MutationObserver(sync).observe(joinLabel, { attributes: true, attributeFilter: ['hidden'] });
  sync();

  const say = text => { note.textContent = text; note.hidden = false; };
  let busy = false;
  forgot.addEventListener('click', async () => {
    if (busy || forgot.hidden) return;
    const address = email.value.trim();
    if (!address || !email.checkValidity()) {
      say('Type your email above first, then press Forgot password? again.');
      email.focus();
      return;
    }
    busy = true; forgot.disabled = true; say('Sending…');
    const result = await bridge.resetPassword(address);
    say(result.message);
    busy = false; forgot.disabled = false;
  });
})();
