import { useMemo, useState } from 'react';
import { colorOf } from '../data/constants.js';
import { allEvents, shortName } from '../data/selectors.js';
import { holidayName, md, mdw, parse, toIso, weekday } from '../engine/dates.js';
import { brandOf, myProducts, ownersOf, roleOf, teamMembers, teamProducts } from '../data/people.js';
import { GUIDE_VIDEO_URL } from '../data/constants.js';
import { SaveStatus } from './Header.jsx';

const addDays = (iso, n) => { const d = parse(iso); d.setDate(d.getDate() + n); return toIso(d); };
const DOWS = ['일', '월', '화', '수', '목', '금', '토'];

// 첫 화면: 나의/팀의 제품 일정 한눈에 보기
export default function Dashboard({
  products, users, meEmail, me, today, initialView, saveStatus, onRetrySave, onReload,
  onOpenCalendar, onOpenProduct, onOpenEvent, onToggleDone, onRegister, onTeam, onViewAs = null, canEdit = () => true,
}) {
  const [scope, setScope] = useState('mine');
  const [filter, setFilter] = useState(null); // 팀 보기 안에서: { kind: 'member' | 'brand', name }
  const [sub, setSub] = useState({ member: false, brand: false }); // 하위 메뉴 펼침
  const [view, setView] = useState(initialView);
  const [editingMe, setEditingMe] = useState(false);
  const [open, setOpen] = useState({ today: true, issues: true, week: true }); // 오른쪽 칸 펼침
  const mine = scope === 'mine';
  const pickScope = (sc) => {
    setScope(sc);
    setFilter(null);
    // 팀 보기는 할 일이 많아서 처음엔 접어 둬요
    const o = sc === 'mine';
    setOpen({ today: o, issues: o, week: o });
  };
  const toggle = (k) => setOpen((x) => ({ ...x, [k]: !x[k] }));

  const prods = useMemo(
    () => {
      if (mine) return myProducts(products, me);
      const team = teamProducts(products, users, me);
      if (filter?.kind === 'member') return team.filter((p) => ownersOf(p).includes(filter.name));
      if (filter?.kind === 'brand') return team.filter((p) => brandOf(p) === filter.name);
      return team;
    },
    [mine, products, users, me, filter]
  );
  const members = teamMembers(users, me);
  const teamAll = mine ? [] : teamProducts(products, users, me);
  const countBy = (fn) => teamAll.filter(fn).length;
  // 브랜드 목록 = 팀 제품 이름의 [ ] 안 글자 (제품이 없으면 비어 있어요)
  const brands = [...new Set(teamAll.map(brandOf).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
  const pickFilter = (f) => { setScope('team'); setFilter(f); };
  const isF = (kind, name) => !mine && filter?.kind === kind && filter.name === name;
  const viewTitle = mine ? '나의 제품' : filter ? (filter.kind === 'member' ? `${filter.name} 담당 제품` : `${filter.name} 제품`) : '팀의 제품';
  const events = useMemo(() => allEvents(prods), [prods]);
  const pById = Object.fromEntries(products.map((p) => [p.id, p]));
  const who = (p) => (mine ? '' : ` · ${ownersOf(p).join(', ') || '담당 미정'}`);
  const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

  // 작은 달력 (큰 달력과 같이 일요일 시작)
  const cells = useMemo(() => {
    const first = new Date(view.year, view.month, 1);
    const offset = first.getDay();
    const last = new Date(view.year, view.month + 1, 0).getDate();
    const n = Math.ceil((offset + last) / 7) * 7;
    const out = [];
    for (let i = 0; i < n; i++) {
      const d = new Date(view.year, view.month, 1 - offset + i);
      const iso = toIso(d);
      out.push({ iso, num: d.getDate(), inMonth: d.getMonth() === view.month, dow: i % 7, evs: events.filter((e) => e.date === iso) });
    }
    return out;
  }, [view, events]);

  // 오늘 · 이번 주 · 알림
  const todayList = events.filter((e) => e.date === today).sort(byDate);
  // 이번 주 = 오늘이 들어 있는 주의 월~금 (토·일이면 다가오는 월~금)
  const dow = parse(today).getDay(); // 0 일 ~ 6 토
  const weekStart = addDays(today, dow === 0 ? 1 : dow === 6 ? 2 : 1 - dow);
  const weekEnd = addDays(weekStart, 4);
  const weekList = events.filter((e) => e.date >= weekStart && e.date <= weekEnd).sort(byDate);
  const issues = useMemo(() => {
    const out = [];
    prods.forEach((p) => p.materials.forEach((m) => {
      const steps = [...m.steps].sort(byDate);
      const late = steps.filter((s) => s.date < today && !s.done);
      late.forEach((s) => {
        const days = Math.round((parse(today) - parse(s.date)) / 86400000);
        out.push({ key: s.id + 'r', tone: 'red', p, stepId: s.id, date: s.date, text: `‘${m.name} · ${s.name}’을 ${mdw(s.date)}에 했어야 해요. ${days}일 지났어요.` });
      });
      if (late.length) {
        const first = late[0];
        const after = steps.filter((s) => s.date >= today && !s.done);
        if (after.length) {
          out.push({
            key: first.id + 'y', tone: 'yellow', p, stepId: after[0].id, date: after[0].date,
            text: `‘${first.name}’이 끝나지 않으면 뒤 일정 ${after.length}개(${after[0].name} ${md(after[0].date)}부터)가 밀릴 수 있어요.`,
          });
        }
      }
    }));
    return out.sort((a, b) => (a.tone === b.tone ? byDate(a, b) : a.tone === 'red' ? -1 : 1));
  }, [prods, today]);

  // 제품마다 진행 정도 계산
  // 완료 제품 = 런칭일이 지났거나, 모든 일정에 완료 체크가 된 제품. 나머지는 현재 진행 제품
  const allRows = prods.map((p) => {
    const steps = p.materials.flatMap((m) => m.steps.map((s) => ({ ...s, mat: m.name })));
    const done = steps.filter((s) => s.done).length;
    const next = steps.filter((s) => !s.done).sort(byDate)[0];
    const finished = p.launch < today || (steps.length > 0 && done === steps.length);
    return { p, done, total: steps.length, next, finished };
  });
  const productRows = allRows.filter((r) => !r.finished).sort((a, b) => (a.p.launch < b.p.launch ? -1 : 1));
  const doneRows = allRows.filter((r) => r.finished).sort((a, b) => (a.p.launch > b.p.launch ? -1 : 1));
  const [doneOpen, setDoneOpen] = useState(true);

  const prevMonth = () => setView((v) => (v.month === 0 ? { year: v.year - 1, month: 11 } : { ...v, month: v.month - 1 }));
  const nextMonth = () => setView((v) => (v.month === 11 ? { year: v.year + 1, month: 0 } : { ...v, month: v.month + 1 }));
  const dot = (p) => ({ background: colorOf(p.color).dot });

  return (
    <div className="dash">
      <header className="dash-header">
        <h1 className="dash-title">제품 일정 관리 시스템</h1>
        <span className="grow" />
        <SaveStatus status={saveStatus} onRetry={onRetrySave} onReload={onReload} />
        <span className="dash-today">오늘 {today.replaceAll('-', '.')} ({weekday(today)})</span>
      </header>

      <div className="dash-body">
        <aside className="dash-left">
          <section className="card dash-me">
            {me && !editingMe ? (
              <>
                <div className="avatar" aria-hidden="true">{me.name.slice(0, 1)}</div>
                <div className="strong dash-me-name">{me.name}</div>
                <div className="muted">{me.team || '팀 미정'} · {roleOf(me)}</div>
                <div className="muted small dash-email">{me.email}</div>
                {onTeam && <button className="btn sm" style={{ alignSelf: 'flex-start', marginTop: 6 }} onClick={() => setEditingMe(true)}>내 정보 수정</button>}
              </>
            ) : (
              <MeForm me={me} email={meEmail} onCancel={me ? () => setEditingMe(false) : null}
                onSave={async (n, t) => { await onRegister(n, t); setEditingMe(false); }} />
            )}
          </section>
          <nav className="card dash-nav" aria-label="메뉴">
            <button className={'menu-item' + (mine ? ' current strong' : '')} aria-current={mine ? 'page' : undefined} onClick={() => pickScope('mine')}>나의 제품 일정</button>
            <button className={'menu-item' + (!mine && !filter ? ' current strong' : !mine ? ' strong' : '')} aria-current={!mine && !filter ? 'page' : undefined}
              onClick={() => { if (mine) pickScope('team'); else setFilter(null); }}>팀의 제품 일정</button>
            {!mine && (
              <div className="sub-nav">
                <button className="menu-item sub-head" aria-expanded={sub.member} onClick={() => setSub((x) => ({ ...x, member: !x.member }))}>
                  <Chevron open={sub.member} />팀원별 제품
                </button>
                {sub.member && (members.length ? members.map((u) => (
                  <button key={u.email || u.name} className={'menu-item sub-item' + (isF('member', u.name) ? ' current' : '')}
                    aria-current={isF('member', u.name) ? 'page' : undefined} onClick={() => pickFilter({ kind: 'member', name: u.name })}>
                    <span className="grow">{u.name}</span><span className="muted small">{countBy((p) => ownersOf(p).includes(u.name))}</span>
                  </button>
                )) : <div className="muted small sub-empty">팀원 관리에서 팀원을 추가해 주세요.</div>)}
                <button className="menu-item sub-head" aria-expanded={sub.brand} onClick={() => setSub((x) => ({ ...x, brand: !x.brand }))}>
                  <Chevron open={sub.brand} />브랜드별 제품
                </button>
                {sub.brand && (brands.length ? brands.map((b) => (
                  <button key={b} className={'menu-item sub-item' + (isF('brand', b) ? ' current' : '')}
                    aria-current={isF('brand', b) ? 'page' : undefined} onClick={() => pickFilter({ kind: 'brand', name: b })}>
                    <span className="grow">{b}</span><span className="muted small">{countBy((p) => brandOf(p) === b)}</span>
                  </button>
                )) : <div className="muted small sub-empty">제품명 앞에 [브랜드]를 적어 등록하면 여기에 생겨요.</div>)}
              </div>
            )}
            {onTeam && <div className="menu-sep" />}
            {onTeam && <button className="menu-item" onClick={onTeam}>
              <span className="grow">팀원 관리</span>
              {users.some((u) => u.pending) && <span className="pending-badge" title="승인 기다리는 사람">승인 {users.filter((u) => u.pending).length}</span>}
            </button>}
            {onViewAs && <button className="menu-item" onClick={onViewAs}>다른 사람 화면으로 보기</button>}
          </nav>
          <p className="foot-note">메뉴를 바꾸면 가운데 달력, 제품 목록, 오른쪽 업무가 함께 바뀌어요.</p>
          {GUIDE_VIDEO_URL && (
            <a className="btn guide-btn" href={GUIDE_VIDEO_URL} target="_blank" rel="noopener noreferrer">
              <span aria-hidden="true">▶</span> 사용 가이드 영상 보기
            </a>
          )}
        </aside>

        <main className="dash-main">
          <section className="card">
            <div className="dash-cal-head">
              <div />
              <div className="month-nav">
                <button className="btn icon" aria-label="이전 달" onClick={prevMonth}>‹</button>
                <div className="month-label">{view.year}년 {view.month + 1}월</div>
                <button className="btn icon" aria-label="다음 달" onClick={nextMonth}>›</button>
              </div>
              <button className="btn" style={{ justifySelf: 'end' }} onClick={() => onOpenCalendar(view, mine)}>크게 보기 ›</button>
            </div>
            <div className="mini-cal">
              {DOWS.map((d, i) => <div key={d} className={'mini-dow' + (i === 0 ? ' sun' : i === 6 ? ' sat' : '')}>{d}</div>)}
              {cells.map((c) => {
                const hol = holidayName(c.iso);
                const numCls = !c.inMonth ? 'out' : c.dow === 0 || hol ? 'sun' : c.dow === 6 ? 'sat' : '';
                return (
                  <div key={c.iso} className={'mini-cell' + (c.inMonth ? '' : ' out')}>
                    <div className="mini-num">
                      <span className={numCls + (c.iso === today ? ' today' : '')}>{c.num}</span>
                      {hol && <span className="hol">{hol}</span>}
                    </div>
                    {c.evs.slice(0, 2).map((e) => {
                      const col = colorOf(pById[e.productId].color);
                      return (
                        <button key={e.id} className={'mini-chip' + (e.done ? ' done' : '')} style={{ background: col.tint, color: col.ink }}
                          title={`${e.label} · ${pById[e.productId].name}`} onClick={() => onOpenEvent(e)}>
                          {e.label}
                        </button>
                      );
                    })}
                    {c.evs.length > 2 && <span className="mini-more">+{c.evs.length - 2}개 더</span>}
                  </div>
                );
              })}
            </div>
            <div className="dash-legend">
              {prods.map((p) => <span key={p.id} className="row gap6"><span className="dot" style={dot(p)} />{shortName(p.name)}</span>)}
            </div>
          </section>

          <section className="card">
            <div className="row gap8">
              <h2 className="card-title grow">현재 진행 제품 · {viewTitle}</h2>
              <span className="muted small">{productRows.length}개</span>
            </div>
            {productRows.length === 0 && (
              <div className="muted small">{mine && !me ? '왼쪽에 내 이름과 팀을 등록하면 내가 담당한 제품이 보여요.' : '진행 중인 제품이 없어요. 제품의 담당자 칸에 이름을 넣으면 여기에 보여요.'}</div>
            )}
            <ul className="dash-products">
              {productRows.map((r) => (
                <ProductRow key={r.p.id} r={r} mine={mine} dot={dot} onOpen={() => onOpenProduct(r.p, r.next?.date)} />
              ))}
            </ul>
          </section>

          <section className="card">
            <Fold title={`완료 제품 · ${viewTitle}`} open={doneOpen} onToggle={() => setDoneOpen((o) => !o)}
              right={<span className="muted small">{doneRows.length}개</span>} />
            {doneOpen && doneRows.length === 0 && (
              <div className="muted small">아직 완료된 제품이 없어요. 런칭일이 지나거나 모든 일정에 완료 체크를 하면 여기로 옮겨져요.</div>
            )}
            {doneOpen && doneRows.length > 0 && (
              <ul className="dash-products done">
                {doneRows.map((r) => (
                  <ProductRow key={r.p.id} r={r} mine={mine} dot={dot} finished onOpen={() => onOpenProduct(r.p, r.p.launch)} />
                ))}
              </ul>
            )}
          </section>
        </main>

        <aside className="dash-right">
          <section className="card">
            <Fold title="오늘 해야 할 업무" open={open.today} onToggle={() => toggle('today')}
              right={<span className="strong small">{today.replaceAll('-', '.')} ({weekday(today)})</span>} />
            {open.today && todayList.length === 0 && <div className="muted small">오늘은 할 일이 없어요.</div>}
            {open.today && todayList.map((e) => (
              <TaskRow key={e.id} e={e} p={pById[e.productId]} locked={!canEdit(e.productId)} sub={shortName(pById[e.productId].name) + who(pById[e.productId])}
                onToggle={() => onToggleDone(e.id)} onOpen={() => onOpenEvent(e)} />
            ))}
          </section>

          <section className="card">
            <Fold title="이슈 / 알림" open={open.issues} onToggle={() => toggle('issues')}
              right={open.issues && issues.length > 0 ? <span className="count-badge">{issues.length}</span> : null} />
            {open.issues && issues.length === 0 && <div className="muted small">지난 일정은 모두 완료됐어요.</div>}
            {open.issues && issues.map((i) => (
              <button key={i.key} className={'dash-issue ' + i.tone} onClick={() => onOpenEvent({ id: i.stepId, productId: i.p.id, date: i.date })}>
                <span className="strong" aria-hidden="true">!</span>
                <span className="col">
                  <span>{i.text}</span>
                  <span className="small dash-issue-sub">{i.p.name}{who(i.p)}</span>
                </span>
              </button>
            ))}
          </section>

          <section className="card">
            <Fold title="이번 주까지 해야 할 업무" open={open.week} onToggle={() => toggle('week')}
              right={<span className="muted small">{md(weekStart)} ~ {md(weekEnd)}</span>} />
            {open.week && weekList.length === 0 && <div className="muted small">이번 주 일정이 없어요.</div>}
            {open.week && <ul className="dash-week">
              {weekList.map((e) => {
                const p = pById[e.productId];
                return (
                  <li key={e.id}>
                    <button className="dash-week-row" onClick={() => onOpenEvent(e)}>
                      <span className="dot sm" style={dot(p)} />
                      <span className="col grow">
                        <span className={e.done ? 'done-text' : ''}>{e.label}</span>
                        <span className="muted small">{shortName(p.name)}{who(p)}</span>
                      </span>
                      <span className={'num small' + (e.date === today && !e.done ? ' due-today' : '')}>{mdw(e.date)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>}
          </section>
        </aside>
      </div>
    </div>
  );
}

function Chevron({ open }) {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .15s', flexShrink: 0 }}><path d="M9 6l6 6-6 6" /></svg>
  );
}

function Fold({ title, open, onToggle, right }) {
  return (
    <div className="row gap8">
      <button className="fold-btn grow" aria-expanded={open} onClick={onToggle}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: open ? 'rotate(90deg)' : 'none' }}><path d="M9 6l6 6-6 6" /></svg>
        <span className="card-title">{title}</span>
      </button>
      {right}
    </div>
  );
}

function ProductRow({ r: { p, done, total, next }, mine, dot, finished, onOpen }) {
  const step = total ? Math.round((done / total) * 10) : 0;
  return (
    <li>
      <button className="dash-product" onClick={onOpen}>
        <span className="dot lg" style={dot(p)} />
        <span className="dash-product-main">
          <span className="strong">{p.name}</span>
          <span className="muted small">
            {!mine && `담당 ${ownersOf(p).join(', ') || '미정'} · `}런칭 {p.launch.replaceAll('-', '.')}
            {finished ? (done === total ? ' · 모든 일정 완료' : ` · 완료 체크 ${done}/${total}`)
              : next ? ` · 다음 일정: ${next.mat} ${next.name} ${md(next.date)}` : ' · 남은 일정 없음'}
          </span>
        </span>
        {finished ? <span className="tag">완료</span> : (
          <span className="dash-progress">
            <span className="muted small">진행 {step} / 10단계</span>
            <span className="bar"><span style={{ width: `${step * 10}%`, background: colorOf(p.color).dot }} /></span>
          </span>
        )}
        <span className="muted" aria-hidden="true">›</span>
      </button>
    </li>
  );
}

function TaskRow({ e, p, sub, onToggle, onOpen, locked }) {
  return (
    <div className="dash-task">
      {e.editable ? (
        <input type="checkbox" checked={!!e.done} onChange={onToggle} disabled={locked} aria-label={`${e.label} 완료`} title={locked ? '담당자만 완료 체크할 수 있어요' : ''} />
      ) : <span className="dot" style={{ background: colorOf(p.color).dot, margin: '4px 4px 0' }} />}
      <button className="dash-task-text" onClick={onOpen}>
        <span className={'strong' + (e.done ? ' done-text' : '')}>{e.label}</span>
        <span className="muted small row gap6"><span className="dot sm" style={{ background: colorOf(p.color).dot }} />{sub}</span>
      </button>
    </div>
  );
}

function MeForm({ me, email, onSave, onCancel }) {
  const [name, setName] = useState(me?.name || '');
  const [team, setTeam] = useState(me?.team || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!email) {
    return <div className="muted small">로그인한 회사 계정을 확인하지 못했어요. 회사 구글 계정으로 열었는지 확인해 주세요.</div>;
  }
  return (
    <form className="col gap8" onSubmit={async (ev) => {
      ev.preventDefault();
      setBusy(true); setErr('');
      try { await onSave(name.trim(), team.trim()); } catch (e) { setErr(e.message || String(e)); } finally { setBusy(false); }
    }}>
      <div className="strong">{me ? '내 정보 수정' : '처음 오셨네요'}</div>
      {!me && <div className="muted small">이름과 팀을 적으면 이 계정과 연결돼요. 제품 담당자 칸의 이름과 같게 적어 주세요.</div>}
      <label className="field"><span>이름</span><input className="input sm" value={name} onChange={(e) => setName(e.target.value)} required /></label>
      <label className="field"><span>팀</span><input className="input sm" value={team} onChange={(e) => setTeam(e.target.value)} placeholder="예: 뉴비즈디자인팀" /></label>
      <div className="muted small dash-email">{email}</div>
      {err && <div className="danger-box">{err}</div>}
      <div className="row gap6">
        <button className="btn sm primary" disabled={!name.trim() || busy}>{busy ? '저장 중…' : '저장'}</button>
        {onCancel && <button type="button" className="btn sm" onClick={onCancel}>취소</button>}
      </div>
    </form>
  );
}
