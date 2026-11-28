import { useMemo, useState } from 'react';
import Modal from './Modal.jsx';
import TypePicker from './TypePicker.jsx';
import OwnerPicker from './OwnerPicker.jsx';
import { brandOf } from '../data/people.js';
import { CHANNELS, MEETINGS, PRODUCT_COLORS, UNITS } from '../data/constants.js';
import { arrivals, md, mdw, workdayDiff } from '../engine/dates.js';

// 제품 정보 칸을 누르면 뜨는 수정 창 (새 제품 추가와 같은 모양)
export default function ProductEditDialog({ product, templates, vendors, productTypes, onTypesChange, users = [], onClose, onSave }) {
  const [f, setF] = useState(() => ({
    name: product.name,
    type: product.type,
    channel: product.channel || '',
    maker: product.maker || '',
    owner: product.owner || '',
    color: product.color,
    launch: product.launch,
    gaps: { ...product.gaps },
    materials: product.materials.map((m) => ({ id: m.id, kind: m.name, vendor: m.vendor, steps: m.steps.length, templateId: templates.some((t) => t.id === m.templateId) ? m.templateId : undefined })),
    meetings: { ...(product.meetings || {}) },
    reschedule: 'arrivals',
  }));
  const [gapOpen, setGapOpen] = useState(false);
  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  const setGap = (patch) => setF((x) => ({ ...x, gaps: { ...x.gaps, ...patch } }));
  const setMat = (i, patch) => setF((x) => ({ ...x, materials: x.materials.map((m, j) => (j === i ? { ...m, ...patch } : m)) }));

  // 부자재 종류 = 필요 일정에 등록된 종류들 (컨셉회의·개발회의처럼 직접 만든 것도 포함)
  const kinds = [...new Set(templates.map((t) => t.materialKind).filter(Boolean))];
  const templatesOf = (kind) => {
    const same = templates.filter((t) => t.materialKind === kind);
    return same.length ? same : templates;
  };
  const arr = useMemo(() => (f.launch ? arrivals(f.launch, f.gaps) : null), [f.launch, f.gaps]);
  const datesChanged = arr && (arr.material !== product.materialArrival || arr.finished !== product.finishedArrival || f.launch !== product.launch);
  const shiftDays = arr ? workdayDiff(product.materialArrival, arr.material) : 0;
  const stepCount = product.materials.reduce((n, m) => n + m.steps.length, 0);
  const removed = product.materials.filter((m) => !f.materials.some((x) => x.id === m.id));
  const canSave = f.name.trim() && f.launch && f.materials.every((m) => m.kind.trim() && (m.id || m.templateId));

  return (
    <Modal title="제품 정보 수정" hint={product.name} onClose={onClose} width={1120}>
      <datalist id="edit-vendor-list">{vendors.map((v) => <option key={v} value={v} />)}</datalist>
      <datalist id="edit-channel-list">{CHANNELS.map((v) => <option key={v} value={v} />)}</datalist>
      <div className="modal-body two-col compact">
        <div className="col gap12 edit-left">
        <div className="form-grid">
          <label htmlFor="pe-name">제품명</label>
          <div className="col gap6">
            <input id="pe-name" className="input" value={f.name} onChange={(e) => set({ name: e.target.value })} autoFocus />
            <span className="muted small">{brandOf({ name: f.name }) ? <>브랜드: <b>{brandOf({ name: f.name })}</b> (제품명 [ ] 안에서 자동 인식)</> : "제품명 앞에 [타입넘버]처럼 적으면 브랜드로 묶여요"}</span>
          </div>
          <span>담당</span>
          <OwnerPicker value={f.owner} users={users} onChange={(owner) => set({ owner })} />

          <span>제품 유형</span>
          <TypePicker types={productTypes} value={f.type} onChange={(type) => set({ type })} onTypesChange={onTypesChange} />

          <label htmlFor="pe-maker">제조사</label>
          <input id="pe-maker" className="input" value={f.maker} onChange={(e) => set({ maker: e.target.value })} placeholder="예: 코스맥스 / 화이트코스팜 (호수별로 다르면 같이 적어요)" />

          <label htmlFor="pe-channel">유통</label>
          <input id="pe-channel" className="input" list="edit-channel-list" value={f.channel} onChange={(e) => set({ channel: e.target.value })} placeholder="예: 올리브영" />

          <label htmlFor="pe-launch">런칭일</label>
          <div className="row wrap gap8">
            <input id="pe-launch" type="date" className="input" value={f.launch} onChange={(e) => set({ launch: e.target.value })} />
            <button type="button" className="btn sm" onClick={() => setGapOpen(!gapOpen)}>입고 간격 바꾸기</button>
          </div>

          <span>제품 색</span>
          <div className="row gap8">
            {PRODUCT_COLORS.map((c) => (
              <button
                key={c.id} type="button" aria-label={c.label} aria-pressed={f.color === c.id}
                className={'swatch' + (f.color === c.id ? ' on' : '')} style={{ background: c.dot }}
                onClick={() => set({ color: c.id })}
              />
            ))}
          </div>
        </div>

        {gapOpen && (
          <div className="gap-box">
            <div className="gap-line">
              <span className="gap-name">완제품 입고</span><span>= 런칭</span>
              <input type="number" min="0" className="input num-in" value={f.gaps.finishedN} onChange={(e) => setGap({ finishedN: Math.max(0, +e.target.value) })} aria-label="완제품 입고 간격" />
              <select className="input sm" value={f.gaps.finishedUnit} onChange={(e) => setGap({ finishedUnit: e.target.value })} aria-label="단위">
                {UNITS.map((u) => <option key={u}>{u}</option>)}
              </select>
              <span>전</span>
            </div>
            <div className="gap-line">
              <span className="gap-name">부자재 입고</span><span>= 완제품 입고</span>
              <input type="number" min="0" className="input num-in" value={f.gaps.materialN} onChange={(e) => setGap({ materialN: Math.max(0, +e.target.value) })} aria-label="부자재 입고 간격" />
              <select className="input sm" value={f.gaps.materialUnit} onChange={(e) => setGap({ materialUnit: e.target.value })} aria-label="단위">
                {UNITS.map((u) => <option key={u}>{u}</option>)}
              </select>
              <span>전</span>
            </div>
          </div>
        )}

        </div>

        <div className="col gap12 edit-right">
        <div className="col gap8">
          {MEETINGS.map((n) => (
            <div key={n} className="arrival-row">
              <span className="arrival-name">{n}</span>
              <input
                type="date" className="input sm" value={f.meetings[n] || ''} aria-label={`${n} 날짜`}
                onChange={(e) => setF((x) => ({ ...x, meetings: { ...x.meetings, [n]: e.target.value } }))}
              />
              {f.meetings[n] ? (
                <button type="button" className="btn sm" onClick={() => setF((x) => ({ ...x, meetings: { ...x.meetings, [n]: '' } }))}>날짜 지우기</button>
              ) : (
                <span className="muted small">날짜를 고르면 달력에 생겨요</span>
              )}
            </div>
          ))}
        </div>
        {arr && (
          <div className="col gap8">
            {[
              { key: 'fixedMaterial', name: '부자재 입고', date: arr.material, was: product.materialArrival },
              { key: 'fixedFinished', name: '완제품 입고', date: arr.finished, was: product.finishedArrival },
            ].map((r) => (
              <div key={r.key} className="arrival-row">
                <span className="arrival-name">{r.name}</span>
                <input
                  type="date" className="input sm" value={r.date} aria-label={`${r.name} 날짜`}
                  onChange={(e) => e.target.value && setGap({ [r.key]: e.target.value })}
                />
                {f.gaps[r.key] ? (
                  <>
                    <span className="tag">직접 고름</span>
                    <button type="button" className="btn sm" onClick={() => setGap({ [r.key]: '' })}>런칭일 기준으로 되돌리기</button>
                  </>
                ) : (
                  <span className="muted small">런칭일 기준 자동</span>
                )}
                {r.date !== r.was && <span className="muted small">원래 {md(r.was)}</span>}
              </div>
            ))}
          </div>
        )}

        {datesChanged && stepCount > 0 && (
          <fieldset className="choice-box">
            <legend>{f.launch !== product.launch ? '런칭일' : '입고일'}이 바뀌었어요. 부자재 일정 {stepCount}개는 어떻게 할까요?</legend>
            <label className="row gap8">
              <input type="radio" name="reschedule" checked={f.reschedule === 'arrivals'} onChange={() => set({ reschedule: 'arrivals' })} />
              <span>입고일만 다시 계산하고, 부자재 일정은 그대로 두기</span>
            </label>
            <label className="row gap8">
              <input type="radio" name="reschedule" checked={f.reschedule === 'shift'} onChange={() => set({ reschedule: 'shift' })} />
              <span>부자재 일정도 같이 옮기기 ({shiftDays >= 0 ? '뒤로' : '앞으로'} {Math.abs(shiftDays)}영업일)</span>
            </label>
          </fieldset>
        )}

        <div className="col gap8">
          <h3 className="card-title">부자재 · 업체</h3>
          {f.materials.map((m, i) => {
            const orig = m.id && product.materials.find((x) => x.id === m.id);
            const tplChanged = orig && m.templateId && m.templateId !== orig.templateId;
            const cur = templates.find((t) => t.id === m.templateId);
            const opts = templatesOf(m.kind).includes(cur) || !cur ? templatesOf(m.kind) : [cur, ...templatesOf(m.kind)];
            return (
            <div key={m.id || 'new' + i} className="mat-row">
              {m.id ? (
                <input className="input strong" value={m.kind} onChange={(e) => setMat(i, { kind: e.target.value })} aria-label="부자재 종류" />
              ) : (
                <select className="input strong" value={m.kind} aria-label="부자재 종류"
                  onChange={(e) => setMat(i, { kind: e.target.value, templateId: templatesOf(e.target.value)[0]?.id })}>
                  {kinds.map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
              )}
              <input className="input" list="edit-vendor-list" value={m.vendor} onChange={(e) => setMat(i, { vendor: e.target.value })} aria-label="업체" placeholder="업체 (없으면 비워도 돼요)" />
              <select className="input" value={m.templateId || ''} onChange={(e) => setMat(i, { templateId: e.target.value || undefined })} aria-label="필요 일정">
                {m.id && !templates.some((t) => t.id === orig.templateId) && <option value="">지금 일정 그대로 ({m.steps}개)</option>}
                {opts.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.steps.length ? `단계 ${t.steps.length}개` : '단계 없음'}</option>)}
              </select>
              <button type="button" className="btn icon" aria-label="이 부자재 빼기" onClick={() => set({ materials: f.materials.filter((_, j) => j !== i) })}>×</button>
              {m.id && (
                <span className={'mat-note small' + (tplChanged ? ' warn' : ' muted')}>
                  {tplChanged ? `저장하면 이 필요 일정으로 다시 계산돼요 (지금 일정 ${m.steps}개)` : `일정 ${m.steps}개 · 그대로 유지`}
                </span>
              )}
            </div>
            );
          })}
          <button
            type="button" className="btn dashed strong" style={{ alignSelf: 'flex-start' }}
            onClick={() => set({ materials: [...f.materials, { kind: kinds[0], vendor: '', templateId: templatesOf(kinds[0])[0]?.id }] })}
          >+ 부자재 추가</button>
          {removed.length > 0 && (
            <div className="danger-box">
              {removed.map((m) => m.name).join(', ')}를 빼면 그 일정 {removed.reduce((n, m) => n + m.steps.length, 0)}개도 달력에서 사라져요.
            </div>
          )}
        </div>
        </div>
      </div>
      <div className="modal-foot">
        <div className="grow" />
        <button className="btn" onClick={onClose}>취소</button>
        <button className="btn primary" disabled={!canSave} onClick={() => onSave(f)}>저장</button>
      </div>
    </Modal>
  );
}
