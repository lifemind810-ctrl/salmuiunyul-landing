(() => {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const cfg = window.APP_CONFIG || {};
  const db = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);

  const STATUS = { new: '새 신청', contacted: '연락함', paid: '입금 확인', done: '완료', hold: '보류' };
  const GENDER = { male: '남성', female: '여성' };
  const CAL = { solar: '양력', lunar: '음력', leap: '음력 윤달' };
  const TIME = {
    unknown: '모름', ja: '자시 (23:30~01:29)', chuk: '축시 (01:30~03:29)', in: '인시 (03:30~05:29)',
    myo: '묘시 (05:30~07:29)', jin: '진시 (07:30~09:29)', sa: '사시 (09:30~11:29)', o: '오시 (11:30~13:29)',
    mi: '미시 (13:30~15:29)', sin: '신시 (15:30~17:29)', yu: '유시 (17:30~19:29)', sul: '술시 (19:30~21:29)', hae: '해시 (21:30~23:29)',
  };

  let rows = [];
  let filter = 'all';
  let query = '';
  let current = null;
  let knownIds = null;
  let user = null;

  /* ---------- 도우미 ---------- */
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const fmtPhone = (p) => (p.length === 11 ? `${p.slice(0, 3)}-${p.slice(3, 7)}-${p.slice(7)}` : p.startsWith('02') ? `${p.slice(0, 2)}-${p.slice(2, -4)}-${p.slice(-4)}` : `${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}`);
  const fmtBirth = (r) => { const [y, m, d] = r.birth_date.split('-').map(Number); return `${y}년 ${m}월 ${d}일`; };
  const timeShort = (t) => (t === 'unknown' ? '시간 모름' : TIME[t].split(' ')[0]);
  const ago = (iso) => {
    const s = (Date.now() - new Date(iso)) / 1000;
    if (s < 60) return '방금';
    if (s < 3600) return `${Math.floor(s / 60)}분 전`;
    if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
    const d = new Date(iso);
    return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  const fullTime = (iso) => new Date(iso).toLocaleString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const sajuLine = (r) => `${r.name} / ${GENDER[r.gender]} / ${fmtBirth(r)} ${CAL[r.calendar]} / ${TIME[r.birth_time]} / ${fmtPhone(r.phone)}`;

  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
  }

  async function copy(text, msg) {
    try { await navigator.clipboard.writeText(text); }
    catch {
      const ta = el('textarea'); ta.value = text; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
    toast(msg);
  }

  /* ---------- 불러오기 ---------- */
  async function load(silent) {
    if (!silent) $('#refreshBtn').classList.add('is-spin');
    const { data, error } = await db.from('consultations').select('*').order('created_at', { ascending: false }).limit(1000);
    $('#refreshBtn').classList.remove('is-spin');
    if (error) { toast('불러오지 못했어요. 잠시 후 다시 해 주세요.'); console.error(error); return; }
    const fresh = knownIds ? data.filter((r) => !knownIds.has(r.id)) : [];
    knownIds = new Set(data.map((r) => r.id));
    rows = data;
    render();
    $('#updated').textContent = `마지막 확인 ${new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}`;
    if (fresh.length) toast(`새 신청 ${fresh.length}건이 들어왔어요`);
  }

  function render() {
    const today = new Date().toDateString();
    const counts = { all: rows.length };
    Object.keys(STATUS).forEach((k) => { counts[k] = rows.filter((r) => r.status === k).length; });
    $('#stNew').textContent = counts.new;
    $('#stToday').textContent = rows.filter((r) => new Date(r.created_at).toDateString() === today).length;
    $('#stAll').textContent = counts.all;

    const chips = $('#chips');
    chips.replaceChildren(...[['all', '전체'], ...Object.entries(STATUS)].map(([k, label]) => {
      const b = el('button', filter === k ? 'on' : '', label);
      b.type = 'button';
      b.append(el('b', '', counts[k]));
      b.addEventListener('click', () => { filter = k; render(); });
      return b;
    }));

    const q = query.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    const shown = rows.filter((r) => (filter === 'all' || r.status === filter) && (!q
      || r.name.toLowerCase().includes(q)
      || (qDigits.length >= 3 && r.phone.includes(qDigits))
      || r.concern.toLowerCase().includes(q)
      || r.memo.toLowerCase().includes(q)));

    $('#list').replaceChildren(...shown.map((r, i) => {
      const li = el('li');
      const card = el('button', 'card' + (r.status === 'new' ? ' is-new' : ''));
      card.type = 'button';
      card.style.animationDelay = `${Math.min(i, 12) * 0.03}s`;
      const top = el('div', 'card__top');
      const name = el('span', 'card__name', r.name);
      name.append(el('small', '', GENDER[r.gender]));
      top.append(name, el('span', 'card__time', ago(r.created_at)));
      const birth = el('div', 'card__birth', `${fmtBirth(r)} · ${CAL[r.calendar]} · ${timeShort(r.birth_time)}`);
      card.append(top, birth);
      if (r.concern) card.append(el('div', 'card__concern', r.concern));
      const foot = el('div', 'card__foot');
      foot.append(el('span', 'card__phone', fmtPhone(r.phone)), el('span', `badge badge--${r.status}`, STATUS[r.status]));
      card.append(foot);
      card.addEventListener('click', () => openSheet(r.id));
      li.append(card);
      return li;
    }));

    $('#empty').hidden = shown.length > 0;
    $('#emptyText').textContent = rows.length ? '조건에 맞는 신청이 없어요' : '아직 들어온 신청이 없어요';
  }

  $('#q').addEventListener('input', (e) => { query = e.target.value; render(); });
  $('#refreshBtn').addEventListener('click', () => load());

  /* ---------- 상세 ---------- */
  function openSheet(id) {
    current = rows.find((r) => r.id === id);
    if (!current) return;
    const r = current;
    $('#dName').textContent = r.name;
    $('#dTime').textContent = `${fullTime(r.created_at)} 신청`;
    $('#dCall').href = `tel:${r.phone}`;
    $('#dSms').href = `sms:${r.phone}`;

    const info = [
      ['성별', GENDER[r.gender]],
      ['생년월일', `${fmtBirth(r)} (${CAL[r.calendar]})`],
      ['태어난 시간', TIME[r.birth_time]],
      ['연락처', fmtPhone(r.phone)],
      ['들어온 곳', r.source || '바로 방문'],
    ];
    $('#dInfo').replaceChildren(...info.flatMap(([k, v]) => [el('dt', '', k), el('dd', '', v)]));
    $('#dConcern').textContent = r.concern;
    $('#dMemo').value = r.memo;
    $('#memoState').textContent = '';
    renderStatus();
    $('#sheet').hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function renderStatus() {
    $('#dStatus').replaceChildren(...Object.entries(STATUS).map(([k, label]) => {
      const b = el('button', current.status === k ? 'on' : '', label);
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', current.status === k);
      b.addEventListener('click', () => update({ status: k }, `‘${label}’로 바꿨어요`));
      return b;
    }));
  }

  async function update(patch, msg) {
    const r = current;
    const before = { ...r };
    Object.assign(r, patch);
    if (patch.status) { renderStatus(); render(); }
    const { error } = await db.from('consultations').update(patch).eq('id', r.id);
    if (error) {
      Object.assign(r, before);
      if (patch.status) { renderStatus(); render(); }
      toast('저장하지 못했어요. 다시 해 주세요.');
      return false;
    }
    if (msg) toast(msg);
    return true;
  }

  let memoTimer;
  $('#dMemo').addEventListener('input', () => {
    $('#memoState').textContent = '저장 중…';
    clearTimeout(memoTimer);
    const target = current;
    memoTimer = setTimeout(async () => {
      if (target !== current) return;
      const ok = await update({ memo: $('#dMemo').value });
      $('#memoState').textContent = ok ? '저장됨' : '저장 실패';
      render();
    }, 600);
  });

  $('#dCopyPhone').addEventListener('click', () => copy(fmtPhone(current.phone), '번호를 복사했어요'));
  $('#dCopyAll').addEventListener('click', () => copy(sajuLine(current) + (current.concern ? `\n고민: ${current.concern}` : ''), '사주 정보를 복사했어요'));

  $('#dDelete').addEventListener('click', async () => {
    if (!confirm(`${current.name}님 신청을 지울까요? 되돌릴 수 없어요.`)) return;
    const { error } = await db.from('consultations').delete().eq('id', current.id);
    if (error) { toast('지우지 못했어요.'); return; }
    rows = rows.filter((r) => r.id !== current.id);
    closeSheets();
    render();
    toast('지웠어요');
  });

  function closeSheets() {
    if (memoTimer && current) { clearTimeout(memoTimer); if ($('#dMemo').value !== current.memo) update({ memo: $('#dMemo').value }); }
    document.querySelectorAll('.sheet').forEach((s) => { s.hidden = true; });
    document.body.style.overflow = '';
  }
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeSheets));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheets(); });

  /* ---------- 엑셀로 받기 ---------- */
  $('#csvBtn').addEventListener('click', () => {
    const head = ['신청일시', '상태', '이름', '성별', '생년월일', '양음력', '태어난 시간', '연락처', '고민', '메모', '들어온 곳'];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = rows.map((r) => [fullTime(r.created_at), STATUS[r.status], r.name, GENDER[r.gender], r.birth_date, CAL[r.calendar], TIME[r.birth_time], fmtPhone(r.phone), r.concern, r.memo, r.source || ''].map(esc).join(','));
    const blob = new Blob(['\ufeff' + [head.map(esc).join(','), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = el('a');
    a.href = URL.createObjectURL(blob);
    const now = new Date();
    a.download = `삶의운율_신청목록_${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  /* ---------- 메뉴 · 비밀번호 · 로그아웃 ---------- */
  $('#menuBtn').addEventListener('click', (e) => { e.stopPropagation(); $('#menu').hidden = !$('#menu').hidden; });
  document.addEventListener('click', () => { $('#menu').hidden = true; });
  $('#logoutBtn').addEventListener('click', () => db.auth.signOut());
  $('#pwBtn').addEventListener('click', () => { $('#pwForm').reset(); $('#pwMsg').textContent = ''; $('#pwSheet').hidden = false; $('#pw1').focus(); });
  $('#pwForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const a = $('#pw1').value; const b = $('#pw2').value;
    if (a.length < 8) { $('#pwMsg').textContent = '8자 이상으로 정해 주세요.'; return; }
    if (a !== b) { $('#pwMsg').textContent = '두 칸이 서로 달라요.'; return; }
    const { error } = await db.auth.updateUser({ password: a });
    if (error) { $('#pwMsg').textContent = '바꾸지 못했어요. 다시 로그인한 뒤 해 주세요.'; return; }
    closeSheets();
    toast('비밀번호를 바꿨어요');
  });

  /* ---------- 로그인 ---------- */
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('#loginBtn').disabled = true;
    $('#loginMsg').textContent = '';
    const { error } = await db.auth.signInWithPassword({ email: $('#email').value.trim(), password: $('#password').value });
    $('#loginBtn').disabled = false;
    if (error) $('#loginMsg').textContent = error.message === 'Invalid login credentials' ? '이메일 또는 비밀번호가 맞지 않아요.' : '로그인하지 못했어요. 잠시 후 다시 해 주세요.';
  });

  let pollTimer;
  async function enter(u) {
    user = u;
    const { data: isAdmin } = await db.rpc('is_admin');
    if (!isAdmin) {
      await db.auth.signOut();
      $('#loginMsg').textContent = '관리자 계정이 아니에요.';
      return;
    }
    $('#boot').hidden = true;
    $('#login').hidden = true;
    $('#app').hidden = false;
    await load(true);
    clearInterval(pollTimer);
    pollTimer = setInterval(() => { if (!document.hidden) load(true); }, 60000);
  }

  function leave() {
    user = null; rows = []; knownIds = null;
    clearInterval(pollTimer);
    closeSheets();
    $('#boot').hidden = true;
    $('#app').hidden = true;
    $('#login').hidden = false;
    $('#password').value = '';
  }

  document.addEventListener('visibilitychange', () => { if (!document.hidden && user) load(true); });

  db.auth.onAuthStateChange((event, session) => {
    const next = session?.user ?? null;
    setTimeout(() => {
      if (next && next.id !== user?.id) enter(next);
      else if (!next && (user || event === 'INITIAL_SESSION')) leave();
    });
  });
})();
