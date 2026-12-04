/* Cute Clock calendar calculations. No storage or schema migrations. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CuteClockCalendarCore = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const HOUR = 3600000;
  const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
  function key(value) {
    const d = new Date(value);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function parse(value) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
    if (!m) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    return key(d) === value ? d : null;
  }
  function startOfDay(value) { const d = new Date(value); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }
  function nextDay(value) { const d = new Date(value); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(); }
  function clip(start, end, left, right) { return Math.max(0, Math.min(end, right) - Math.max(start, left)); }
  function segments(value) {
    return Array.isArray(value) ? value.map(s => ({ start: Number(s && s.start), end: Number(s && s.end) }))
      .filter(s => Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start) : [];
  }
  function duration(session, type, left, right, now, active) {
    const list = segments(type === 'paid' ? session.paidSegments : session.breakSegments);
    let total = list.reduce((sum, s) => sum + clip(s.start, s.end, left, right), 0);
    if (active && (type === 'paid' ? session.status === 'running' : session.status === 'break')) {
      total += clip(finite(session.segmentStartedAt, now), now, left, right);
    } else if (!active && !list.length) {
      const start = finite(session.startedAt), end = finite(session.endedAt, start);
      const amount = Math.max(0, finite(type === 'paid' ? session.paidMs : session.breakMs));
      if (end > start) total += amount * clip(start, end, left, right) / (end - start);
    }
    return total;
  }
  function report(data, year, month, now = Date.now()) {
    const left = new Date(year, month, 1).getTime(), right = new Date(year, month + 1, 1).getTime();
    const completed = Array.isArray(data.sessions) ? data.sessions : [];
    const all = completed.filter(s => s && typeof s === 'object').map(session => ({ session, active: false }));
    if (data.activeSession && typeof data.activeSession === 'object') all.push({ session: data.activeSession, active: true });
    const days = new Map();
    let paidMs = 0, breakMs = 0, gross = 0, sessionCount = 0;
    for (const { session, active } of all) {
      const paid = duration(session, 'paid', left, right, now, active);
      const breaks = duration(session, 'break', left, right, now, active);
      const started = finite(session.startedAt, -1);
      if (paid > 0 || breaks > 0 || started >= left && started < right) sessionCount++;
      const rate = Math.max(0, finite(session.hourlyRate));
      paidMs += paid; breakMs += breaks; gross += paid / HOUR * rate;
      if (!paid && !breaks && !(started >= left && started < right)) continue;
      // Iterate calendar days, rather than 24-hour increments, across DST.
      for (let cursor = left; cursor < right; cursor = nextDay(cursor)) {
        const end = nextDay(cursor);
        const dp = duration(session, 'paid', cursor, end, now, active);
        const db = duration(session, 'break', cursor, end, now, active);
        if (!dp && !db && !(started >= cursor && started < end)) continue;
        const date = key(cursor), day = days.get(date) || { date, paidMs: 0, breakMs: 0, gross: 0, sessions: 0, active: false };
        day.paidMs += dp; day.breakMs += db; day.gross += dp / HOUR * rate; day.sessions++; day.active ||= active;
        days.set(date, day);
      }
    }
    return { year, month, paidMs, breakMs, gross, sessionCount, averageRate: paidMs ? gross / (paidMs / HOUR) : 0,
      workDays: [...days.values()].filter(d => d.paidMs > 0).length, days };
  }
  function activeTouchesDay(data, date, now = Date.now()) {
    const d = parse(date), session = data.activeSession;
    return Boolean(d && session && clip(finite(session.startedAt, now), now, d.getTime(), nextDay(d)) > 0);
  }
  function completedTouchesDay(session, left, right) {
    return session && clip(finite(session.startedAt), finite(session.endedAt), left, right) > 0;
  }
  function sliceSession(session, left, right, id) {
    const start = Math.max(finite(session.startedAt), left), end = Math.min(finite(session.endedAt), right);
    if (end <= start) return null;
    const cut = list => segments(list).map(s => ({ start: Math.max(start, s.start), end: Math.min(end, s.end) })).filter(s => s.end > s.start);
    const paidSegments = cut(session.paidSegments), breakSegments = cut(session.breakSegments);
    const paidMs = duration(session, 'paid', start, end, end, false), breakMs = duration(session, 'break', start, end, end, false);
    return { ...session, id, startedAt: start, endedAt: end, paidSegments, breakSegments, paidMs, breakMs,
      grossIncome: paidMs / HOUR * Math.max(0, finite(session.hourlyRate)), editedAt: Date.now() };
  }
  function clearDay(data, date, now = Date.now()) {
    const d = parse(date);
    if (!d) throw new Error('Choose a valid date.');
    if (activeTouchesDay(data, date, now)) throw new Error('Clock out before clearing a day that includes your active shift.');
    const left = d.getTime(), right = nextDay(d), result = [], sessions = Array.isArray(data.sessions) ? data.sessions : [];
    let affected = 0;
    for (const session of sessions) {
      if (!completedTouchesDay(session, left, right)) { result.push(session); continue; }
      affected++;
      const id = String(session.id || `session-${finite(session.startedAt)}`);
      // Retain either side of an overnight shift; clearing one date cannot erase another.
      const before = sliceSession(session, -Infinity, left, `${id}-before-${date}`);
      const after = sliceSession(session, right, Infinity, `${id}-after-${date}`);
      if (before) result.push(before);
      if (after) result.push(after);
    }
    return { data: { ...data, sessions: result.sort((a, b) => finite(a.startedAt) - finite(b.startedAt)) }, affected };
  }
  return { HOUR, key, parse, startOfDay, nextDay, clip, segments, duration, report, clearDay, activeTouchesDay };
});
