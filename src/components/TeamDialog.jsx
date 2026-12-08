import { useState } from 'react';
import Modal from './Modal.jsx';
import { ROLES, roleOf } from '../data/people.js';

// 팀원 관리: 시트 '사용자' 탭의 이름 · 팀 · 이메일을 여기서 고쳐요.
export default function TeamDialog({ users, meEmail, isAdmin, onClose, onSave }) {
  const [list, setList] = useState(() => users.map((u, i) => ({ ...u, role: roleOf(u), key: 'u' + i })).sort((a, b) => (b.role === '대기') - (a.role === '대기')));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (key, patch) => setList((l) => l.map((u) => (u.key === key ? { ...u, ...patch } : u)));
  const lastTeam = list.length ? list[list.length - 1].team : '';
  const isMe = (u) => meEmail && u.email.trim().toLowerCase() === meEmail.toLowerCase();
  const names = list.map((u) => u.name.trim()).filter(Boolean);
  const dup = names.find((n, i) => names.indexOf(n) !== i);
  const canSave = !busy && !dup && list.every((u) => u.name.trim() || (!u.team.trim() && !u.email.trim()));

  const save = async () => {
    setBusy(true); setErr('');
    try {
      await onSave(list.filter((u) => u.name.trim()).map(({ name, team, email, role }) => ({ name: name.trim(), team: team.trim(), email: email.trim(), role, admin: role === '관리자', viewer: role === '보기', pending: role === '대기' })));
    } catch (e) { setErr(e.message || String(e)); setBusy(false); }
  };

  return (
    <Modal title="팀원 관리" hint="시트의 '사용자' 탭에 저장돼요" onClose={onClose} width={760}>
      <div className="modal-body col gap8">
        <div className="team-grid head"><span>이름</span><span>팀</span><span>회사 이메일 (없으면 비워도 돼요)</span><span title="보기: 보기만 · 편집: 내가 담당인 제품 수정 · 관리자: 모든 팀 보기·수정">권한</span><span /></div>
        {list.some((u) => u.role === '대기') && (
          <div className="note-box">
            <b>승인 기다리는 사람 {list.filter((u) => u.role === '대기').length}명</b> · 팀이 맞는지 보고 [승인]을 누른 뒤 <b>저장</b>하세요. 지우려면 권한을 다른 걸로 바꾼 뒤 × 를 눌러요.
          </div>
        )}
        {list.map((u) => (
          <div key={u.key} className={'team-grid' + (u.role === '대기' ? ' pending-row' : '')}>
            <input className="input sm" value={u.name} onChange={(e) => set(u.key, { name: e.target.value })} placeholder="이름" aria-label="이름" />
            <input className="input sm" value={u.team} onChange={(e) => set(u.key, { team: e.target.value })} placeholder="팀" aria-label="팀" list="team-names" />
            <input className="input sm" value={u.email} onChange={(e) => set(u.key, { email: e.target.value })} placeholder="name@clio.co.kr" aria-label="이메일" disabled={isMe(u)} title={isMe(u) ? '지금 로그인한 내 계정이에요' : ''} />
            <select className="input sm" value={u.role} disabled={!isAdmin || isMe(u)} onChange={(e) => set(u.key, { role: e.target.value })}
              aria-label={`${u.name || '팀원'} 권한`} title={isMe(u) ? '내 권한은 내가 바꿀 수 없어요' : ''}>
              {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            {u.role === '대기' && isAdmin ? <button type="button" className="btn sm primary" title="편집 권한으로 승인해요" onClick={() => set(u.key, { role: '편집' })}>승인</button> : isMe(u) ? <span className="tag">나</span> : (
              <button type="button" className="btn icon" aria-label={`${u.name || '팀원'} 빼기`} onClick={() => setList((l) => l.filter((x) => x.key !== u.key))}>×</button>
            )}
          </div>
        ))}
        <datalist id="team-names">{[...new Set(list.map((u) => u.team).filter(Boolean))].map((t) => <option key={t} value={t} />)}</datalist>
        <button type="button" className="btn dashed strong" style={{ alignSelf: 'flex-start' }}
          onClick={() => setList((l) => [...l, { key: 'n' + Date.now(), name: '', team: lastTeam, email: '', role: '편집' }])}>+ 팀원 추가</button>
        {dup && <div className="danger-box">'{dup}' 이름이 두 번 있어요. 담당자 칸은 이름으로 연결돼서 이름이 겹치면 안 돼요.</div>}
        {err && <div className="danger-box">{err}</div>}
        <div className="note-box">
          회사 계정으로 처음 들어온 사람은 회사 주소록의 부서로 <b>자동 등록</b>되고, 부서를 못 찾으면 <b>대기</b>로 들어와요. 각자 <b>자기 팀 제품만</b> 보이고, 다른 팀 제품은 아예 안 보여요.
          권한 · <b>보기</b>: 우리 팀 제품을 보기만 / <b>편집</b>: 내가 담당인 제품을 고칠 수 있어요 / <b>관리자</b>: 모든 팀 제품을 보고 고치고, 팀원을 관리해요.
        </div>
      </div>
      <div className="modal-foot">
        <span className="grow muted small">팀원 {list.filter((u) => u.name.trim()).length}명</span>
        <button className="btn" onClick={onClose}>취소</button>
        <button className="btn primary" disabled={!canSave} onClick={save}>{busy ? '저장 중…' : '저장'}</button>
      </div>
    </Modal>
  );
}
