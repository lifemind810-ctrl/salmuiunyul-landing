(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const cfg = window.APP_CONFIG || {};
  const db = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { persistSession: false } });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  $('#year').textContent = new Date().getFullYear();
  $$('#kakao, #doneKakao').forEach((a) => { a.href = cfg.kakaoUrl || '#'; });

  /* ---------- 상단 바 · 아래 고정 버튼 ---------- */
  const bar = $('#bar');
  const dock = $('#dock');
  const hero = $('.hero');
  const apply = $('#apply');
  let heroGone = false;
  let applyVisible = false;
  const updateDock = () => dock.classList.toggle('is-on', heroGone && !applyVisible);

  new IntersectionObserver(([e]) => {
    heroGone = !e.isIntersecting;
    bar.classList.toggle('is-solid', heroGone);
    updateDock();
  }, { rootMargin: '-64px 0px 0px 0px' }).observe(hero);

  new IntersectionObserver(([e]) => {
    applyVisible = e.isIntersecting;
    updateDock();
  }, { threshold: 0.08 }).observe(apply);

  /* ---------- 스크롤하면 나타나기 ---------- */
  const revealer = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('is-in');
      revealer.unobserve(e.target);
    });
  }, { threshold: 0.14, rootMargin: '0px 0px -6% 0px' });
  // 같은 줄에 있는 것들은 차례로
  $$('.reveal').forEach((el) => {
    const siblings = $$(':scope > .reveal', el.parentElement);
    el.style.setProperty('--d', `${Math.min(siblings.indexOf(el), 5) * 0.08}s`);
    revealer.observe(el);
  });

  /* ---------- 별 반짝임 ---------- */
  const canvas = $('#stars');
  const ctx = canvas.getContext('2d');
  let stars = [];
  let shooting = null;
  let heroOnScreen = true;

  function sizeStars() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = canvas.offsetWidth * dpr;
    canvas.height = canvas.offsetHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.round((canvas.offsetWidth * canvas.offsetHeight) / 5200);
    stars = Array.from({ length: count }, () => ({
      x: Math.random() * canvas.offsetWidth,
      y: Math.random() * canvas.offsetHeight * 0.62,
      r: Math.random() * 1.2 + 0.25,
      p: Math.random() * Math.PI * 2,
      s: Math.random() * 0.025 + 0.008,
    }));
  }

  function drawStars() {
    if (heroOnScreen) {
      ctx.clearRect(0, 0, canvas.offsetWidth, canvas.offsetHeight);
      for (const st of stars) {
        st.p += st.s;
        ctx.globalAlpha = 0.25 + (Math.sin(st.p) + 1) * 0.35;
        ctx.fillStyle = '#fff6dc';
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!shooting && Math.random() < 0.004) {
        shooting = { x: Math.random() * canvas.offsetWidth * 0.7 + canvas.offsetWidth * 0.2, y: Math.random() * canvas.offsetHeight * 0.25, life: 1 };
      }
      if (shooting) {
        const { x, y, life } = shooting;
        const len = 90;
        const grad = ctx.createLinearGradient(x, y, x + len, y - len * 0.45);
        grad.addColorStop(0, `rgba(255,240,200,${life})`);
        grad.addColorStop(1, 'rgba(255,240,200,0)');
        ctx.globalAlpha = 1;
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + len, y - len * 0.45);
        ctx.stroke();
        shooting.x -= 7;
        shooting.y += 3.2;
        shooting.life -= 0.025;
        if (shooting.life <= 0) shooting = null;
      }
    }
    requestAnimationFrame(drawStars);
  }

  if (!reduced) {
    sizeStars();
    requestAnimationFrame(drawStars);
    let resizeTimer;
    addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(sizeStars, 200); });
    new IntersectionObserver(([e]) => { heroOnScreen = e.isIntersecting; }).observe(hero);
  }

  /* ---------- 생년월일 고르기 ---------- */
  const yearSel = $('#f-year');
  const monthSel = $('#f-month');
  const daySel = $('#f-day');
  const thisYear = new Date().getFullYear();
  const opt = (value, label) => { const o = document.createElement('option'); o.value = value; o.textContent = label; return o; };

  for (let y = thisYear; y >= 1920; y--) yearSel.append(opt(y, `${y}년`));
  for (let m = 1; m <= 12; m++) monthSel.append(opt(m, `${m}월`));
  // 처음 고를 때 1990년 언저리가 보이게
  yearSel.addEventListener('focus', () => { if (!yearSel.value) yearSel.value = ''; }, { once: true });

  function fillDays() {
    const keep = daySel.value;
    const calendar = $('input[name="calendar"]:checked').value;
    // 음력은 한 달이 최대 30일
    const max = calendar === 'solar'
      ? new Date(+yearSel.value || 2000, +monthSel.value || 1, 0).getDate()
      : 30;
    daySel.replaceChildren(opt('', '일'));
    for (let d = 1; d <= max; d++) daySel.append(opt(d, `${d}일`));
    if (keep && +keep <= max) daySel.value = keep;
  }
  fillDays();
  [yearSel, monthSel].forEach((s) => s.addEventListener('change', fillDays));
  $$('input[name="calendar"]').forEach((r) => r.addEventListener('change', fillDays));

  /* ---------- 연락처 자동 하이픈 ---------- */
  const phone = $('#f-phone');
  const digits = (v) => v.replace(/\D/g, '');
  phone.addEventListener('input', () => {
    const d = digits(phone.value).slice(0, 11);
    let out = d;
    if (d.startsWith('02')) {
      out = d.length > 9 ? `${d.slice(0, 2)}-${d.slice(2, 6)}-${d.slice(6)}` : d.length > 5 ? `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}` : d.length > 2 ? `${d.slice(0, 2)}-${d.slice(2)}` : d;
    } else if (d.length > 7) {
      out = d.length === 11 ? `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
    } else if (d.length > 3) {
      out = `${d.slice(0, 3)}-${d.slice(3)}`;
    }
    phone.value = out;
  });

  /* ---------- 고민 글자 수 ---------- */
  const concern = $('#f-concern');
  concern.addEventListener('input', () => { $('#count').textContent = concern.value.length; });

  /* ---------- 검사 ---------- */
  const form = $('#form');
  const errBox = (key) => $(`.err[data-for="${key}"]`, form);

  function setErr(key, message) {
    const box = errBox(key);
    if (!box) return;
    box.textContent = message || '';
    box.closest('.field, .agree')?.classList.toggle('is-bad', !!message);
  }

  function validate() {
    const f = new FormData(form);
    const errors = {};
    const name = String(f.get('name') || '').trim();
    const ph = digits(String(f.get('phone') || ''));
    if (!name) errors.name = '이름을 적어 주세요.';
    if (!/^0\d{8,10}$/.test(ph)) errors.phone = '연락받으실 번호를 정확히 적어 주세요.';
    if (!f.get('gender')) errors.gender = '성별을 골라 주세요.';
    const y = +f.get('year'); const m = +f.get('month'); const d = +f.get('day');
    if (!y || !m || !d) errors.birth = '태어난 해·달·날을 모두 골라 주세요.';
    else if (new Date(y, m - 1, d) > new Date()) errors.birth = '생년월일을 다시 확인해 주세요.';
    if (!$('#f-agree').checked) errors.agree = '개인정보 수집·이용에 동의해 주세요.';
    ['name', 'phone', 'gender', 'birth', 'agree'].forEach((k) => setErr(k, errors[k]));
    return { ok: !Object.keys(errors).length, first: Object.keys(errors)[0], f, name, ph, y, m, d };
  }

  // 고치는 즉시 빨간 표시 지우기
  form.addEventListener('input', (e) => {
    const map = { name: 'name', phone: 'phone', gender: 'gender', year: 'birth', month: 'birth', day: 'birth', agree: 'agree' };
    const key = map[e.target.name];
    if (key && errBox(key)?.textContent) setErr(key, '');
  });
  form.addEventListener('change', (e) => {
    const map = { gender: 'gender', year: 'birth', month: 'birth', day: 'birth', agree: 'agree' };
    const key = map[e.target.name];
    if (key) setErr(key, '');
  });

  const sourceTag = (() => {
    const p = new URLSearchParams(location.search);
    const utm = p.get('utm_source') || p.get('from') || p.get('ref');
    if (utm) return utm.slice(0, 200);
    try { return document.referrer ? new URL(document.referrer).hostname.slice(0, 200) : null; } catch { return null; }
  })();

  const pad = (n) => String(n).padStart(2, '0');
  const submit = $('#submit');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = validate();
    if (!v.ok) {
      form.classList.remove('shake');
      void form.offsetWidth;
      form.classList.add('shake');
      const firstField = errBox(v.first)?.closest('.field, .agree');
      firstField?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      firstField?.querySelector('input, select')?.focus({ preventScroll: true });
      return;
    }

    // 사람이 아닌 자동 입력이면 조용히 끝낸다
    if (String(v.f.get('website') || '').trim()) { showDone(v.name); return; }

    submit.disabled = true;
    submit.classList.add('is-busy');
    try {
      const { error } = await db.from('consultations').insert({
        name: v.name,
        phone: v.ph,
        gender: v.f.get('gender'),
        calendar: v.f.get('calendar'),
        birth_date: `${v.y}-${pad(v.m)}-${pad(v.d)}`,
        birth_time: v.f.get('birth_time') || 'unknown',
        concern: String(v.f.get('concern') || '').trim(),
        agreed: true,
        source: sourceTag,
      });
      if (error) throw error;
      showDone(v.name);
    } catch (err) {
      console.error(err);
      const msg = /잠시 후/.test(err?.message || '') ? '같은 번호로 신청이 많아요. 잠시 후 다시 신청해 주세요.' : '신청을 보내지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.';
      setErr('agree', msg);
    } finally {
      submit.disabled = false;
      submit.classList.remove('is-busy');
    }
  });

  function showDone(name) {
    $('#doneName').textContent = name;
    form.hidden = true;
    const done = $('#done');
    done.hidden = false;
    apply.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    done.focus({ preventScroll: true });
    burst();
  }

  /* ---------- 접수 축하 금빛 가루 ---------- */
  function burst() {
    if (reduced) return;
    const c = document.createElement('canvas');
    Object.assign(c.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: 60 });
    document.body.append(c);
    const g = c.getContext('2d');
    c.width = innerWidth; c.height = innerHeight;
    const colors = ['#f1c75b', '#ffe08f', '#c8342b', '#fff6dc'];
    const parts = Array.from({ length: 140 }, (_, i) => {
      const a = Math.random() * Math.PI * 2;
      const sp = 3 + Math.random() * 7;
      return { x: innerWidth / 2, y: innerHeight * 0.38, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 4, s: 3 + Math.random() * 4, r: Math.random() * 6, c: colors[i % colors.length], l: 1 };
    });
    (function tick() {
      g.clearRect(0, 0, c.width, c.height);
      parts.forEach((p) => {
        p.vx *= 0.985; p.vy = p.vy * 0.985 + 0.18; p.x += p.vx; p.y += p.vy; p.r += 0.15; p.l -= 0.011;
        g.save(); g.globalAlpha = Math.max(p.l, 0); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c;
        g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); g.restore();
      });
      if (parts.some((p) => p.l > 0)) requestAnimationFrame(tick); else c.remove();
    })();
  }
})();
