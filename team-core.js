/* Shared state contract. No credentials, network, timers, or application UI. */
'use strict';
var CuteClockTeamCore = (function () {
  var TIME_KEY = 'cuteClock.timeData.v1';
  var PREF_KEYS = [
    'cuteClock.hourlyRate', 'cuteClock.taxReservePercent',
    'cuteClock.timesheet.employee.v1', 'cuteClock.timesheet.company.v1',
    'cuteClock.timesheet.start.v1', 'cuteClock.timesheet.end.v1',
    'cuteClock.selectedAction.v1'
  ];
  var ACTION = 'cuteClock.selectedAction.v1';
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function stable(value) {
    if (value === undefined) return 'undefined';
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
    return '{' + Object.keys(value).sort().map(function (k) {
      return JSON.stringify(k) + ':' + stable(value[k]);
    }).join(',') + '}';
  }
  function equal(a, b) { return stable(a) === stable(b); }
  function activeValue(value) {
    if (!value) return null;
    var copy = clone(value);
    delete copy.updatedAt; // Existing renderer saves this heartbeat every 2 seconds.
    return copy;
  }
  function activeEqual(a, b) { return equal(activeValue(a), activeValue(b)); }
  function validNumber(n) { return typeof n === 'number' && Number.isFinite(n); }
  function validateSession(s, active) {
    if (!s || typeof s !== 'object' || Array.isArray(s) ||
        typeof s.id !== 'string' || !s.id || s.id.length > 256 ||
        !validNumber(s.startedAt) || s.startedAt <= 0 ||
        !validNumber(s.hourlyRate) || s.hourlyRate < 0) {
      throw new Error('A saved shift is invalid. Your previous data has been kept.');
    }
    if (active) {
      if (!['running', 'break'].includes(s.status) || !validNumber(s.segmentStartedAt) ||
          s.segmentStartedAt < s.startedAt) throw new Error('The active shift is invalid.');
    } else if (!validNumber(s.endedAt) || s.endedAt < s.startedAt) {
      throw new Error('A completed shift has an invalid end time.');
    }
    ['paidSegments', 'breakSegments'].forEach(function (key) {
      if (s[key] !== undefined && !Array.isArray(s[key])) throw new Error('Invalid shift segments.');
      (s[key] || []).forEach(function (part) {
        if (!part || !validNumber(part.start) || !validNumber(part.end) || part.end < part.start) {
          throw new Error('A saved work or break interval is invalid.');
        }
      });
    });
    ['paidMs', 'breakMs', 'grossIncome'].forEach(function (key) {
      if (s[key] !== undefined && (!validNumber(s[key]) || s[key] < 0)) throw new Error('Invalid saved shift total.');
    });
    if (JSON.stringify(s).length > 450000) throw new Error('This shift is too large to sync safely.');
    return clone(s);
  }
  function empty() { return { schemaVersion: 1, sessions: [], activeSession: null, prefs: {} }; }
  function normalize(input) {
    if (!input || typeof input !== 'object') throw new Error('The saved time data could not be read.');
    var sessions = input.sessions === undefined ? [] : input.sessions;
    if (!Array.isArray(sessions)) throw new Error('The saved session list is invalid.');
    var seen = new Set();
    var result = empty();
    result.sessions = sessions.map(function (s) {
      var row = validateSession(s, false);
      if (seen.has(row.id)) throw new Error('Two saved shifts have the same ID. Nothing was overwritten.');
      seen.add(row.id);
      return row;
    }).sort(function (a, b) { return a.startedAt - b.startedAt || a.id.localeCompare(b.id); });
    result.activeSession = input.activeSession ? validateSession(input.activeSession, true) : null;
    if (result.activeSession && seen.has(result.activeSession.id)) {
      throw new Error('The same shift is both active and completed. Review the conflicting copies.');
    }
    var prefs = input.prefs || {};
    PREF_KEYS.forEach(function (key) {
      if (Object.prototype.hasOwnProperty.call(prefs, key) && prefs[key] !== null) {
        if (typeof prefs[key] !== 'string' || prefs[key].length > 2000) throw new Error('A saved setting is invalid.');
        result.prefs[key] = prefs[key];
      }
    });
    return result;
  }
  function fromStorage(values) {
    var raw = values[TIME_KEY] ? JSON.parse(values[TIME_KEY]) : { sessions: [], activeSession: null };
    if (!raw || typeof raw !== 'object') throw new Error('Saved hours could not be read.');
    var prefs = {};
    PREF_KEYS.forEach(function (key) {
      if (values[key] !== undefined && values[key] !== null) prefs[key] = String(values[key]);
    });
    if (prefs[ACTION] === undefined && typeof raw.selectedAction === 'string') prefs[ACTION] = raw.selectedAction;
    return normalize({ sessions: raw.sessions, activeSession: raw.activeSession, prefs: prefs });
  }
  function toStorage(input) {
    var value = normalize(input);
    var data = { schemaVersion: 1, sessions: value.sessions, activeSession: value.activeSession };
    if (value.prefs[ACTION]) data.selectedAction = value.prefs[ACTION];
    var values = {};
    values[TIME_KEY] = JSON.stringify(data);
    PREF_KEYS.forEach(function (key) {
      if (value.prefs[key] !== undefined) values[key] = value.prefs[key];
    });
    return values;
  }
  function withStorageRecords(values, records) {
    var desired = clone(values);
    Object.keys(records || {}).forEach(function (key) {
      if (TRACKED_KEYS.indexOf(key) < 0) return;
      var record = records[key];
      if (record && record.exists) desired[key] = String(record.value);
      else delete desired[key];
    });
    if (Object.prototype.hasOwnProperty.call(records || {}, TIME_KEY)) {
      var time = records[TIME_KEY];
      if (!time || !time.exists) delete desired[ACTION];
      else {
        var raw = JSON.parse(time.value);
        if (raw && ['clockIn', 'clockOut', 'startBreak', 'endBreak'].includes(raw.selectedAction)) {
          desired[ACTION] = raw.selectedAction;
        } else delete desired[ACTION];
      }
    }
    return desired;
  }
  function rebaseUndo(records, before, after) {
    var desired = fromStorage(withStorageRecords(toStorage(before), records));
    var result = merge(before, desired, after);
    var chosen = result.conflicts.length ? merge(before, desired, after, 'local').snapshot : result.snapshot;
    var values = toStorage(chosen), rebased = clone(records);
    Object.keys(rebased).forEach(function (key) {
      if (TRACKED_KEYS.indexOf(key) >= 0) {
        rebased[key] = values[key] === undefined ? { exists: false, value: '' } :
          { exists: true, value: values[key] };
      }
    });
    return { storage: rebased, conflicts: result.conflicts };
  }
  function semantic(input) {
    var value = normalize(input);
    value.activeSession = activeValue(value.activeSession);
    value.sessions.sort(function (a, b) { return a.id.localeCompare(b.id); });
    return stable(value);
  }
  function sameSnapshot(a, b) { return semantic(a) === semantic(b); }
  function merge(baseInput, localInput, remoteInput, choice) {
    var base = normalize(baseInput), local = normalize(localInput), remote = normalize(remoteInput);
    var conflicts = [];
    function pick(b, l, r, equalFn, detail) {
      if (equalFn(l, r)) return cloneOrAbsent(l);
      if (equalFn(l, b)) return cloneOrAbsent(r);
      if (equalFn(r, b)) return cloneOrAbsent(l);
      conflicts.push(detail);
      return cloneOrAbsent(choice === 'remote' ? r : l);
    }
    function cloneOrAbsent(value) { return value === undefined ? undefined : clone(value); }
    function byId(rows) { return new Map(rows.map(function (s) { return [s.id, s]; })); }
    var bm = byId(base.sessions), lm = byId(local.sessions), rm = byId(remote.sessions);
    var ids = new Set([].concat(Array.from(bm.keys()), Array.from(lm.keys()), Array.from(rm.keys())));
    var output = empty();
    ids.forEach(function (id) {
      var row = pick(bm.get(id), lm.get(id), rm.get(id), equal, { kind: 'session', id: id });
      if (row !== undefined) output.sessions.push(row);
    });
    output.activeSession = pick(base.activeSession, local.activeSession, remote.activeSession,
      activeEqual, { kind: 'active-shift' });
    PREF_KEYS.forEach(function (key) {
      var value = pick(base.prefs[key], local.prefs[key], remote.prefs[key], equal, { kind: 'setting', key: key });
      if (value !== undefined) output.prefs[key] = value;
    });
    if (output.activeSession && output.sessions.some(function (s) { return s.id === output.activeSession.id; })) {
      conflicts.push({ kind: 'active-and-completed', id: output.activeSession.id });
      if (choice) {
        var side = choice === 'remote' ? remote : local;
        var activeId = output.activeSession.id;
        if (side.activeSession && side.activeSession.id === activeId) {
          output.sessions = output.sessions.filter(function (s) { return s.id !== activeId; });
        } else {
          output.activeSession = null;
        }
      }
    }
    if (choice || !conflicts.length) output = normalize(output);
    return { snapshot: output, conflicts: choice ? [] : conflicts };
  }
  var TRACKED_KEYS = [TIME_KEY].concat(PREF_KEYS);
  return {
    TIME_KEY: TIME_KEY, PREF_KEYS: PREF_KEYS, TRACKED_KEYS: TRACKED_KEYS,
    empty: empty, clone: clone, stable: stable, equal: equal, normalize: normalize,
    fromStorage: fromStorage, toStorage: toStorage, semantic: semantic, sameSnapshot: sameSnapshot,
    merge: merge, withStorageRecords: withStorageRecords, rebaseUndo: rebaseUndo
  };
})();
if (typeof module === 'object' && module.exports) module.exports = CuteClockTeamCore;
