/* Rust Field Guide - study companion for the Rust Book.
   No dependencies, no network calls at runtime. Progress lives in localStorage. */
(() => {
  'use strict';

  const BOOK = window.__BOOK__;
  const BOOK_BASE = 'https://doc.rust-lang.org/book/';
  const STORE_KEY = 'rfg.v1';

  /* ------------------------------------------------------------------ i18n */
  const I18N = window.__RFG_I18N__ || {};
  const LANGS = ['ko', 'en', 'zh', 'ja'];
  const HTML_LANG = { ko: 'ko', en: 'en', zh: 'zh-Hans', ja: 'ja' };
  const LANG_KEY = 'rfg.lang';
  const NUM_LOCALE = { ko: 'ko-KR', en: 'en-US', zh: 'zh-CN', ja: 'ja-JP' };
  let lang = 'ko';

  const pack = (code) => I18N[code] || I18N.ko || {};
  const t = (key, ...args) => {
    const name = key.indexOf('ui.') === 0 ? key.slice(3) : key;
    const dict = (pack(lang).ui || {})[name];
    const raw = dict != null ? dict : ((pack('ko').ui || {})[name]);
    if (raw == null) return '';
    return args.reduce((out, value, i) => out.split('{' + i + '}').join(String(value)), raw);
  };
  let LAB = pack(lang).lab || [];
  let QUIZ = pack(lang).quiz || [];

  /* ------------------------------------------------------------- storage */
  const store = (() => {
    try {
      localStorage.setItem('__rfg_probe', '1');
      localStorage.removeItem('__rfg_probe');
      return localStorage;
    } catch (err) {
      const mem = new Map();
      return {
        getItem: (k) => (mem.has(k) ? mem.get(k) : null),
        setItem: (k, v) => mem.set(k, v),
        removeItem: (k) => mem.delete(k),
        memoryOnly: true
      };
    }
  })();

  /* --------------------------------------------------------------- theme */
  const root = document.documentElement;
  const themeBtn = document.getElementById('theme-toggle');
  const paintTheme = (mode) => {
    const dark = mode === 'dark';
    root.dataset.theme = dark ? 'dark' : 'light';
    if (!themeBtn) return;
    themeBtn.setAttribute('aria-pressed', String(dark));
    themeBtn.textContent = t(dark ? 'theme.toLight' : 'theme.toDark');
    themeBtn.setAttribute('aria-label', t(dark ? 'theme.toLightAria' : 'theme.toDarkAria'));
  };
  paintTheme(root.dataset.theme === 'dark' ? 'dark' : 'light');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
      try { store.setItem('rfg.theme', next); } catch (e) {}
      paintTheme(next);
    });
  }

  const todayISO = () => {
    const d = new Date();
    const off = d.getTimezoneOffset();
    return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10);
  };

  const defaults = () => ({ done: {}, pace: 30, start: todayISO(), quiz: {}, lab: 0 });

  function load() {
    try {
      const raw = JSON.parse(store.getItem(STORE_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return defaults();
      return Object.assign(defaults(), raw, {
        done: raw.done && typeof raw.done === 'object' ? raw.done : {},
        quiz: raw.quiz && typeof raw.quiz === 'object' ? raw.quiz : {}
      });
    } catch (err) {
      return defaults();
    }
  }

  const state = load();
  // Write-through on every change: a 1 KB payload is cheap, and a debounce
  // loses the last click when the tab is closed immediately afterwards.
  function save() {
    try {
      store.setItem(STORE_KEY, JSON.stringify(state));
    } catch (err) { /* private mode / quota: keep running in memory */ }
  }

  /* ---------------------------------------------------------------- units */
  const units = [];
  const chapterByNum = new Map();
  for (const chapter of BOOK.chapters) {
    const list = chapter.units && chapter.units.length ? chapter.units : [{
      num: chapter.num, title: chapter.title, href: chapter.href,
      minutes: chapter.minutes, words: chapter.words
    }];
    chapter.units = list;
    chapter.key = chapter.href;
    chapter.minutes = list.reduce((sum, u) => sum + (u.minutes || 0), 0);
    chapter.words = list.reduce((sum, u) => sum + (u.words || 0), 0);
    chapterByNum.set(chapter.num, chapter);
    for (const unit of list) {
      unit.chapter = chapter;
      unit.id = unit.href;
      units.push(unit);
    }
  }
  const TOTAL_MIN = units.reduce((s, u) => s + (u.minutes || 0), 0);
  const TOTAL_WORDS = units.reduce((s, u) => s + (u.words || 0), 0);

  const isDone = (unit) => !!state.done[unit.id];
  const doneCount = () => units.filter(isDone).length;
  const doneMinutes = () => units.filter(isDone).reduce((s, u) => s + (u.minutes || 0), 0);

  function finishDate(daysAhead) {
    const d = new Date();
    d.setDate(d.getDate() + daysAhead);
    return d.toLocaleDateString(NUM_LOCALE[lang] || 'ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });
  }

  /* -------------------------------------------------------------- helpers */
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
  const fmt = (n) => n.toLocaleString(NUM_LOCALE[lang] || 'ko-KR');
  const hours = (min) => (min / 60).toFixed(1);

  function unitLabel(unit) {
    return unit.num ? `${unit.num} ${unit.title}` : unit.title;
  }

  /* ----------------------------------------------------------- rail build */
  const railChapters = document.getElementById('chapters');
  const chapterNodes = new Map();

  function buildRail() {
    const frag = document.createDocumentFragment();
    for (const chapter of BOOK.chapters) {
      const node = document.createElement('div');
      node.className = 'chapter';
      node.dataset.key = chapter.key;
      const single = chapter.units.length === 1 && chapter.units[0].title === chapter.title;
      const unitsHtml = chapter.units.map((unit) => {
        const label = single ? t('rail.read') : `${unit.num ? `<b>${esc(unit.num)}</b> ` : ''}${esc(unit.title)}`;
        return `
        <li>
          <input type="checkbox" id="u-${esc(unit.id)}" data-unit="${esc(unit.id)}"
                 ${isDone(unit) ? 'checked' : ''}>
          <label for="u-${esc(unit.id)}" class="${isDone(unit) ? 'done' : ''}">${label}</label>
          <a class="link" href="${BOOK_BASE}${esc(unit.href)}" target="_blank"
             rel="noopener" title="${t('rail.openTitle')}">${t('rail.minutes', unit.minutes)}</a>
        </li>`;
      }).join('');
      node.innerHTML = `
        <button class="chapter-head" type="button" aria-expanded="false"
                data-key="${esc(chapter.key)}">
          <span class="ch-num">${esc(chapter.num || '·')}</span>
          <span class="ch-title">${esc(chapter.title)}</span>
          <span class="ch-meta">${chapter.minutes}m</span>
          <span class="ch-bar"><i></i></span>
        </button>
        <ul class="sections">${unitsHtml}</ul>`;
      frag.appendChild(node);
      chapterNodes.set(chapter.key, node);
    }
    railChapters.appendChild(frag);
  }

  function updateChapterNode(chapter) {
    const node = chapterNodes.get(chapter.key);
    if (!node) return;
    const done = chapter.units.filter(isDone).length;
    const pct = chapter.units.length ? (done / chapter.units.length) * 100 : 0;
    node.querySelector('.ch-bar i').style.width = `${pct.toFixed(1)}%`;
    node.dataset.done = done === chapter.units.length ? 'all' : '';
    node.querySelectorAll('input[data-unit]').forEach((box) => {
      const unit = chapter.units.find((u) => u.id === box.dataset.unit);
      if (!unit) return;
      const label = node.querySelector(`label[for="${box.id}"]`);
      box.checked = isDone(unit);
      if (label) label.classList.toggle('done', isDone(unit));
    });
  }

  function updateAll() {
    const done = doneCount();
    const pct = units.length ? (done / units.length) * 100 : 0;
    document.getElementById('g-progress').textContent = `${pct.toFixed(0)}%`;
    document.getElementById('g-progress-sub').textContent = t('gauge.progressSub', done, units.length);
    document.getElementById('g-left').textContent = `${hours(TOTAL_MIN - doneMinutes())}h`;
    document.getElementById('g-left-sub').textContent =
      t('gauge.leftSub', TOTAL_MIN - doneMinutes());
    document.querySelector('.progress-strip i').style.width = `${pct}%`;
    document.getElementById('g-eta').textContent = finishDate(Math.max(1, Math.ceil((TOTAL_MIN - doneMinutes()) / state.pace)));
    document.getElementById('g-eta-sub').textContent = t('gauge.etaSub', state.pace);
    for (const chapter of BOOK.chapters) updateChapterNode(chapter);
    renderToday();
  }

  /* ---------------------------------------------------------------- today */
  function todaysQueue() {
    const remaining = units.filter((u) => !isDone(u));
    if (!remaining.length) return [];
    const queue = [];
    let minutes = 0;
    for (const unit of remaining) {
      if (queue.length && minutes >= state.pace) break;
      queue.push(unit);
      minutes += unit.minutes || 0;
    }
    return queue;
  }

  function renderToday() {
    const list = document.getElementById('today-list');
    const queue = todaysQueue();
    if (!queue.length) {
      list.innerHTML = `<li class="today-empty" style="display:block">${t('today.empty')}</li>`;
      return;
    }
    list.innerHTML = queue.map((unit) => {
      const single = unit.title === unit.chapter.title;
      const title = single ? unit.chapter.title : unitLabel(unit);
      const sub = single ? t('today.whole') : unit.chapter.title;
      return `
      <li>
        <input type="checkbox" id="t-${esc(unit.id)}" data-unit="${esc(unit.id)}" ${isDone(unit) ? 'checked' : ''}>
        <span class="t-title">
          <label for="t-${esc(unit.id)}" class="${isDone(unit) ? 'done' : ''}">${esc(title)}</label>
          <span class="t-sub">${esc(sub)}</span>
        </span>
        <span class="t-min">${unit.minutes}m</span>
      </li>`;
    }).join('');
    list.querySelectorAll('input[data-unit]').forEach((box) => {
      box.addEventListener('change', () => toggle(box.dataset.unit));
    });
  }

  /* --------------------------------------------------------------- toggle */
  function toggle(id) {
    if (state.done[id]) delete state.done[id];
    else state.done[id] = Date.now();
    save();
    updateAll();
  }

  railChapters.addEventListener('change', (ev) => {
    const box = ev.target.closest('input[data-unit]');
    if (box) toggle(box.dataset.unit);
  });

  railChapters.addEventListener('click', (ev) => {
    const head = ev.target.closest('.chapter-head');
    if (!head) return;
    const node = head.closest('.chapter');
    const open = node.classList.toggle('open');
    head.setAttribute('aria-expanded', String(open));
  });

  /* ---------------------------------------------------------------- search */
  const search = document.getElementById('search');
  search.addEventListener('input', () => {
    const q = search.value.trim().toLowerCase();
    for (const chapter of BOOK.chapters) {
      const node = chapterNodes.get(chapter.key);
      let chapterHit = !q || chapter.title.toLowerCase().includes(q)
        || (chapter.num && chapter.num.includes(q));
      let anySection = false;
      node.querySelectorAll('.sections li').forEach((li) => {
        const unit = chapter.units.find((u) => `u-${u.id}` === li.querySelector('input').id);
        const hit = !q || chapterHit || unitLabel(unit).toLowerCase().includes(q);
        li.style.display = hit ? '' : 'none';
        anySection = anySection || hit;
      });
      node.style.display = chapterHit || anySection ? '' : 'none';
      if (q && (chapterHit || anySection)) {
        node.classList.add('open');
        node.querySelector('.chapter-head').setAttribute('aria-expanded', 'true');
      }
    }
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === '/' && document.activeElement !== search) {
      ev.preventDefault();
      search.focus();
    }
  });

  /* ------------------------------------------------------------------ pace */
  const pace = document.getElementById('pace');
  pace.value = state.pace;
  document.getElementById('pace-out').textContent = t('pace.value', state.pace);
  document.getElementById('plan-pace').textContent = t('pace.value', state.pace);
  pace.addEventListener('input', () => {
    state.pace = Number(pace.value);
    document.getElementById('pace-out').textContent = t('pace.value', state.pace);
    document.getElementById('plan-pace').textContent = t('pace.value', state.pace);
    save();
    updateAll();
  });

  document.getElementById('reset').addEventListener('click', () => {
    if (!confirm(t('confirmReset'))) return;
    state.done = {};
    state.quiz = {};
    state.start = todayISO();
    save();
    document.querySelectorAll('#quiz .q').forEach((q) => renderQuestion(q));
    updateAll();
  });

  /* ------------------------------------------------------------------- lab */
  const labCode = document.getElementById('lab-code');
  const labVars = document.getElementById('lab-vars');
  const labNote = document.getElementById('lab-note');
  const labError = document.getElementById('lab-error');
  const labStep = document.getElementById('lab-step');
  const labPrev = document.getElementById('lab-prev');
  const labNext = document.getElementById('lab-next');
  const labTabs = document.getElementById('lab-tabs');
  let labIndex = Math.min(state.lab || 0, LAB.length - 1);
  let stepIndex = 0;

  function buildLabTabs() {
    labTabs.innerHTML = LAB.map((sc, i) => `
      <button type="button" role="tab" data-i="${i}"
              aria-selected="${i === labIndex}">${esc(sc.tab)}</button>`).join('');
  }

  function syncLabTabs() {
    labTabs.querySelectorAll('button[data-i]').forEach((btn) => {
      btn.setAttribute('aria-selected', String(Number(btn.dataset.i) === labIndex));
    });
  }

  function renderLab() {
    const sc = LAB[labIndex];
    const step = sc.steps[Math.min(stepIndex, sc.steps.length - 1)];
    const activeLine = step.line;
    labCode.innerHTML = sc.code.map((line, i) => `
      <div class="row ${i + 1 === activeLine ? 'active' : ''} ${step.error && i + 1 === activeLine ? 'err' : ''}">
        <span class="ln">${i + 1}</span><span>${esc(line) || ' '}</span>
      </div>`).join('');
    const vars = step.vars || [];
    labVars.innerHTML = vars.length
      ? vars.map((v) => `<li><span class="v-name">${esc(v.name)}</span>
          <span class="v-tag tag-${esc(v.cls)}">${esc(v.tag)}</span></li>`).join('')
      : '<li><span class="v-name">—</span></li>';
    labNote.textContent = step.note;
    labError.textContent = step.error || '';
    labError.style.display = step.error ? 'block' : 'none';
    labStep.textContent = `${stepIndex + 1} / ${sc.steps.length}`;
    labPrev.disabled = stepIndex === 0;
    labNext.disabled = stepIndex >= sc.steps.length - 1;
    document.getElementById('lab-title').textContent = sc.title;
    syncLabTabs();
  }

  labTabs.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button[data-i]');
    if (!btn) return;
    labIndex = Number(btn.dataset.i);
    stepIndex = 0;
    state.lab = labIndex;
    save();
    renderLab();
  });
  labPrev.addEventListener('click', () => { if (stepIndex > 0) { stepIndex--; renderLab(); } });
  labNext.addEventListener('click', () => {
    const sc = LAB[labIndex];
    if (stepIndex < sc.steps.length - 1) { stepIndex++; renderLab(); }
  });

  /* ------------------------------------------------------------------ quiz */
  function renderQuestion(node) {
    const i = Number(node.dataset.i);
    const item = QUIZ[i];
    const chosen = state.quiz[i];
    const answered = typeof chosen === 'number';
    node.innerHTML = `
      <div class="q-head"><span class="q-num">Q${String(i + 1).padStart(2, '0')}</span>
        <p class="q-text">${esc(item.q)}</p></div>
      <ul class="opts">${item.opts.map((opt, oi) => {
        let st = '';
        if (answered && oi === item.a) st = 'right';
        if (answered && oi === chosen && chosen !== item.a) st = 'wrong';
        return `<li><button type="button" data-o="${oi}" ${answered ? 'disabled' : ''}
          data-state="${st}">${esc(opt)}</button></li>`;
      }).join('')}</ul>
      ${answered ? `<p class="why ${chosen === item.a ? '' : 'bad'}">
        ${chosen === item.a ? t('quiz.right') : t('quiz.wrong')} ${esc(item.why)}</p>` : ''}`;
  }

  const quizList = document.getElementById('quiz-list');
  function buildQuiz() {
    quizList.innerHTML = QUIZ.map((_, i) => `<div class="q" data-i="${i}"></div>`).join('');
    quizList.querySelectorAll('.q').forEach(renderQuestion);
    updateScore();
  }

  function updateScore() {
    const answered = Object.keys(state.quiz).length;
    const right = Object.entries(state.quiz).filter(([i, v]) => QUIZ[i] && v === QUIZ[i].a).length;
    document.getElementById('quiz-score').textContent = answered
      ? t('quiz.scorePartial', right, QUIZ.length, answered)
      : t('quiz.score', 0, QUIZ.length);
  }

  quizList.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button[data-o]');
    if (!btn) return;
    const node = btn.closest('.q');
    const i = Number(node.dataset.i);
    if (typeof state.quiz[i] === 'number') return;
    state.quiz[i] = Number(btn.dataset.o);
    save();
    renderQuestion(node);
    updateScore();
  });

  /* --------------------------------------------------------------- language */
  const langBtns = [...document.querySelectorAll('.lang-btn')];

  function applyStatic() {
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const value = t(el.getAttribute('data-i18n'));
      if (value) el.textContent = value;
    });
    document.querySelectorAll('[data-i18n-html]').forEach((el) => {
      const value = t(el.getAttribute('data-i18n-html'));
      if (value) el.innerHTML = value;
    });
    document.querySelectorAll('[data-i18n-aria]').forEach((el) => {
      const value = t(el.getAttribute('data-i18n-aria'));
      if (value) el.setAttribute('aria-label', value);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const value = t(el.getAttribute('data-i18n-placeholder'));
      if (value) el.setAttribute('placeholder', value);
    });
    const meta = pack(lang).meta || {};
    if (meta.title) document.title = meta.title;
    const desc = document.querySelector('meta[name="description"]');
    if (desc && meta.description) desc.content = meta.description;
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle && meta.ogTitle) ogTitle.content = meta.ogTitle;
    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc && meta.ogDescription) ogDesc.content = meta.ogDescription;
    const paceOut = document.getElementById('pace-out');
    if (paceOut) paceOut.textContent = t('pace.value', state.pace);
    const planPace = document.getElementById('plan-pace');
    if (planPace) planPace.textContent = t('pace.value', state.pace);
    const foot = document.querySelector('[data-i18n="ui.foot.left"]');
    if (foot) foot.textContent = t('ui.foot.left', new Date().getFullYear());
    langBtns.forEach((btn) => btn.setAttribute('aria-pressed', String(btn.getAttribute('data-lang') === lang)));
  }

  function applyLang(code, persist) {
    lang = LANGS.includes(code) ? code : 'ko';
    root.lang = HTML_LANG[lang];
    LAB = pack(lang).lab || pack('ko').lab || [];
    QUIZ = pack(lang).quiz || pack('ko').quiz || [];
    applyStatic();
    paintTheme(root.dataset.theme === 'dark' ? 'dark' : 'light');
    railChapters.innerHTML = '';
    chapterNodes.clear();
    buildRail();
    buildQuiz();
    buildLabTabs();
    renderLab();
    updateAll();
    const stamp = document.getElementById('stamp');
    if (stamp && BOOK.source) stamp.textContent = BOOK.source.fetched;
    if (persist) { try { store.setItem(LANG_KEY, lang); } catch (e) {} }
  }

  langBtns.forEach((btn) => btn.addEventListener('click', () => {
    labIndex = 0;
    stepIndex = 0;
    applyLang(btn.getAttribute('data-lang'), true);
  }));

  /* ------------------------------------------------------------------ boot */
  try {
  const savedLang = (() => { try { return store.getItem(LANG_KEY); } catch (e) { return null; } })();
  const navLang = (navigator.language || 'ko').toLowerCase();
  const initialLang = LANGS.includes(savedLang) ? savedLang
    : navLang.startsWith('zh') ? 'zh'
    : navLang.startsWith('ja') ? 'ja'
    : navLang.startsWith('en') ? 'en'
    : 'ko';
  applyLang(initialLang, false);

  // Open the chapter that holds the next unread unit.
  const next = units.find((u) => !isDone(u));
  if (next) {
    const node = chapterNodes.get(next.chapter.key);
    if (node) {
      node.classList.add('open');
      node.querySelector('.chapter-head').setAttribute('aria-expanded', 'true');
    }
  }

  document.getElementById('stamp').textContent = BOOK.source.fetched;
  } catch (e) {
    window.__err = String(e) + '\n' + (e && e.stack);
    if (window.console) console.error(e);
  }
})();
