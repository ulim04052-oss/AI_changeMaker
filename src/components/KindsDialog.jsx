import { useState } from 'react';
import Modal from './Modal.jsx';
import { KIND_PALETTE } from '../data/constants.js';

// 작업 유형(카테고리) 관리: 이름·색 바꾸기, 새로 추가, 지우기
export default function KindsDialog({ kinds, usage, onClose, onSave }) {
  const [list, setList] = useState(() => kinds.map((k) => ({ ...k })));
  const [asking, setAsking] = useState(null);
  const setRow = (id, patch) => setList((l) => l.map((k) => (k.id === id ? { ...k, ...patch } : k)));
  const add = () => {
    const used = new Set(list.map((k) => k.dot));
    const color = KIND_PALETTE.find((c) => !used.has(c.dot)) || KIND_PALETTE[list.length % KIND_PALETTE.length];
    setList((l) => [...l, { id: 'k' + Date.now().toString(36), name: '', ...color }]);
  };
  const canSave = list.length > 0 && list.every((k) => k.name.trim());

  return (
    <Modal title="작업 유형 관리" hint="달력 칩 색과 범례에 쓰여요" onClose={onClose} width={620}>
      <div className="modal-body col gap8">
        {list.map((k) => (
          <div key={k.id} className="tpl-row kind-row">
            <button type="button" className="memo-delete" aria-label={`${k.name || '새 유형'} 지우기`} title="지우기" onClick={() => setAsking(k.id)}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
            <span className="legend-item kind-sample" style={{ background: k.tint, color: k.ink }}>
              <span className="dot sm" style={{ background: k.dot }} />{k.name || '이름'}
            </span>
            <input className="input sm grow" value={k.name} onChange={(e) => setRow(k.id, { name: e.target.value })} placeholder="유형 이름" aria-label="유형 이름" />
            <div className="row gap6 kind-colors">
              {KIND_PALETTE.map((c) => (
                <button
                  key={c.dot} type="button" aria-label="색 고르기" aria-pressed={k.dot === c.dot}
                  className={'swatch sm' + (k.dot === c.dot ? ' on' : '')} style={{ background: c.dot }}
                  onClick={() => setRow(k.id, c)}
                />
              ))}
            </div>
            {usage[k.id] ? <span className="muted small kind-use">일정 {usage[k.id]}개</span> : null}
            {asking === k.id && (
              <div className="ask-inline">
                <span>지울까요?{usage[k.id] ? ` 이 유형 일정 ${usage[k.id]}개는 '미분류'(회색)로 바뀌어요.` : ''}</span>
                <div className="row gap6">
                  <button className="btn sm danger" onClick={() => { setList((l) => l.filter((x) => x.id !== k.id)); setAsking(null); }}>지우기</button>
                  <button className="btn sm" onClick={() => setAsking(null)}>취소</button>
                </div>
              </div>
            )}
          </div>
        ))}
        <button type="button" className="btn dashed strong" style={{ alignSelf: 'flex-start' }} onClick={add}>+ 새 유형 추가</button>
      </div>
      <div className="modal-foot">
        <span className="grow muted small">미분류 일정은 칩을 눌러 작업 유형을 다시 고를 수 있어요.</span>
        <button className="btn" onClick={onClose}>취소</button>
        <button className="btn primary" disabled={!canSave} onClick={() => onSave(list.map((k) => ({ ...k, name: k.name.trim() })))}>저장</button>
      </div>
    </Modal>
  );
}
