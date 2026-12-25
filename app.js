/* 毛概选择题刷题应用 —— 纯前端 + localStorage */
(function () {
  'use strict';
  const BANK = window.QUESTION_BANK || [];
  const BY_ID = Object.fromEntries(BANK.map(q => [q.id, q]));
  const PAGE_SIZE = 20;
  const EXAM_SINGLE = 30, EXAM_MULTI = 20, EXAM_MINUTES = 60;
  const STORE_KEY = 'maogai_quiz_state_v1';

  const CHAPTERS = [...new Set(BANK.map(q => q.chapter))];
  const CHAPTER_FIRST = Object.fromEntries(CHAPTERS.map(c => [c, BANK.find(q => q.chapter === c).id]));

  function defaultState() {
    return {
      answers: {},          // qid -> {sel, correct}
      wrong: [],            // qid[]
      favorites: [],        // qid[]
      jumpMode: false,
      favOnly: false,
      mode: 'sequence',
      pages: { sequence: 1, single: 1, multi: 1, wrong: 1, exam: 1 },
      exam: null
    };
  }
  let state = load();
  let printMode = null;

  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return defaultState();
      const s = Object.assign(defaultState(), JSON.parse(raw));
      s.pages = Object.assign(defaultState().pages, s.pages || {});
      return s;
    } catch (e) { return defaultState(); }
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {}
  }
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function sortedIds(ids) { return [...ids].sort((a, b) => a - b); }
  function shuffleIds(ids) {
    const a = [...ids];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function isAnswered(qid) {
    return state.mode === 'exam' ? !!state.exam.answers[qid] : !!state.answers[qid];
  }
  function getSel(qid) {
    return state.mode === 'exam' ? state.exam.answers[qid] : (state.answers[qid] && state.answers[qid].sel);
  }
  function isCorrect(qid) {
    return state.mode === 'exam' ? (state.exam.answers[qid] === BY_ID[qid].answer)
      : !!(state.answers[qid] && state.answers[qid].correct);
  }

  function modeList(mode) {
    if (mode === 'single') return BANK.filter(q => q.type === 'single').map(q => q.id);
    if (mode === 'multi') return BANK.filter(q => q.type === 'multi').map(q => q.id);
    if (mode === 'wrong') return state.wrong.slice();
    if (mode === 'exam') return state.exam ? state.exam.questions : [];
    return BANK.map(q => q.id);
  }
  function visibleList() {
    let ids = modeList(state.mode);
    if (state.favOnly) ids = ids.filter(id => state.favorites.includes(id));
    return ids;
  }
  function totalPages() {
    const n = visibleList().length;
    return Math.max(1, Math.ceil(n / PAGE_SIZE));
  }
  function clampPage() {
    const t = totalPages();
    state.pages[state.mode] = Math.max(1, Math.min(t, state.pages[state.mode] || 1));
  }

  /* ---------- 答题核心 ---------- */
  function selectOption(qid, key) {
    const q = BY_ID[qid];
    if (state.mode === 'exam') {
      if (state.exam.submitted) return;
      if (q.type === 'single') {
        state.exam.answers[qid] = key;
      } else {
        const cur = new Set((state.exam.answers[qid] || '').split(''));
        if (cur.has(key)) cur.delete(key); else cur.add(key);
        state.exam.answers[qid] = [...cur].sort().join('');
      }
      save(); render(); return;
    }
    const existing = state.answers[qid];
    if (existing && !existing.pending) return; // 已判分锁定，可点“重做本题”解锁
    if (q.type === 'single') {
      recordAnswer(qid, key);
    } else {
      const cur = new Set(((existing && existing.sel) || '').split('').filter(Boolean));
      if (cur.has(key)) cur.delete(key); else cur.add(key);
      state.answers[qid] = { sel: [...cur].sort().join(''), correct: false, pending: true };
      save(); render();
    }
  }
  function recordAnswer(qid, sel) {
    const q = BY_ID[qid];
    const correct = sel === q.answer; // 多选少选/多选/错选均算错
    state.answers[qid] = { sel, correct };
    if (correct) {
      state.wrong = state.wrong.filter(x => x !== qid);
    } else if (!state.wrong.includes(qid)) {
      state.wrong.push(qid);
    }
    save(); render();
  }
  function submitMulti(qid) {
    const ans = state.answers[qid];
    if (!ans || !ans.sel || !ans.pending) return;
    recordAnswer(qid, ans.sel);
  }
  function resetQuestion(qid) {
    if (state.mode === 'exam' || state.mode === 'wrong') return;
    delete state.answers[qid]; // 仅清除本题作答，不改动错题本；错题由重刷结果决定去留
    save(); render();
  }
  function toggleFav(qid) {
    const i = state.favorites.indexOf(qid);
    if (i >= 0) state.favorites.splice(i, 1); else state.favorites.push(qid);
    save(); render();
  }

  /* ---------- 渲染 ---------- */
  function render() {
    clampPage();
    $('wrongBadge').textContent = state.wrong.length;
    $('jumpMode').checked = state.jumpMode;
    $('favOnly').checked = state.favOnly;
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.mode === state.mode));
    const isAnalysis = state.mode === 'analysis';
    $('toolbar').classList.toggle('hidden', isAnalysis || state.mode === 'exam');
    $('questionList').classList.toggle('hidden', isAnalysis);
    $('examBar').classList.toggle('hidden', state.mode !== 'exam');
    $('examResult').classList.toggle('hidden', !(state.mode === 'exam' && state.exam && state.exam.submitted));
    $('analysisView').classList.toggle('hidden', !isAnalysis);
    $('btnReviewWrong').classList.toggle('hidden', state.mode !== 'wrong' || state.wrong.length === 0);
    $('pager').classList.toggle('hidden', false);

    if (isAnalysis) {
      renderAnalysis();
      $('pageInfo').textContent = '分析视图';
      $('btnPrev').disabled = true; $('btnNext').disabled = true;
      $('btnJump').disabled = false; $('pageInput').max = 1;
      return;
    }

    const ids = visibleList();
    const curPage = state.pages[state.mode];
    const slice = ids.slice((curPage - 1) * PAGE_SIZE, curPage * PAGE_SIZE);
    $('pageInfo').textContent = `第 ${curPage} / ${totalPages()} 页 · ${ids.length} 题`;
    $('pageInput').max = totalPages();
    $('pageInput').value = curPage;
    $('btnPrev').disabled = curPage <= 1;
    $('btnNext').disabled = curPage >= totalPages();

    const infoMap = {
      sequence: `顺序刷题 · 共 ${BANK.length} 题`,
      single: `只练单选 · 共 ${BANK.filter(q => q.type === 'single').length} 题`,
      multi: `只练多选 · 共 ${BANK.filter(q => q.type === 'multi').length} 题`,
      wrong: `错题本 · 共 ${state.wrong.length} 题`,
      exam: state.exam ? `模拟考试 · ${state.exam.questions.length} 题` : ''
    };
    $('modeInfo').textContent = infoMap[state.mode] + (state.favOnly ? '（已筛选收藏）' : '');

    if (state.mode === 'exam' && state.exam) renderExamBar();

    $('questionList').innerHTML = slice.length
      ? slice.map((id, i) => renderQuestion(id, (curPage - 1) * PAGE_SIZE + i + 1)).join('')
      : `<div class="empty">${state.favOnly ? '当前范围暂无收藏题目，取消「只看收藏」即可继续。' : '这里还没有题目，去刷题或看看分析吧。'}</div>`;
    if (state.mode === 'exam' && state.exam && state.exam.submitted) renderExamResult();
  }

  function renderQuestion(qid, idx) {
    const q = BY_ID[qid];
    const answered = isAnswered(qid);
    const sel = getSel(qid) || '';
    const correct = answered && isCorrect(qid);
    const pending = state.mode !== 'exam' && state.answers[qid] && state.answers[qid].pending;
    const fav = state.favorites.includes(qid);
    const opts = Object.keys(q.options).sort();
    let cls = 'q-card';
    if (answered && !pending) cls += correct ? ' ok' : ' err';

    const tagHtml = answered
      ? `<span class="knowledge-tag${state.jumpMode ? ' clickable' : ''}" data-jump-chapter="${esc(q.chapter)}">${esc(q.chapter)}</span>`
      : '';

    const optHtml = opts.map(k => {
      let oc = 'opt';
      if (sel.includes(k)) oc += ' selected';
      if (answered && !pending && q.answer.includes(k)) oc += ' correct';
      if (answered && !pending && sel.includes(k) && !q.answer.includes(k)) oc += ' wrong';
      return `<div class="${oc}" role="button" tabindex="0" data-opt="${k}" data-qid="${qid}"><span class="opt-key">${k}</span><span class="opt-text">${esc(q.options[k])}</span></div>`;
    }).join('');

    let actionHtml = '';
    if (state.mode === 'exam') {
      actionHtml = '';
    } else if (pending) {
      actionHtml = `<div class="q-actions"><button class="btn btn-primary btn-small" data-submit-multi="${qid}">提交</button></div>`;
    } else if (answered && state.mode !== 'wrong') {
      actionHtml = `<div class="q-actions"><button class="btn btn-small" data-reset="${qid}">重做本题</button></div>`;
    }

    let fbHtml = '';
    if (answered && !pending) {
      fbHtml = `<div class="feedback ${correct ? 'ok' : 'err'}">
        <strong>${correct ? '✓ 回答正确' : '✗ 回答错误'}</strong>
        <span>正确答案：<b>${q.answer}</b>${sel ? ` · 你的选择：${sel}` : ' · 未作答'}</span>
        ${tagHtml}
      </div>`;
    }

    return `<article class="${cls}" data-card="${qid}">
      <div class="q-head">
        <span class="q-index">第 ${idx} 题</span>
        <span class="type-tag ${q.type === 'multi' ? 'multi' : ''}">${q.type === 'single' ? '单选题' : '多选题'}</span>
        <button class="star-btn ${fav ? 'on' : ''}" data-fav="${qid}" title="${fav ? '取消收藏' : '收藏'}">${fav ? '★' : '☆'}</button>
      </div>
      <p class="stem">${esc(q.stem)}</p>
      <div class="opts">${optHtml}</div>
      ${actionHtml}
      ${fbHtml}
    </article>`;
  }

  function renderExamBar() {
    const ex = state.exam;
    const remain = ex.submitted ? 0 : Math.max(0, ex.endAt - Date.now());
    const mm = String(Math.floor(remain / 60000)).padStart(2, '0');
    const ss = String(Math.floor((remain % 60000) / 1000)).padStart(2, '0');
    $('examTimer').textContent = `${mm}:${ss}`;
    const done = ex.questions.filter(id => ex.answers[id]).length;
    $('examMeta').textContent = `已答 ${done} / ${ex.questions.length} 题 · 30 单选 + 20 多选`;
    $('btnSubmitExam').disabled = ex.submitted;
  }

  function startExam() {
    const shuffle = arr => [...arr].sort(() => Math.random() - 0.5);
    const s = shuffle(BANK.filter(q => q.type === 'single').map(q => q.id)).slice(0, EXAM_SINGLE);
    const m = shuffle(BANK.filter(q => q.type === 'multi').map(q => q.id)).slice(0, EXAM_MULTI);
    // 顺序按单选在前、多选在后，便于作答
    state.exam = {
      questions: [...s, ...m], answers: {},
      startAt: Date.now(), endAt: Date.now() + EXAM_MINUTES * 60000, submitted: false
    };
    state.mode = 'exam';
    state.pages.exam = 1;
    save(); render();
  }

  function submitExam(auto) {
    const ex = state.exam;
    if (!ex || ex.submitted) return;
    ex.submitted = true;
    let score = 0;
    const wrongIds = [];
    ex.questions.forEach(qid => {
      const sel = ex.answers[qid] || '';
      const ok = sel === BY_ID[qid].answer;
      if (ok) score++; else wrongIds.push(qid);
      // 同步到总记录与错题本
      state.answers[qid] = { sel, correct: ok };
      if (ok) state.wrong = state.wrong.filter(x => x !== qid);
      else if (!state.wrong.includes(qid)) state.wrong.push(qid);
    });
    ex.score = score;
    ex.wrongIds = wrongIds;
    save(); render();
    alert(`交卷完成！${auto ? '（时间到自动交卷）' : ''}\n得分：${score} / ${ex.questions.length}\n答错：${wrongIds.length} 题（已自动加入错题本）`);
  }

  function renderExamResult() {
    const ex = state.exam;
    const pct = Math.round(ex.score / ex.questions.length * 100);
    $('examResult').innerHTML = `<h2>模拟考试成绩</h2>
      <div class="score-line">${ex.score} / ${ex.questions.length} 分（正确率 ${pct}%）</div>
      <p style="color:var(--muted);margin:6px 0 0">错题共 ${ex.wrongIds.length} 道，已自动加入错题本；下方为本次试卷错题回顾。</p>
      <div style="margin-top:12px">${ex.wrongIds.length
        ? ex.wrongIds.map(id => `<div style="padding:8px 0;border-top:1px solid var(--line);font-size:14px">
            <b>${esc(BY_ID[id].stem.slice(0, 90))}${BY_ID[id].stem.length > 90 ? '…' : ''}</b>
            <div style="color:var(--muted);font-size:13px">正确答案 ${BY_ID[id].answer} · 你的选择 ${ex.answers[id] || '未作答'} · ${esc(BY_ID[id].chapter)}</div>
          </div>`).join('')
        : '<div style="color:var(--ok)">🎉 全部答对，太棒了！</div>'}</div>`;
  }

  function renderAnalysis() {
    const answered = BANK.filter(q => state.answers[q.id] && !state.answers[q.id].pending);
    const correct = answered.filter(q => state.answers[q.id].correct);
    const rows = CHAPTERS.map(ch => {
      const all = BANK.filter(q => q.chapter === ch);
      const ans = all.filter(q => state.answers[q.id] && !state.answers[q.id].pending);
      const ok = ans.filter(q => state.answers[q.id].correct);
      const rate = ans.length ? Math.round(ok.length / ans.length * 100) : 0;
      const clickable = state.jumpMode;
      return `<div class="bar-row">
        <div class="bar-label"><span class="knowledge-tag${clickable ? ' clickable' : ''}"${clickable ? ' role="button" tabindex="0"' : ''} data-jump-chapter="${esc(ch)}">${esc(ch)}</span>
          <div class="tag-hint">${clickable ? '点击跳转该章节第一题' : '开启「跳转模式」后可点击'}</div></div>
        <div class="bar-track"><div class="bar-fill" style="width:${rate}%"></div></div>
        <div class="bar-val">${ok.length}/${ans.length} · ${ans.length ? rate + '%' : '—'}<br><small>共 ${all.length} 题</small></div>
      </div>`;
    }).join('');
    $('analysisView').innerHTML = `<h2>知识点（章节）弱项分析</h2>
      <p style="color:var(--muted);margin:0;font-size:13px">按全部 9 个章节统计正确率；红色条形越短说明该章节越薄弱。知识点标签仅在作答后展示，避免提前提示答案。</p>
      <div class="stat-grid">
        <div class="stat"><b>${BANK.length}</b><span>题库总题数</span></div>
        <div class="stat"><b>${answered.length}</b><span>已作答题数</span></div>
        <div class="stat"><b>${answered.length ? Math.round(correct.length / answered.length * 100) + '%' : '—'}</b><span>总正确率</span></div>
        <div class="stat"><b style="color:var(--err)">${state.wrong.length}</b><span>错题本题数</span></div>
        <div class="stat"><b style="color:var(--star)">${state.favorites.length}</b><span>收藏题数</span></div>
      </div>
      ${rows}`;
  }

  /* ---------- 打印导出 ---------- */
  function printWrong() {
    const ids = sortedIds(state.wrong);
    if (!ids.length) { alert('错题本目前为空，无需导出。'); return; }
    const html = `<h1>毛概选择题 · 错题本（共 ${ids.length} 题）</h1>` + ids.map(id => {
      const q = BY_ID[id], a = state.answers[id] || {};
      const opts = Object.keys(q.options).sort().map(k => `<p>${k}. ${esc(q.options[k])}</p>`).join('');
      return `<div class="pq"><p><b>${q.type === 'single' ? '单选' : '多选'} · ${esc(q.chapter)}</b></p>
        <p><b>${esc(q.stem)}</b></p>${opts}
        <p>正确答案：<b>${q.answer}</b>　你的选择：${esc(a.sel || '未作答')}</p></div>`;
    }).join('');
    doPrint(html);
  }
  function printAnalysis() {
    const rows = CHAPTERS.map(ch => {
      const all = BANK.filter(q => q.chapter === ch);
      const ans = all.filter(q => state.answers[q.id] && !state.answers[q.id].pending);
      const ok = ans.filter(q => state.answers[q.id].correct);
      const rate = ans.length ? Math.round(ok.length / ans.length * 100) + '%' : '—';
      const wrong = all.filter(q => state.wrong.includes(q.id)).length;
      return `<tr><td>${esc(ch)}</td><td>${all.length}</td><td>${ans.length}</td><td>${ok.length}</td><td>${rate}</td><td>${wrong}</td></tr>`;
    }).join('');
    const html = `<h1>毛概选择题 · 弱项分析</h1>
      <p>题库 ${BANK.length} 题（单选 131 / 多选 93），错题 ${state.wrong.length} 题，收藏 ${state.favorites.length} 题</p>
      <table><thead><tr><th>章节 / 知识点</th><th>总题数</th><th>已答</th><th>答对</th><th>正确率</th><th>错题数</th></tr></thead><tbody>${rows}</tbody></table>`;
    doPrint(html);
  }
  function doPrint(html) {
    $('printArea').innerHTML = html;
    const old = document.title;
    document.title = '毛概刷题导出';
    window.print();
    setTimeout(() => { document.title = old; }, 1000);
  }

  /* ---------- 事件 ---------- */
  document.addEventListener('click', e => {
    const t = e.target;
    const opt = t.closest('[data-opt]');
    if (opt) { selectOption(Number(opt.dataset.qid), opt.dataset.opt); return; }
    const sub = t.closest('[data-submit-multi]');
    if (sub) { submitMulti(Number(sub.dataset.submitMulti)); return; }
    const rst = t.closest('[data-reset]');
    if (rst) { resetQuestion(Number(rst.dataset.reset)); return; }
    const fav = t.closest('[data-fav]');
    if (fav) { toggleFav(Number(fav.dataset.fav)); return; }
    const jump = t.closest('[data-jump-chapter]');
    if (jump) {
      if (!state.jumpMode) return; // 关闭时点击无反应
      const ch = jump.dataset.jumpChapter;
      const firstId = CHAPTER_FIRST[ch];
      if (!firstId) return;
      state.mode = 'sequence';
      state.pages.sequence = Math.floor(BANK.findIndex(q => q.id === firstId) / PAGE_SIZE) + 1;
      save(); render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const tab = t.closest('.tab');
    if (tab) {
      const m = tab.dataset.mode;
      if (m === 'exam' && (!state.exam || state.exam.submitted)) startExam();
      else { state.mode = m; save(); render(); }
      return;
    }
  });

  $('btnPrev').onclick = () => { state.pages[state.mode] = Math.max(1, state.pages[state.mode] - 1); save(); render(); };
  $('btnNext').onclick = () => { state.pages[state.mode] = Math.min(totalPages(), state.pages[state.mode] + 1); save(); render(); };
  function jumpToPage() {
    const p = parseInt($('pageInput').value, 10);
    if (!p || p < 1) { alert('请输入有效页码'); return; }
    if (state.mode === 'analysis') state.mode = 'sequence';
    state.pages[state.mode] = Math.min(totalPages(), p);
    save(); render();
  }
  $('btnJump').onclick = jumpToPage;
  $('pageInput').addEventListener('keydown', e => { if (e.key === 'Enter') jumpToPage(); });
  $('jumpMode').onchange = e => { state.jumpMode = e.target.checked; save(); render(); };
  $('favOnly').onchange = e => { state.favOnly = e.target.checked; save(); render(); };
  $('btnSubmitExam').onclick = () => submitExam(false);
  $('btnExportWrong').onclick = printWrong;
  $('btnPrintAnalysis').onclick = printAnalysis;
  $('btnResetProgress').onclick = () => {
    const label = { sequence: '全部题目', single: '单选题', multi: '多选题', wrong: '错题本' }[state.mode] || '本题型';
    if (!confirm(`确定清除「${label}」的作答记录吗？收藏与错题本其它记录不受影响。`)) return;
    const ids = modeList(state.mode);
    ids.forEach(id => { delete state.answers[id]; state.wrong = state.wrong.filter(x => x !== id); });
    save(); render();
  };

  /* 错题重刷弹窗 */
  $('btnReviewWrong').onclick = () => $('wrongModal').classList.remove('hidden');
  $('btnCancelWrong').onclick = () => $('wrongModal').classList.add('hidden');
  function reviewWrong(clearCorrect) {
    if (clearCorrect) {
      const passed = state.wrong.filter(id => state.answers[id] && state.answers[id].correct);
      state.wrong = state.wrong.filter(id => !(state.answers[id] && state.answers[id].correct));
      passed.forEach(id => delete state.answers[id]);
    }
    state.wrong.forEach(id => delete state.answers[id]); // 清空错题当前作答以便重刷
    state.wrong = shuffleIds(state.wrong); // 重刷时自动打乱错题顺序
    state.mode = 'wrong';
    state.pages.wrong = 1;
    save(); render();
    $('wrongModal').classList.add('hidden');
  }
  $('btnClearCorrect').onclick = () => reviewWrong(true);
  $('btnKeepWrong').onclick = () => reviewWrong(false);

  /* 启动弹窗 */
  $('btnStartupOk').onclick = () => $('startupModal').classList.add('hidden');

  /* 计时器 */
  setInterval(() => {
    if (state.mode === 'exam' && state.exam && !state.exam.submitted) {
      renderExamBar();
      if (Date.now() >= state.exam.endAt) submitExam(true);
    }
  }, 1000);

  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      const opt = e.target.closest && e.target.closest('[data-opt]');
      if (opt) { e.preventDefault(); selectOption(Number(opt.dataset.qid), opt.dataset.opt); return; }
      const jump = e.target.closest && e.target.closest('[data-jump-chapter]');
      if (jump && state.jumpMode) { e.preventDefault(); jump.click(); }
    }
  });

  render();
})();
