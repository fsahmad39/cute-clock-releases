/* Cute Clock v1.0.3 — two additional skins and their approved calendar view. */
(function () {
  'use strict';
  const core = window.CuteClockCalendarCore;
  const byId = id => document.getElementById(id);
  const app = byId('app');
  if (!app || !core) return;
  const TIME = 'cuteClock.timeData.v1', STACK = 'cuteClock.undoStack.v1';
  const SELECTED = 'cuteClock.calendar.selectedDate.v1', RETURN = 'cuteClock.calendar.return.v1';
  const icon = name => `<img class="cc-icon" src="../assets/icons/${name}.svg" alt="" aria-hidden="true" />`;
  const money = value => Number(value || 0).toLocaleString(undefined, { style: 'currency', currency: 'USD' });
  // 1.4.3: hh:mm:ss like the rest of the app (was decimal hours).
  const hours = ms => { const t = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(t / 3600)).padStart(2, '0')}:${String(Math.floor(t % 3600 / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
  const dateLabel = key => core.parse(key)?.toLocaleDateString(undefined, { weekday:'long', month:'long', day:'numeric', year:'numeric' }) || key;
  const duration = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(s / 3600)).padStart(2,'0')}:${String(Math.floor(s % 3600 / 60)).padStart(2,'0')}:${String(s % 60).padStart(2,'0')}`; };
  let selected = sessionStorage.getItem(SELECTED) || core.key(Date.now());
  let gridMonth = '', pendingDataText = null, currentReport = null;
  function readData() {
    try { const data = JSON.parse(localStorage.getItem(TIME) || 'null'); return data && typeof data === 'object' ? data : { sessions:[], activeSession:null }; }
    catch (_) { return { sessions:[], activeSession:null }; }
  }
  const view = document.createElement('section');
  view.id = 'calendarView'; view.className = 'cc-calendar'; view.setAttribute('aria-label','Monthly work calendar');
  view.innerHTML = `
    <div class="cc-calendar-main">
      <aside class="cc-calendar-metrics" aria-label="Monthly totals">
        <div class="cc-metric">${icon('dollar')}<span class="cc-metric-label">Monthly Income</span><strong id="calendarIncome" class="cc-metric-value">$0.00</strong></div>
        <div class="cc-metric">${icon('briefcase')}<span class="cc-metric-label">Paid Time</span><strong id="calendarHours" class="cc-metric-value">00:00:00</strong></div>
        <div class="cc-metric">${icon('chart')}<span class="cc-metric-label">Average Rate</span><strong id="calendarAverage" class="cc-metric-value">$0.00</strong></div>
      </aside>
      <section class="cc-calendar-panel" aria-label="Choose a work date">
        <div class="cc-calendar-eyebrow">Work Calendar</div>
        <div class="cc-calendar-navigation">
          <button id="calendarPrevious" type="button" aria-label="Previous calendar month">${icon('left')}</button>
          <div id="calendarMonth" class="cc-calendar-title" aria-live="polite"></div>
          <button id="calendarNext" type="button" aria-label="Next calendar month">${icon('right')}</button>
        </div>
        <div class="cc-calendar-weekdays" aria-hidden="true"><span>Sun</span><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span></div>
        <div id="calendarGrid" class="cc-calendar-grid" role="grid" aria-label="Work days"></div>
        <button id="calendarThemeGem" class="cc-calendar-gem" type="button" aria-label="Change Cute Clock skin" title="Change Cute Clock skin"></button>
      </section>
    </div>
    <div class="cc-calendar-actions">
      <button id="calendarAddHours" class="cc-calendar-action" type="button">${icon('plus')}<span>Add Hours</span></button>
      <button id="calendarEditDay" class="cc-calendar-action" type="button">${icon('pencil')}<span>Edit Day</span></button>
      <button id="calendarViewTotals" class="cc-calendar-action" type="button">${icon('bars')}<span>View Totals</span></button>
      <button id="calendarClearDay" class="cc-calendar-action" type="button">${icon('trash')}<span>Clear Day</span></button>
    </div>
    <div class="cc-calendar-footer" aria-label="Monthly summary"><span>Work Days<strong id="calendarWorkDays">0</strong></span><span>Paid Time<strong id="calendarFooterHours">00:00:00</strong></span><span>Total Income<strong id="calendarFooterIncome">$0.00</strong></span></div>`;
  app.appendChild(view);
  const dialog = document.createElement('div'); dialog.className = 'cc-clear-dialog'; dialog.hidden = true;
  dialog.innerHTML = `<section class="cc-clear-card" role="dialog" aria-modal="true" aria-labelledby="calendarClearTitle"><h2 id="calendarClearTitle">Clear this day?</h2><p id="calendarClearMessage"></p><div class="cc-dialog-actions"><button id="calendarClearCancel" type="button" class="cc-plain-button">Cancel</button><button id="calendarClearConfirm" type="button" class="cc-plain-button">Clear Day</button></div></section>`;
  app.appendChild(dialog);
  const back = document.createElement('button'); back.type = 'button'; back.className = 'cc-calendar-back cc-plain-button'; back.id = 'calendarBack'; back.textContent = 'Back to calendar';
  byId('monthlyView').querySelector('.monthly-header').appendChild(back);
  const dayActions = document.createElement('div'); dayActions.className = 'cc-timesheet-day-actions';
  dayActions.innerHTML = `<span id="calendarTimesheetDate" class="cc-filter-label"></span><button id="timesheetAddSession" class="cc-plain-button" type="button">Add Session</button>`;
  const preview = byId('timesheetPreview'); preview.parentNode.insertBefore(dayActions, preview);
  const today = document.createElement('span'); today.className = 'footer-label cc-footer-today'; today.innerHTML = 'Today <span id="newThemeTodayValue" class="value">00:00:00</span>';
  document.querySelector('.footer-strip').appendChild(today);
  function syncUndoButton() {
    let stack = []; try { stack = JSON.parse(sessionStorage.getItem(STACK) || '[]'); } catch (_) {}
    const last = stack.length ? stack[stack.length - 1].snapshot : null;
    for (const id of ['undoActionButton','miniUndoButton']) {
      const button = byId(id); if (!button) continue;
      button.disabled = !last; button.title = last ? `Undo ${last.label} (Ctrl+Z)` : 'Nothing to undo yet (Ctrl+Z)';
    }
  }
  function withoutNavigationUndo(action) {
    const stack = sessionStorage.getItem(STACK);
    action();
    if (stack === null) sessionStorage.removeItem(STACK); else sessionStorage.setItem(STACK, stack);
    syncUndoButton();
  }
  function syncIcons() {
    if (!app.classList.contains('new-skin')) return;
    for (const [id, glyph] of Object.entries({ clockTab:'clock', monthlyTab:'chart', taxesTab:'file', timesheetTab:'table', undoActionButton:'undo' })) {
      const element = byId(id); if (!element || element.querySelector('.cc-icon')) continue;
      if (id === 'undoActionButton') {
        const label = document.createElement('span'); label.className = 'cc-legacy-undo-label'; label.textContent = element.textContent;
        element.replaceChildren(label);
        const plain = document.createElement('span'); plain.className = 'cc-new-undo-label'; plain.textContent = 'Undo'; element.appendChild(plain);
      }
      element.insertAdjacentHTML('afterbegin',icon(glyph));
    }
    for (const [id,glyph] of Object.entries({clockIn:'play',clockOut:'stop',startBreak:'coffee',endBreak:'zap'})) {
      const element = byId(id).querySelector('.button-icon'); element.innerHTML = icon(glyph);
    }
  }
  function selectedMonth() {
    const value = app.dataset.selectedMonth;
    const parsed = /^(\d{4})-(\d{2})$/.exec(value || '');
    if (parsed) return { year:+parsed[1], month:+parsed[2] - 1, id:value };
    const date = new Date(); return { year:date.getFullYear(), month:date.getMonth(), id:core.key(date).slice(0,7) };
  }
  function renderCalendar() {
    byId('newThemeTodayValue').textContent = byId('dailyTotalValue')?.textContent || '00:00:00';
    if (!app.classList.contains('new-skin')) return;
    const month = selectedMonth(), data = readData(), now = Date.now();
    if (!core.parse(selected) || selected.slice(0,7) !== month.id) {
      selected = core.key(now).slice(0,7) === month.id ? core.key(now) : `${month.id}-01`;
      sessionStorage.setItem(SELECTED,selected);
    }
    currentReport = core.report(data,month.year,month.month,now);
    byId('calendarIncome').textContent = money(currentReport.gross);
    byId('calendarHours').textContent = hours(currentReport.paidMs);
    byId('calendarAverage').textContent = money(currentReport.averageRate);
    byId('calendarWorkDays').textContent = currentReport.workDays;
    byId('calendarFooterHours').textContent = hours(currentReport.paidMs);
    byId('calendarFooterIncome').textContent = money(currentReport.gross);
    byId('calendarMonth').textContent = new Date(month.year,month.month,1).toLocaleDateString(undefined,{month:'long',year:'numeric'});
    byId('calendarNext').disabled = byId('nextMonth').disabled;
    const grid = byId('calendarGrid');
    if (gridMonth !== month.id) {
      grid.replaceChildren();
      const first = new Date(month.year,month.month,1), start = new Date(month.year,month.month,1-first.getDay());
      for (let i=0;i<42;i++) {
        const d = new Date(start.getFullYear(),start.getMonth(),start.getDate()+i), cell = document.createElement('button');
        cell.type = 'button'; cell.className = 'cc-calendar-day'; cell.setAttribute('role','gridcell'); cell.dataset.date = core.key(d); cell.textContent = d.getDate();
        if (d.getMonth() !== month.month) { cell.classList.add('outside'); cell.disabled = true; }
        grid.appendChild(cell);
      }
      gridMonth = month.id;
    }
    for (const cell of grid.children) {
      const record = currentReport.days.get(cell.dataset.date), isSelected = cell.dataset.date === selected;
      cell.setAttribute('aria-selected',String(isSelected)); cell.tabIndex = isSelected ? 0 : -1;
      cell.classList.toggle('has-work',Boolean(record?.paidMs)); cell.classList.toggle('today',cell.dataset.date === core.key(now));
      cell.setAttribute('aria-label',`${dateLabel(cell.dataset.date)}${record ? `, paid ${duration(record.paidMs)}, earned ${money(record.gross)}` : ', no saved work'}`);
      cell.title = `${dateLabel(cell.dataset.date)}${record ? ` · ${hours(record.paidMs)} paid · ${money(record.gross)}` : ''}`;
    }
    const left = core.parse(selected).getTime(), right = core.nextDay(left);
    const hasCompleted = (Array.isArray(data.sessions) ? data.sessions : []).some(s => s && core.clip(Number(s.startedAt),Number(s.endedAt),left,right)>0);
    const live = core.activeTouchesDay(data,selected,now);
    byId('calendarClearDay').disabled = !hasCompleted || live;
    byId('calendarClearDay').title = live ? 'Clock out before clearing this day' : `Clear completed work for ${dateLabel(selected)}`;
    byId('calendarAddHours').disabled = left > core.startOfDay(now);
  }
  function openTimesheet(date) {
    for (const id of ['timesheetStart','timesheetEnd']) {
      byId(id).value = date; byId(id).dispatchEvent(new Event('change',{bubbles:true}));
    }
    byId('timesheetTab').click();
    byId('calendarTimesheetDate').textContent = dateLabel(date);
  }
  function addSession(date) {
    if (!core.parse(date) || core.parse(date).getTime() > core.startOfDay(Date.now())) return;
    openTimesheet(date);
    window.dispatchEvent(new CustomEvent('cute-clock-add-session',{detail:{date}}));
  }
  byId('calendarGrid').addEventListener('click',event => {
    const cell = event.target.closest('button[data-date]'); if (!cell || cell.disabled) return;
    selected = cell.dataset.date; sessionStorage.setItem(SELECTED,selected); renderCalendar();
  });
  byId('calendarGrid').addEventListener('keydown',event => {
    const offsets = {ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7};
    if (!(event.key in offsets)) return;
    event.preventDefault(); const next = core.parse(selected); next.setDate(next.getDate()+offsets[event.key]);
    if (core.key(next).slice(0,7) !== selected.slice(0,7)) return;
    selected = core.key(next); sessionStorage.setItem(SELECTED,selected); renderCalendar();
    byId('calendarGrid').querySelector(`[data-date="${selected}"]`)?.focus();
  });
  byId('calendarPrevious').addEventListener('click',() => { byId('previousMonth').click(); renderCalendar(); });
  byId('calendarNext').addEventListener('click',() => { byId('nextMonth').click(); renderCalendar(); });
  byId('calendarThemeGem').addEventListener('click',() => byId('skinSwitcher').click());
  byId('calendarEditDay').addEventListener('click',() => openTimesheet(selected));
  byId('calendarAddHours').addEventListener('click',() => addSession(selected));
  byId('timesheetAddSession').addEventListener('click',() => addSession(byId('timesheetStart').value));
  byId('calendarViewTotals').addEventListener('click',() => app.classList.add('calendar-detail'));
  back.addEventListener('click',() => app.classList.remove('calendar-detail'));
  byId('monthlyTab').addEventListener('click',() => { app.classList.remove('calendar-detail'); renderCalendar(); });
  const closeDialog = () => { dialog.hidden = true; byId('calendarClearDay').focus(); };
  byId('calendarClearCancel').addEventListener('click',closeDialog);
  byId('calendarClearDay').addEventListener('click',() => {
    byId('calendarClearMessage').textContent = `Remove the completed work recorded on ${dateLabel(selected)}? Work on other dates will be kept. Undo or Ctrl+Z can restore this change.`;
    dialog.hidden = false; byId('calendarClearCancel').focus();
  });
  dialog.addEventListener('keydown',event => {
    if (event.key === 'Escape') { event.preventDefault(); closeDialog(); }
    if (event.key === 'Tab') {
      event.preventDefault(); (document.activeElement === byId('calendarClearCancel') ? byId('calendarClearConfirm') : byId('calendarClearCancel')).focus();
    }
  });
  byId('calendarClearConfirm').addEventListener('click',() => {
    let oldText = null, oldStack = null;
    try {
      const result = core.clearDay(readData(),selected);
      if (!result.affected) { closeDialog(); return; }
      oldText = localStorage.getItem(TIME); oldStack = sessionStorage.getItem(STACK);
      const snapshot = { id:`undo-clear-${Date.now()}`,label:'Clear Day',createdAt:Date.now(),storage:{[TIME]:{exists:oldText!==null,value:oldText || ''}},
        ui:{view:'monthly',monthLabel:byId('monthLabel').textContent.trim(),compact:false,maximized:byId('restoreButtonTop').textContent.trim()==='❐'} };
      let stack = []; try { stack = JSON.parse(oldStack || '[]'); } catch (_) {}
      if (!Array.isArray(stack)) stack = [];
      stack.push({snapshot}); stack = stack.slice(-30);
      while (stack.length>1 && JSON.stringify(stack).length>2200000) stack.shift();
      sessionStorage.setItem(STACK,JSON.stringify(stack));
      sessionStorage.setItem(RETURN,JSON.stringify({month:selectedMonth().id}));
      pendingDataText = JSON.stringify(result.data); localStorage.setItem(TIME,pendingDataText);
      window.location.reload();
    } catch (error) {
      pendingDataText = null;
      try {
        if (oldText !== null) localStorage.setItem(TIME,oldText);
        if (oldStack !== null) sessionStorage.setItem(STACK,oldStack); else sessionStorage.removeItem(STACK);
        sessionStorage.removeItem(RETURN);
      } catch (_) {}
      byId('calendarClearMessage').textContent = String(error.message || error);
    }
  });
  // The base clock keeps an in-memory copy. Persist the pending edit last during reload.
  const preservePending = () => { if (pendingDataText !== null) localStorage.setItem(TIME,pendingDataText); };
  window.addEventListener('beforeunload',preservePending); window.addEventListener('pagehide',preservePending);
  document.addEventListener('visibilitychange',() => { if (document.hidden) preservePending(); });
  window.addEventListener('cute-clock-theme-changed',() => { syncIcons(); renderCalendar(); });
  window.addEventListener('cute-clock-month-changed',renderCalendar);
  const returnState = sessionStorage.getItem(RETURN);
  if (returnState) {
    sessionStorage.removeItem(RETURN);
    try {
      const state = JSON.parse(returnState);
      withoutNavigationUndo(() => {
        byId('monthlyTab').click();
        const target = core.parse(`${state.month}-01`), current = new Date();
        const months = target ? (current.getFullYear()-target.getFullYear())*12+current.getMonth()-target.getMonth() : 0;
        for(let i=0;i<Math.min(240,Math.max(0,months));i++) byId('previousMonth').click();
      });
    } catch (_) {}
  }
  syncIcons(); renderCalendar(); setInterval(renderCalendar,1000);
})();
