import { KINDS, colorOf } from '../data/constants.js';
import { holidayName, todayIso } from '../engine/dates.js';

const DOWS = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];

// 달력과 같은 일정을 날짜별 목록으로 보여줘요 (보고 있는 달만)
export default function ListView({ view, events, scope, products, activeId, onPick }) {
  const one = scope === 'one';
  const today = todayIso();
  const prefix = `${view.year}-${String(view.month + 1).padStart(2, '0')}-`;
  const pById = Object.fromEntries(products.map((p) => [p.id, p]));
  const byDay = {};
  events.filter((e) => e.date.startsWith(prefix)).forEach((e) => (byDay[e.date] = byDay[e.date] || []).push(e));
  const days = Object.keys(byDay).sort();

  if (days.length === 0) {
    return <div className="list-view empty muted">{view.year}년 {view.month + 1}월에는 일정이 없어요.</div>;
  }
  return (
    <div className="list-view" aria-label={`${view.year}년 ${view.month + 1}월 일정 목록`}>
      {days.map((iso) => {
        const [y, m, d] = iso.split('-').map(Number);
        const dow = new Date(y, m - 1, d).getDay();
        const hol = holidayName(iso);
        const tone = dow === 0 || hol ? ' sun' : dow === 6 ? ' sat' : '';
        return (
          <section key={iso} className={'list-day' + (iso === today ? ' today' : '')}>
            <div className="list-day-head">
              <span className={'strong' + tone}>{y}년 {m}월 {d}일</span>
              {hol && <span className="hol">{hol}</span>}
              {iso === today && <span className="tag">오늘</span>}
              <span className="grow" />
              <span className={'muted' + tone}>{DOWS[dow]}</span>
            </div>
            {byDay[iso].map((e) => {
              const p = pById[e.productId];
              const dot = one ? KINDS[e.kind].dot : colorOf(p.color).dot;
              return (
                <button key={e.id} className={'list-row' + (e.id === activeId ? ' active' : '') + (e.done ? ' done' : '')} onClick={() => onPick(e)}>
                  {e.done
                    ? <span className="step-done" aria-label="완료"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg></span>
                    : <span className="dot" style={{ background: dot }} />}
                  <span className="list-text">
                    <span className="muted">{p.name}</span>
                    <span className="list-sep">/</span>
                    <span className={'strong' + (e.done ? ' done-text' : '')}>{e.label}</span>
                  </span>
                  <span className="grow" />
                  {e.memoCount > 0 && <span className="bubble" aria-label="연결된 메모 수">{e.memoCount}</span>}
                  {e.vendor && <span className="muted small">{e.vendor}</span>}
                  <span className="kind-chip" style={{ background: KINDS[e.kind].tint, color: KINDS[e.kind].ink }}>{KINDS[e.kind].name}</span>
                </button>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
