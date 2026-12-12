'use strict';
/*
 * StudySprint: a personal study tracker.
 * Plain HTML/CSS/JavaScript, no libraries. All data lives in localStorage.
 * Every date is stored as a local 'YYYY-MM-DD' string, so comparisons are simple
 * string compares and day maths is done in UTC to avoid daylight-saving bugs.
 */
(() => {
  const KEY = 'studysprint:v1';
  const DAY_MS = 86400000;
  const NEGLECT_DAYS = 3;        // alert when a subject hasn't been studied for this many days
  const $ = (id) => document.getElementById(id);

  /* ---------- date helpers ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const toStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const todayStr = () => toStr(new Date());
  const parts = (s) => s.split('-').map(Number);
  const dayIndex = (s) => { const [y, m, d] = parts(s); return Math.round(Date.UTC(y, m - 1, d) / DAY_MS); };
  const daysBetween = (a, b) => dayIndex(b) - dayIndex(a);
  const addDays = (s, n) => { const [y, m, d] = parts(s); return toStr(new Date(y, m - 1, d + n)); };
  function isRealDate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const [y, m, d] = parts(s);
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  }
  function fmtDate(s, long = true) {
    const [y, m, d] = parts(s);
    const opts = long ? { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' };
    return new Date(y, m - 1, d).toLocaleDateString('en-IN', opts);
  }

  /* ---------- number / text helpers ---------- */
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const hours1 = (min) => String(Math.round((min / 60) * 10) / 10);           // 285 -> "4.8"
  function fmtDur(min) {                                                        // 420 -> "7 hours", 375 -> "6 h 15 min"
    min = Math.round(min);
    const h = Math.floor(min / 60), m = min % 60;
    if (!h) return `${m} min`;
    if (!m) return plural(h, 'hour');
    return `${h} h ${m} min`;
  }
  const clean = (s) => s.replace(/\s+/g, ' ').trim();
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

  /* ---------- storage ---------- */
  const defaults = () => ({ sessions: [], goalHours: 10, exam: null });
  const validSession = (s) =>
    s && typeof s.id === 'string' && isRealDate(s.date) && typeof s.subject === 'string' && s.subject &&
    Number.isInteger(s.minutes) && s.minutes > 0 && [1, 2, 3, 4, 5].includes(s.confidence);

  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY));
      if (raw && Array.isArray(raw.sessions)) {
        const st = { ...defaults(), ...raw, sessions: raw.sessions.filter(validSession) };
        if (!(st.goalHours > 0)) st.goalHours = 10;
        return st;
      }
    } catch (e) { /* corrupted data: start fresh */ }
    return defaults();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { flash('formMsg', 'Could not save: browser storage is blocked or full.', true); }
  }

  const state = load();
  let editingId = null;
  let chartRange = 'week';
  const filters = { q: '', subject: '', from: '', to: '' };

  /* ---------- calculations ---------- */
  function computeStats() {
    const today = todayStr();
    const weekStart = addDays(today, -6);          // "this week" = today + the 6 days before it
    const bySubject = new Map();
    const studyDays = new Set();
    let weekMin = 0, weekCount = 0;

    for (const s of state.sessions) {
      const inWeek = s.date >= weekStart && s.date <= today;
      if (inWeek) { weekMin += s.minutes; weekCount++; }
      studyDays.add(s.date);
      let o = bySubject.get(s.subject);
      if (!o) { o = { name: s.subject, min: 0, weekMin: 0, confSum: 0, n: 0, last: s.date }; bySubject.set(s.subject, o); }
      o.min += s.minutes;
      if (inWeek) o.weekMin += s.minutes;
      o.confSum += s.confidence;
      o.n++;
      if (s.date > o.last) o.last = s.date;
    }

    const subjects = [...bySubject.values()].map((o) => ({
      ...o,
      avgConf: o.confSum / o.n,
      daysSince: Math.max(0, daysBetween(o.last, today)),
    }));

    // Weakest = lowest average confidence; ties go to the subject with less study time.
    let weakest = null;
    for (const o of subjects) {
      if (!weakest || o.avgConf < weakest.avgConf || (o.avgConf === weakest.avgConf && o.min < weakest.min)) weakest = o;
    }

    // Streak = consecutive days with a session, ending today (or yesterday if today is still open).
    const studiedToday = studyDays.has(today);
    let streak = 0;
    for (let d = studiedToday ? today : addDays(today, -1); studyDays.has(d); d = addDays(d, -1)) streak++;

    return { today, weekStart, weekMin, weekCount, subjects, weakest, streak, studiedToday, goalMin: state.goalHours * 60 };
  }

  function buildAlerts(st) {
    const out = [];
    if (!state.sessions.length) {
      out.push({ type: 'info', icon: '👋', text: 'Log your first study session and your alerts will appear here.', sub: 'Or tap “Load sample data” to try the app.' });
      return out;
    }

    // Date-based alert: subjects not studied for 3+ days.
    const neglected = st.subjects.filter((s) => s.daysSince >= NEGLECT_DAYS).sort((a, b) => b.daysSince - a.daysSince);
    for (const s of neglected) {
      out.push({ type: 'warn', icon: '⏰', text: `You haven't studied ${s.name} for ${plural(s.daysSince, 'day')}. Time to revise it!`, sub: `Last session: ${fmtDate(s.last)}` });
    }

    // Goal alert: remaining time from the last-7-days total.
    const left = st.goalMin - st.weekMin;
    if (left > 0) {
      out.push({ type: 'info', icon: '🎯', text: `You're ${fmtDur(left)} short of this week's target.`, sub: `${fmtDur(st.weekMin)} done of ${fmtDur(st.goalMin)} in the last 7 days.` });
    } else {
      out.push({ type: 'ok', icon: '🏆', text: `Weekly target reached: ${fmtDur(st.weekMin)} in the last 7 days.`, sub: 'Great work. Keep the rhythm going.' });
    }

    if (st.weakest && st.subjects.length > 1 && st.weakest.avgConf <= 2.5) {
      out.push({ type: 'warn', icon: '📉', text: `Your confidence in ${st.weakest.name} is low (${st.weakest.avgConf.toFixed(1)} / 5). Plan an extra revision session.` });
    }

    if (state.exam) {
      const d = daysBetween(st.today, state.exam.date);
      if (d >= 0 && d <= 14) {
        out.push({ type: d <= 3 ? 'warn' : 'info', icon: '📅', text: d === 0 ? `Your ${state.exam.name} exam is today. Good luck!` : `Your ${state.exam.name} exam is in ${plural(d, 'day')}.` });
      }
    }

    if (!st.studiedToday && st.streak > 0) {
      out.push({ type: 'info', icon: '🔥', text: `Study today to keep your ${plural(st.streak, 'day')} streak going.` });
    }

    if (!neglected.length) {
      out.push({ type: 'ok', icon: '✅', text: `Every subject has been studied in the last ${NEGLECT_DAYS} days. Nice balance.` });
    }
    return out;
  }

  function filteredSessions() {
    const q = filters.q.toLowerCase();
    return state.sessions
      .filter((s) =>
        (!filters.subject || s.subject === filters.subject) &&
        (!filters.from || s.date >= filters.from) &&
        (!filters.to || s.date <= filters.to) &&
        (!q || `${s.subject} ${s.topic || ''}`.toLowerCase().includes(q)))
      .sort(byNewest);
  }
  const byNewest = (a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0);

  /* ---------- rendering ---------- */
  function render() {
    const st = computeStats();
    renderStats(st);
    renderAlerts(st);
    renderChart(st);
    renderSubjectLists(st);
    renderHistory();
    renderExam(st);
  }

  function renderStats(st) {
    $('statWeek').textContent = `${hours1(st.weekMin)} h`;
    $('statWeekSub').textContent = `${plural(st.weekCount, 'session')} since ${fmtDate(st.weekStart, false)}`;

    const pct = st.goalMin ? Math.min(100, Math.round((st.weekMin / st.goalMin) * 100)) : 0;
    $('statGoal').textContent = `${pct}%`;
    $('goalFill').style.width = `${pct}%`;
    $('goalBar').setAttribute('aria-valuenow', pct);
    $('goalBar').classList.toggle('done', pct >= 100);
    $('statGoalSub').textContent = `${hours1(st.weekMin)} of ${state.goalHours} h`;

    if (st.weakest) {
      $('statWeak').textContent = st.weakest.name;
      $('statWeakSub').textContent = `Avg confidence ${st.weakest.avgConf.toFixed(1)} / 5 · ${plural(st.weakest.n, 'session')}`;
    } else {
      $('statWeak').textContent = '—';
      $('statWeakSub').textContent = 'Log sessions to find out';
    }

    $('statStreak').textContent = plural(st.streak, 'day');
    $('statStreakSub').textContent = st.studiedToday ? 'Studied today ✓' : st.streak ? 'Study today to keep it' : 'Log a session to start';
  }

  function renderAlerts(st) {
    $('alerts').innerHTML = buildAlerts(st).map((a) => `
      <li class="alert ${a.type}">
        <span class="alert-icon" aria-hidden="true">${a.icon}</span>
        <p>${esc(a.text)}${a.sub ? `<br><small>${esc(a.sub)}</small>` : ''}</p>
      </li>`).join('');
  }

  function renderChart(st) {
    const key = chartRange === 'week' ? 'weekMin' : 'min';
    const rows = st.subjects.filter((s) => s[key] > 0).sort((a, b) => b[key] - a[key]);
    const box = $('chart');
    if (!rows.length) {
      box.innerHTML = `<p class="empty">${chartRange === 'week' ? 'No sessions in the last 7 days yet.' : 'No sessions yet.'}</p>`;
      $('chartNote').textContent = '';
      return;
    }
    const max = rows[0][key];
    const total = rows.reduce((t, r) => t + r[key], 0);
    const weakName = st.weakest && st.subjects.length > 1 ? st.weakest.name : null;
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', 'Study hours per subject: ' + rows.map((r) => `${r.name} ${hours1(r[key])} hours`).join(', '));
    box.innerHTML = rows.map((r) => `
      <div class="bar-row">
        <span class="bar-name" title="${esc(r.name)}">${esc(r.name)}</span>
        <span class="bar-track"><span class="bar-fill${r.name === weakName ? ' weak' : ''}" style="width:${Math.max(3, (r[key] / max) * 100)}%"></span></span>
        <span class="bar-val">${hours1(r[key])} h</span>
      </div>`).join('');
    $('chartNote').innerHTML = `Total ${esc(fmtDur(total))}` + (weakName && rows.some((r) => r.name === weakName) ? ` · <span class="key"></span>weakest subject` : '');
  }

  function renderSubjectLists(st) {
    const names = st.subjects.map((s) => s.name).sort((a, b) => a.localeCompare(b));
    $('subjectList').innerHTML = names.map((n) => `<option value="${esc(n)}"></option>`).join('');
    const sel = $('qSubject');
    if (filters.subject && !names.includes(filters.subject)) filters.subject = '';
    sel.innerHTML = '<option value="">All subjects</option>' + names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
    sel.value = filters.subject;
  }

  function renderHistory() {
    const list = $('history');
    const badRange = filters.from && filters.to && filters.from > filters.to;
    $('eFilter').textContent = badRange ? '“From” date is after the “To” date.' : '';
    const active = filters.q || filters.subject || filters.from || filters.to;
    $('clearFilters').hidden = !active;

    if (!state.sessions.length) {
      $('listCount').textContent = 'No sessions yet';
      list.innerHTML = '<li class="empty">Your logged sessions will show up here, newest first.</li>';
      return;
    }
    const rows = badRange ? [] : filteredSessions();
    $('listCount').textContent = active ? `Showing ${rows.length} of ${plural(state.sessions.length, 'session')}` : plural(state.sessions.length, 'session');
    if (!rows.length) {
      list.innerHTML = '<li class="empty">No sessions match these filters.</li>';
      return;
    }
    list.innerHTML = rows.map((s) => {
      const label = `${s.subject} on ${fmtDate(s.date)}`;
      return `
      <li class="entry" data-id="${esc(s.id)}">
        <div>
          <p class="entry-title">${esc(s.subject)}${s.topic ? ` <span class="topic">· ${esc(s.topic)}</span>` : ''}</p>
          <p class="entry-meta">${esc(fmtDate(s.date))} · ${esc(fmtDur(s.minutes))}</p>
        </div>
        <span class="conf${s.confidence <= 2 ? ' low' : ''}" title="Confidence ${s.confidence} of 5" aria-label="Confidence ${s.confidence} of 5">${'●'.repeat(s.confidence)}${'○'.repeat(5 - s.confidence)}</span>
        <div class="entry-actions">
          <button type="button" class="btn small" data-act="edit" aria-label="Edit ${esc(label)}">Edit</button>
          <button type="button" class="btn small danger" data-act="delete" aria-label="Delete ${esc(label)}">Delete</button>
        </div>
      </li>`;
    }).join('');
  }

  function renderExam(st) {
    const show = $('examShow');
    $('examClear').hidden = !state.exam;
    if (!state.exam) { show.hidden = true; return; }
    const d = daysBetween(st.today, state.exam.date);
    show.hidden = false;
    show.textContent = d > 0 ? `📅 ${state.exam.name}: ${plural(d, 'day')} to go (${fmtDate(state.exam.date)})`
      : d === 0 ? `📅 ${state.exam.name} is today. Good luck!`
      : `📅 ${state.exam.name} was on ${fmtDate(state.exam.date)}. Set your next exam.`;
  }

  function flash(id, text, bad = false) {
    const el = $(id);
    el.textContent = text;
    el.classList.toggle('bad', bad);
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.textContent = ''; }, 3500);
  }

  /* ---------- F1 + F3: add / edit form ---------- */
  const fields = { date: 'fDate', minutes: 'fMinutes', subject: 'fSubject', topic: 'fTopic' };
  const errIds = { date: 'eDate', minutes: 'eMinutes', subject: 'eSubject', topic: 'eTopic', confidence: 'eConfidence' };

  function readForm() {
    const checked = document.querySelector('input[name="confidence"]:checked');
    return {
      date: $('fDate').value,
      dateBad: $('fDate').validity.badInput,
      minutesRaw: $('fMinutes').value.trim(),
      minutesBad: $('fMinutes').validity.badInput,
      subject: clean($('fSubject').value),
      topic: clean($('fTopic').value),
      confidence: checked ? Number(checked.value) : null,
    };
  }

  function validate(v) {
    const e = {};
    const today = todayStr();
    if (v.dateBad) e.date = 'That date does not exist.';
    else if (!v.date) e.date = 'Pick the date of the session.';
    else if (!isRealDate(v.date)) e.date = 'That date does not exist.';
    else if (v.date > today) e.date = 'You can’t log a session in the future.';
    else if (v.date < '2000-01-01') e.date = 'That date is too far in the past.';

    if (!v.subject) e.subject = 'Enter the subject you studied.';
    else if (v.subject.length > 40) e.subject = 'Keep the subject under 40 characters.';
    if (v.topic.length > 60) e.topic = 'Keep the topic under 60 characters.';

    if (v.minutesBad) e.minutes = 'Enter minutes as a number.';
    else if (v.minutesRaw === '') e.minutes = 'Enter how many minutes you studied.';
    else {
      const m = Number(v.minutesRaw);
      if (!Number.isFinite(m)) e.minutes = 'Enter minutes as a number.';
      else if (m <= 0) e.minutes = 'Minutes must be more than 0.';
      else if (!Number.isInteger(m)) e.minutes = 'Use whole minutes (no decimals).';
      else if (m > 1440) e.minutes = 'A day only has 1440 minutes.';
      else if (!e.date) {
        const sameDay = state.sessions.filter((s) => s.date === v.date && s.id !== editingId).reduce((t, s) => t + s.minutes, 0);
        if (sameDay + m > 1440) e.minutes = `That makes more than 24 hours on this date (${fmtDur(sameDay)} already logged).`;
      }
    }

    if (!v.confidence) e.confidence = 'Choose a confidence from 1 to 5.';
    return e;
  }

  function showErrors(e) {
    for (const [k, id] of Object.entries(errIds)) {
      $(id).textContent = e[k] || '';
      if (fields[k]) $(fields[k]).setAttribute('aria-invalid', e[k] ? 'true' : 'false');
    }
  }

  // Reuse the existing spelling of a subject, so "maths" and "Maths" count as one subject.
  function canonicalSubject(name) {
    const hit = state.sessions.find((s) => s.id !== editingId && s.subject.toLowerCase() === name.toLowerCase());
    return hit ? hit.subject : name;
  }

  function resetForm(keepDate) {
    const date = $('fDate').value;
    $('entryForm').reset();
    $('fDate').value = keepDate && date ? date : todayStr();
    showErrors({});
  }

  function startEdit(id) {
    const s = state.sessions.find((x) => x.id === id);
    if (!s) return;
    editingId = id;
    $('fDate').value = s.date;
    $('fMinutes').value = s.minutes;
    $('fSubject').value = s.subject;
    $('fTopic').value = s.topic || '';
    document.querySelector(`input[name="confidence"][value="${s.confidence}"]`).checked = true;
    showErrors({});
    $('form-h').textContent = 'Edit study session';
    $('submitBtn').textContent = 'Save changes';
    $('cancelEdit').hidden = false;
    $('formCard').classList.add('editing');
    $('formCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('fSubject').focus({ preventScroll: true });
  }

  function stopEdit() {
    editingId = null;
    $('form-h').textContent = 'Log a study session';
    $('submitBtn').textContent = 'Add session';
    $('cancelEdit').hidden = true;
    $('formCard').classList.remove('editing');
    resetForm(false);
  }

  $('entryForm').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const v = readForm();
    const errs = validate(v);
    showErrors(errs);
    const first = Object.keys(errIds).find((k) => errs[k]);
    if (first) {
      if (first === 'confidence') document.querySelector('input[name="confidence"]').focus();
      else $(fields[first]).focus();
      flash('formMsg', 'Please fix the highlighted fields.', true);
      return;
    }
    const data = { date: v.date, subject: canonicalSubject(v.subject), topic: v.topic, minutes: Number(v.minutesRaw), confidence: v.confidence };
    if (editingId) {
      Object.assign(state.sessions.find((s) => s.id === editingId), data);
      save();
      stopEdit();
      flash('formMsg', 'Session updated.');
    } else {
      state.sessions.push({ id: uid(), created: Date.now(), ...data });
      save();
      resetForm(true);
      flash('formMsg', `Added ${fmtDur(data.minutes)} of ${data.subject}.`);
    }
    render();
  });

  // Clear a field's error as soon as the user changes it.
  $('entryForm').addEventListener('input', (ev) => {
    const key = ev.target.name === 'confidence' ? 'confidence' : Object.keys(fields).find((k) => fields[k] === ev.target.id);
    if (key) { $(errIds[key]).textContent = ''; if (fields[key]) ev.target.setAttribute('aria-invalid', 'false'); }
  });
  $('cancelEdit').addEventListener('click', stopEdit);

  /* ---------- F2 + F3: history actions ---------- */
  $('history').addEventListener('click', (ev) => {
    const btn = ev.target.closest('button[data-act]');
    if (!btn) return;
    const id = btn.closest('.entry').dataset.id;
    if (btn.dataset.act === 'edit') return startEdit(id);
    const s = state.sessions.find((x) => x.id === id);
    if (!s || !confirm(`Delete ${s.subject} (${fmtDur(s.minutes)}) on ${fmtDate(s.date)}?`)) return;
    state.sessions = state.sessions.filter((x) => x.id !== id);
    if (editingId === id) stopEdit();
    save();
    render();
    flash('formMsg', 'Session deleted.');
  });

  /* ---------- F4: filters ---------- */
  const bindFilter = (id, key, evt) => $(id).addEventListener(evt, (e) => { filters[key] = key === 'q' ? e.target.value.trim() : e.target.value; renderHistory(); });
  bindFilter('qSearch', 'q', 'input');
  bindFilter('qSubject', 'subject', 'change');
  bindFilter('qFrom', 'from', 'change');
  bindFilter('qTo', 'to', 'change');
  $('clearFilters').addEventListener('click', () => {
    Object.assign(filters, { q: '', subject: '', from: '', to: '' });
    $('qSearch').value = ''; $('qSubject').value = ''; $('qFrom').value = ''; $('qTo').value = '';
    renderHistory();
  });

  /* ---------- F5: goal + chart range ---------- */
  $('goalForm').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const raw = $('fGoal').value.trim();
    const h = Number(raw);
    let err = '';
    if ($('fGoal').validity.badInput || raw === '' || !Number.isFinite(h)) err = 'Enter your goal in hours, e.g. 10.';
    else if (h <= 0) err = 'The goal must be more than 0 hours.';
    else if (h > 168) err = 'A week only has 168 hours.';
    $('eGoal').textContent = err;
    $('fGoal').setAttribute('aria-invalid', err ? 'true' : 'false');
    if (err) return;
    state.goalHours = Math.round(h * 2) / 2;           // half-hour steps
    $('fGoal').value = state.goalHours;
    save();
    render();
    flash('goalMsg', `Goal set to ${state.goalHours} hours a week.`);
  });

  document.querySelectorAll('[data-range]').forEach((b) => b.addEventListener('click', () => {
    chartRange = b.dataset.range;
    document.querySelectorAll('[data-range]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    renderChart(computeStats());
  }));

  /* ---------- Bonus: exam countdown ---------- */
  $('examForm').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const name = clean($('fExamName').value);
    const date = $('fExamDate').value;
    let err = '';
    if (!name) err = 'Enter the exam name.';
    else if ($('fExamDate').validity.badInput || !isRealDate(date)) err = 'Pick a valid exam date.';
    else if (date < todayStr()) err = 'The exam date has already passed.';
    $('eExam').textContent = err;
    if (err) return;
    state.exam = { name, date };
    save();
    $('examForm').reset();
    render();
  });
  $('examClear').addEventListener('click', () => { state.exam = null; save(); render(); });

  /* ---------- Bonus: focus timer ---------- */
  const timer = { total: 25 * 60, left: 25 * 60, endAt: 0, id: null };
  const mmss = (sec) => `${pad(Math.floor(sec / 60))}:${pad(sec % 60)}`;
  const studiedMin = () => Math.ceil((timer.total - timer.left) / 60);
  function drawTimer() {
    $('timerDisplay').textContent = mmss(timer.left);
    $('timerStart').textContent = timer.id ? 'Pause' : timer.left < timer.total && timer.left > 0 ? 'Resume' : 'Start';
    $('timerLog').disabled = timer.total - timer.left < 60;
    document.title = timer.id ? `${mmss(timer.left)} · StudySprint` : 'StudySprint — Smart Study Planner';
  }
  function tick() {
    timer.left = Math.max(0, Math.round((timer.endAt - Date.now()) / 1000));
    if (timer.left === 0) {
      clearInterval(timer.id); timer.id = null;
      flash('timerMsg', 'Time’s up! Tap “Log this time” to save the session.');
    }
    drawTimer();
  }
  $('timerStart').addEventListener('click', () => {
    if (timer.id) { clearInterval(timer.id); timer.id = null; tick(); return drawTimer(); }
    if (timer.left === 0) timer.left = timer.total;
    timer.endAt = Date.now() + timer.left * 1000;
    timer.id = setInterval(tick, 500);
    drawTimer();
  });
  $('timerReset').addEventListener('click', () => { clearInterval(timer.id); timer.id = null; timer.left = timer.total; drawTimer(); });
  document.querySelectorAll('[data-min]').forEach((b) => b.addEventListener('click', () => {
    clearInterval(timer.id); timer.id = null;
    timer.total = timer.left = Number(b.dataset.min) * 60;
    document.querySelectorAll('[data-min]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    drawTimer();
  }));
  $('timerLog').addEventListener('click', () => {
    if (timer.id) { clearInterval(timer.id); timer.id = null; tick(); }
    const mins = studiedMin();
    if (editingId) stopEdit();
    $('fDate').value = todayStr();
    $('fMinutes').value = mins;
    timer.left = timer.total;
    drawTimer();
    $('formCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('fSubject').focus({ preventScroll: true });
    flash('formMsg', `${mins} min filled in. Add the subject and confidence, then save.`);
  });

  /* ---------- data tools ---------- */
  function sampleSessions() {
    // Fictional data, dated relative to today so the alerts always show something useful.
    const rows = [
      [0, 'Maths', 'Algebra', 45, 3], [1, 'English', 'Essay writing', 30, 4], [1, 'Maths', 'Trigonometry', 60, 2],
      [2, 'History', 'Mughal Empire', 40, 4], [4, 'Science', 'Chemical reactions', 50, 2], [5, 'Maths', 'Algebra', 35, 3],
      [6, 'English', 'Grammar', 25, 4], [8, 'Science', 'Light', 45, 3], [9, 'History', 'French Revolution', 30, 3],
      [11, 'Maths', 'Probability', 50, 2], [12, 'Geography', 'Climate', 20, 3],
    ];
    const t = todayStr(), now = Date.now();
    return rows.map(([ago, subject, topic, minutes, confidence], i) => ({ id: uid(), created: now - i, date: addDays(t, -ago), subject, topic, minutes, confidence }));
  }
  $('loadSample').addEventListener('click', () => {
    if (state.sessions.length && !confirm('Replace your current sessions with sample data?')) return;
    if (editingId) stopEdit();
    state.sessions = sampleSessions();
    save();
    render();
    flash('formMsg', 'Sample data loaded (fictional).');
  });
  $('clearAll').addEventListener('click', () => {
    if (!confirm('Delete all sessions, your goal and exam? This cannot be undone.')) return;
    Object.assign(state, defaults());
    if (editingId) stopEdit();
    save();
    $('fGoal').value = state.goalHours;
    render();
  });

  /* ---------- start ---------- */
  function refreshToday() {
    const t = todayStr();
    $('today').textContent = fmtDate(t);
    $('fDate').max = t;
    $('fExamDate').min = t;
  }
  refreshToday();
  resetForm(false);
  $('fGoal').value = state.goalHours;
  drawTimer();
  render();

  // Recalculate when the tab comes back (the date may have changed overnight)
  // and when another tab changes the data.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { refreshToday(); render(); } });
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    const fresh = load();
    Object.assign(state, fresh);
    render();
  });
})();
