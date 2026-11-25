/* Rust Field Guide - study companion for the Rust Book.
   No dependencies, no network calls at runtime. Progress lives in localStorage. */
(() => {
  'use strict';

  const BOOK = window.__BOOK__;
  const BOOK_BASE = 'https://doc.rust-lang.org/book/';
  const STORE_KEY = 'rfg.v1';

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
    themeBtn.textContent = dark ? '라이트' : '다크';
    themeBtn.setAttribute('aria-label', dark ? '라이트 모드로 전환' : '다크 모드로 전환');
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
    return d.toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });
  }

  /* -------------------------------------------------------------- helpers */
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
  const fmt = (n) => n.toLocaleString('ko-KR');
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
        const label = single ? '본문 읽기' : `${unit.num ? `<b>${esc(unit.num)}</b> ` : ''}${esc(unit.title)}`;
        return `
        <li>
          <input type="checkbox" id="u-${esc(unit.id)}" data-unit="${esc(unit.id)}"
                 ${isDone(unit) ? 'checked' : ''}>
          <label for="u-${esc(unit.id)}" class="${isDone(unit) ? 'done' : ''}">${label}</label>
          <a class="link" href="${BOOK_BASE}${esc(unit.href)}" target="_blank"
             rel="noopener" title="책에서 열기">${unit.minutes}m ↗</a>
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
    document.getElementById('g-progress-sub').textContent = `${done} / ${units.length} 단위`;
    document.getElementById('g-left').textContent = `${hours(TOTAL_MIN - doneMinutes())}h`;
    document.getElementById('g-left-sub').textContent =
      `${TOTAL_MIN - doneMinutes()}분 남음`;
    document.querySelector('.progress-strip i').style.width = `${pct}%`;
    document.getElementById('g-eta').textContent = finishDate(Math.max(1, Math.ceil((TOTAL_MIN - doneMinutes()) / state.pace)));
    document.getElementById('g-eta-sub').textContent = `하루 ${state.pace}분 기준`;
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
      list.innerHTML = `<li class="today-empty" style="display:block">
        <b>모든 단위를 읽었습니다.</b> 복습은 각 장의 링크로 돌아가세요.</li>`;
      return;
    }
    list.innerHTML = queue.map((unit) => {
      const single = unit.title === unit.chapter.title;
      const title = single ? unit.chapter.title : unitLabel(unit);
      const sub = single ? '본문 전체' : unit.chapter.title;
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
  document.getElementById('pace-out').textContent = `${state.pace}분`;
  document.getElementById('plan-pace').textContent = `${state.pace}분`;
  pace.addEventListener('input', () => {
    state.pace = Number(pace.value);
    document.getElementById('pace-out').textContent = `${state.pace}분`;
    document.getElementById('plan-pace').textContent = `${state.pace}분`;
    save();
    updateAll();
  });

  document.getElementById('reset').addEventListener('click', () => {
    if (!confirm('진행률과 퀴즈 기록을 모두 지웁니다. 계속할까요?')) return;
    state.done = {};
    state.quiz = {};
    state.start = todayISO();
    save();
    document.querySelectorAll('#quiz .q').forEach((q) => renderQuestion(q));
    updateAll();
  });

  /* ------------------------------------------------------------------- lab */
  const LAB = [
    {
      id: 'move',
      tab: '이동',
      title: '대입은 복사가 아니라 이동',
      code: [
        'fn main() {',
        '    let s1 = String::from("ferris");',
        '    let s2 = s1;',
        '    println!("{}", s1);',
        '}'
      ],
      steps: [
        { line: 2, note: 's1이 힙의 "ferris"를 소유합니다. 스택에는 포인터·길이·용량만 있고, 실제 바이트는 힙에 있습니다.',
          vars: [{ name: 's1', tag: '소유', cls: 'own' }] },
        { line: 3, note: 'let s2 = s1; 은 이동입니다. 소유권이 s2로 넘어가고 s1은 무효가 됩니다. 힙 데이터는 복사되지 않습니다.',
          vars: [{ name: 's1', tag: '이동됨', cls: 'dead' }, { name: 's2', tag: '소유', cls: 'own' }] },
        { line: 4, note: '무효가 된 s1을 읽으려 했습니다. 컴파일러가 이 시점에 막습니다.',
          vars: [{ name: 's1', tag: '이동됨', cls: 'dead' }, { name: 's2', tag: '소유', cls: 'own' }],
          error: 'error[E0382]: borrow of moved value: `s1`\n  --> src/main.rs:4:20\n   |\n2  |     let s1 = String::from("ferris");\n   |         -- move occurs because `s1` has type `String`\n3  |     let s2 = s1;\n   |              -- value moved here\n4  |     println!("{}", s1);\n   |                    ^^ value borrowed here after move' },
        { line: 5, note: '해결책 두 가지: s1.clone()으로 힙까지 복사하거나, s2에 &s1을 넘겨 빌리게 합니다.',
          vars: [{ name: 's1', tag: '이동됨', cls: 'dead' }, { name: 's2', tag: '소유', cls: 'own' }] }
      ]
    },
    {
      id: 'clone',
      tab: 'clone',
      title: '명시적 깊은 복사',
      code: [
        'fn main() {',
        '    let s1 = String::from("ferris");',
        '    let s2 = s1.clone();',
        '    println!("{} {}", s1, s2);',
        '}'
      ],
      steps: [
        { line: 2, note: 's1이 힙 버퍼를 소유합니다.',
          vars: [{ name: 's1', tag: '소유', cls: 'own' }] },
        { line: 3, note: 'clone()은 힙 데이터를 새로 할당해 복사합니다. 이제 소유자가 둘이고, 비용도 둘입니다.',
          vars: [{ name: 's1', tag: '소유', cls: 'own' }, { name: 's2', tag: '소유', cls: 'own' }] },
        { line: 4, note: '둘 다 유효하므로 둘 다 읽을 수 있습니다. 복사 비용을 지불했기 때문에 가능한 일입니다.' }
      ]
    },
    {
      id: 'copy',
      tab: 'Copy',
      title: '스택 값은 복사된다',
      code: [
        'fn main() {',
        '    let x = 5;',
        '    let y = x;',
        '    println!("{} {}", x, y);',
        '}'
      ],
      steps: [
        { line: 2, note: 'i32는 Copy 트레이트를 구현합니다. 힙 자원이 없으므로 비트 단위 복사로 충분합니다.',
          vars: [{ name: 'x', tag: '복사 가능', cls: 'own' }] },
        { line: 3, note: '대입 후에도 x는 유효합니다. 이동이 아니라 복사이기 때문입니다.',
          vars: [{ name: 'x', tag: '복사 가능', cls: 'own' }, { name: 'y', tag: '복사 가능', cls: 'own' }] },
        { line: 4, note: 'String에 같은 코드를 쓰면 이동이 되어 x를 못 씁니다. 차이는 힙 소유 여부입니다.' }
      ]
    },
    {
      id: 'shared',
      tab: '공유 대여',
      title: '읽기 참조는 여러 개',
      code: [
        'fn main() {',
        '    let s = String::from("ferris");',
        '    let a = &s;',
        '    let b = &s;',
        '    println!("{} {}", a, b);',
        '}'
      ],
      steps: [
        { line: 2, note: 's가 소유합니다.',
          vars: [{ name: 's', tag: '소유', cls: 'own' }] },
        { line: 3, note: '&s는 소유권을 넘기지 않고 빌립니다. 읽기 전용 참조입니다.',
          vars: [{ name: 's', tag: '소유', cls: 'own' }, { name: 'a', tag: '공유 &', cls: 'shared' }] },
        { line: 4, note: '공유 참조는 동시에 여러 개 있어도 안전합니다. 아무도 값을 바꾸지 않기 때문입니다.',
          vars: [{ name: 's', tag: '소유', cls: 'own' }, { name: 'a', tag: '공유 &', cls: 'shared' }, { name: 'b', tag: '공유 &', cls: 'shared' }] }
      ]
    },
    {
      id: 'conflict',
      tab: '충돌',
      title: '가변 참조와 공유 참조의 공존 금지',
      code: [
        'fn main() {',
        '    let mut s = String::from("ferris");',
        '    let r1 = &mut s;',
        '    let r2 = &s;',
        '    println!("{} {}", r1, r2);',
        '}'
      ],
      steps: [
        { line: 2, note: '가변으로 선언했으므로 &mut s가 가능합니다.',
          vars: [{ name: 's', tag: '소유 (mut)', cls: 'own' }] },
        { line: 3, note: 'r1이 s를 가변으로 빌립니다. 이 동안 s는 아무도 읽을 수 없습니다.',
          vars: [{ name: 's', tag: '대여 중', cls: 'shared' }, { name: 'r1', tag: '가변 &mut', cls: 'mut' }] },
        { line: 4, note: '가변 대여가 살아 있는데 공유 대여를 시도했습니다.',
          vars: [{ name: 's', tag: '대여 중', cls: 'shared' }, { name: 'r1', tag: '가변 &mut', cls: 'mut' }, { name: 'r2', tag: '공유 &', cls: 'shared' }],
          error: 'error[E0502]: cannot borrow `s` as immutable because it is also borrowed as mutable\n  --> src/main.rs:4:14\n   |\n3  |     let r1 = &mut s;\n   |              ------ mutable borrow occurs here\n4  |     let r2 = &s;\n   |              ^^ immutable borrow occurs here\n5  |     println!("{} {}", r1, r2);\n   |                       -- mutable borrow later used here' },
        { line: 5, note: '해결: r1을 마지막으로 쓴 뒤에 r2를 만들거나, 두 참조를 동시에 살리지 않게 순서를 바꿉니다.' }
      ]
    },
    {
      id: 'nll',
      tab: 'NLL',
      title: '대여는 마지막 사용에서 끝난다',
      code: [
        'fn main() {',
        '    let mut s = String::from("ferris");',
        '    let r = &s;',
        '    println!("{}", r);',
        '    s.push_str("!");',
        '}'
      ],
      steps: [
        { line: 3, note: 'r이 s를 공유 대여합니다.',
          vars: [{ name: 's', tag: '소유 (mut)', cls: 'own' }, { name: 'r', tag: '공유 &', cls: 'shared' }] },
        { line: 4, note: 'r의 마지막 사용입니다. 이 줄 뒤로 대여는 끝난 것으로 컴파일러가 봅니다(non-lexical lifetimes).',
          vars: [{ name: 's', tag: '소유 (mut)', cls: 'own' }, { name: 'r', tag: '공유 &', cls: 'shared' }] },
        { line: 5, note: '대여가 끝났으므로 가변 변경이 허용됩니다. 예전 렉시컬 수명 규칙에서는 이 코드가 거부됐습니다.',
          vars: [{ name: 's', tag: '소유 (mut)', cls: 'own' }] }
      ]
    },
    {
      id: 'slice',
      tab: '슬라이스',
      title: '슬라이스는 원본을 빌린다',
      code: [
        'fn main() {',
        '    let mut s = String::from("hello world");',
        '    let w = &s[0..5];',
        '    s.clear();',
        '    println!("{}", w);',
        '}'
      ],
      steps: [
        { line: 3, note: 'w는 &str 슬라이스로, s의 바이트를 빌립니다.',
          vars: [{ name: 's', tag: '소유 (mut)', cls: 'own' }, { name: 'w', tag: '공유 &str', cls: 'shared' }] },
        { line: 4, note: 'clear()는 s를 가변으로 빌려야 합니다. w가 아직 살아 있으므로 충돌합니다.',
          vars: [{ name: 's', tag: '대여 중', cls: 'shared' }, { name: 'w', tag: '공유 &str', cls: 'shared' }],
          error: 'error[E0502]: cannot borrow `s` as mutable because it is also borrowed as immutable\n  --> src/main.rs:4:5\n   |\n3  |     let w = &s[0..5];\n   |              - immutable borrow occurs here\n4  |     s.clear();\n   |     ^^^^^^^ mutable borrow occurs here\n5  |     println!("{}", w);\n   |                    - immutable borrow later used here' },
        { line: 5, note: '해결: w를 먼저 사용해 출력한 뒤 clear()를 호출하거나, w를 String으로 복사합니다(w.to_string()).' }
      ]
    },
    {
      id: 'fnmove',
      tab: '함수 인자',
      title: '함수에 넘기면 소유권이 이동한다',
      code: [
        'fn takes(s: String) {',
        '    println!("{}", s);',
        '}',
        '',
        'fn main() {',
        '    let s = String::from("ferris");',
        '    takes(s);',
        '    println!("{}", s);',
        '}'
      ],
      steps: [
        { line: 7, note: 'takes(s)에 값을 넘기면 소유권이 함수로 이동합니다.',
          vars: [{ name: 's', tag: '소유', cls: 'own' }] },
        { line: 8, note: '함수가 끝나며 s를 drop했으므로 원래 변수는 무효입니다.',
          vars: [{ name: 's', tag: '이동됨', cls: 'dead' }],
          error: 'error[E0382]: borrow of moved value: `s`\n  --> src/main.rs:8:20' },
        { line: 8, note: '해결: fn takes(s: &str)로 받고 takes(&s)로 호출하면 빌리기만 합니다.' }
      ]
    }
  ];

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
  const QUIZ = [
    {
      q: 'String 값을 다른 변수에 그냥 대입하면 무슨 일이 일어나나요?',
      opts: ['힙 데이터가 깊은 복사된다', '소유권이 이동하고 원래 변수는 무효가 된다', '두 변수가 같은 힙을 공유한다', '컴파일 오류가 나서 대입 자체가 불가능하다'],
      a: 1,
      why: 'String은 힙을 소유하므로 이동(move)입니다. 이동 후 원래 변수를 쓰면 E0382가 납니다.'
    },
    {
      q: '공유 참조(&T)와 가변 참조(&mut T)에 대한 규칙으로 맞는 것은?',
      opts: ['공유 참조는 하나만, 가변 참조는 여러 개 가능', '공유 참조는 여러 개, 가변 참조는 동시에 하나만', '둘 다 여러 개 가능하다', '둘 다 동시에 하나만 가능하다'],
      a: 1,
      why: '여러 읽기 또는 단 하나의 쓰기. 이 규칙이 데이터 경쟁을 컴파일 시점에 제거합니다.'
    },
    {
      q: 'borrow checker가 런타임 비용 없이 동작할 수 있는 이유는?',
      opts: ['가비지 컬렉터가 백그라운드에서 돌기 때문', '참조 규칙을 컴파일 시점에 검사하기 때문', '힙 대신 스택만 쓰기 때문', 'unsafe 블록이 자동 삽입되기 때문'],
      a: 1,
      why: '수명과 대여 규칙은 정적으로 검사됩니다. 런타임에는 아무 검사도 남지 않습니다.'
    },
    {
      q: 'let w = &s[0..5]; 에서 w의 타입은?',
      opts: ['String', '&String', '&str', '[u8; 5]'],
      a: 2,
      why: '문자열 슬라이스는 &str입니다. 원본 String의 바이트를 빌립니다.'
    },
    {
      q: 'Copy와 Clone의 차이로 가장 정확한 것은?',
      opts: ['둘 다 같은 동작이다', 'Copy는 암묵적 비트 복사, Clone은 명시적 호출이며 힙 복사가 가능하다', 'Copy는 힙을 복사하고 Clone은 스택만 복사한다', 'Clone은 unsafe에서만 쓸 수 있다'],
      a: 1,
      why: 'i32 같은 타입은 Copy라 대입만으로 복사됩니다. String은 Clone을 명시적으로 호출해야 합니다.'
    },
    {
      q: 'Option<T>가 null보다 나은 이유는?',
      opts: ['메모리를 덜 쓴다', '없을 수 있음을 타입으로 표현해 처리를 강제한다', '자동으로 0이 된다', 'panic을 막아준다'],
      a: 1,
      why: 'Option은 Some/None을 타입에 담습니다. match나 ?로 처리하지 않으면 컴파일이 막습니다.'
    },
    {
      q: '? 연산자는 무엇을 하나요?',
      opts: ['에러를 무시하고 계속 진행', 'Ok면 값을 꺼내고 Err면 호출자에게 조기 반환', 'panic!을 발생시킨다', 'Result를 Option으로 바꾼다'],
      a: 1,
      why: '?는 From을 이용해 에러 타입을 변환하면서 조기 반환합니다.'
    },
    {
      q: 'iter()와 into_iter()의 차이는?',
      opts: ['iter()는 소유권을 가져가고 into_iter()는 빌린다', 'iter()는 &T를, into_iter()는 T를 순회한다', '둘은 완전히 같다', 'into_iter()는 배열에서만 동작한다'],
      a: 1,
      why: 'iter()는 참조를 순회하고, into_iter()는 컬렉션을 소비해 원소를 이동합니다.'
    },
    {
      q: 'Rc<T>를 쓰는 상황은?',
      opts: ['여러 스레드가 동시에 소유할 때', '한 스레드 안에서 여러 소유자가 필요할 때', '힙 할당을 피하고 싶을 때', '컴파일 타임에 크기를 정할 때'],
      a: 1,
      why: 'Rc는 참조 카운팅이 스레드 안전하지 않습니다. 스레드 간에는 Arc를 씁니다.'
    },
    {
      q: 'Arc<Mutex<T>> 조합의 목적은?',
      opts: ['읽기 전용 공유', '스레드 간 공유 소유와 상호 배제', '컴파일 속도 향상', '메모리 누수 방지'],
      a: 1,
      why: 'Arc가 소유권을 공유하고 Mutex가 한 번에 하나만 접근하게 합니다.'
    },
    {
      q: "fn f<'a>(x: &'a str) -> &'a str 에서 'a의 역할은?",
      opts: ['문자열을 복사한다', '반환 참조가 입력만큼 유효함을 컴파일러에 알린다', '런타임에 수명을 검사한다', '힙에 할당한다'],
      a: 1,
      why: '라이프타임은 런타임 값이 아니라 컴파일러가 참조 관계를 검증하는 표식입니다.'
    },
    {
      q: 'async fn이 호출되면 즉시 하는 일은?',
      opts: ['끝까지 실행한다', 'Future를 반환하고, 폴링되어야 진행한다', '스레드를 새로 만든다', '에러를 반환한다'],
      a: 1,
      why: 'async fn은 상태 기계를 감싼 Future를 만듭니다. .await나 실행기가 폴링해야 진행됩니다.'
    }
  ];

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
        ${chosen === item.a ? '정답.' : '오답.'} ${esc(item.why)}</p>` : ''}`;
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
      ? `${right} / ${QUIZ.length} 정답 · ${answered}문항 응답`
      : `0 / ${QUIZ.length} 정답`;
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

  /* ------------------------------------------------------------------ boot */
  try {
  buildRail();
  buildQuiz();
  buildLabTabs();
  renderLab();
  updateAll();

  // Open the chapter that holds the next unread unit.
  const next = units.find((u) => !isDone(u));
  if (next) {
    const node = chapterNodes.get(next.chapter.key);
    if (node) {
      node.classList.add('open');
      node.querySelector('.chapter-head').setAttribute('aria-expanded', 'true');
    }
  }

  document.getElementById('year').textContent = new Date().getFullYear();
  document.getElementById('stamp').textContent = BOOK.source.fetched;
  } catch (e) {
    window.__err = String(e) + '\n' + (e && e.stack);
    if (window.console) console.error(e);
  }
})();
