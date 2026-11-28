import { useState } from 'react';
import Modal from './Modal.jsx';

// 팀원 관리: 시트 '사용자' 탭의 이름 · 팀 · 이메일을 여기서 고쳐요.
export default function TeamDialog({ users, meEmail, isAdmin, onClose, onSave }) {
  const [list, setList] = useState(() => users.map((u, i) => ({ ...u, key: 'u' + i })));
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
      await onSave(list.filter((u) => u.name.trim()).map(({ name, team, email, admin }) => ({ name: name.trim(), team: team.trim(), email: email.trim(), admin: !!admin })));
    } catch (e) { setErr(e.message || String(e)); setBusy(false); }
  };

  return (
    <Modal title="팀원 관리" hint="시트의 '사용자' 탭에 저장돼요" onClose={onClose} width={760}>
      <div className="modal-body col gap8">
        <div className="team-grid head"><span>이름</span><span>팀</span><span>회사 이메일 (없으면 비워도 돼요)</span><span title="관리자는 모든 제품을 고칠 수 있어요">관리자</span><span /></div>
        {list.map((u) => (
          <div key={u.key} className="team-grid">
            <input className="input sm" value={u.name} onChange={(e) => set(u.key, { name: e.target.value })} placeholder="이름" aria-label="이름" />
            <input className="input sm" value={u.team} onChange={(e) => set(u.key, { team: e.target.value })} placeholder="팀" aria-label="팀" list="team-names" />
            <input className="input sm" value={u.email} onChange={(e) => set(u.key, { email: e.target.value })} placeholder="name@clio.co.kr" aria-label="이메일" disabled={isMe(u)} title={isMe(u) ? '지금 로그인한 내 계정이에요' : ''} />
            <label className="team-admin" title={isAdmin ? '관리자는 모든 제품을 고칠 수 있어요' : '관리자만 바꿀 수 있어요'}>
              <input type="checkbox" checked={!!u.admin} disabled={!isAdmin || isMe(u)} onChange={(e) => set(u.key, { admin: e.target.checked })} aria-label={`${u.name || '팀원'} 관리자`} />
            </label>
            {isMe(u) ? <span className="tag">나</span> : (
              <button type="button" className="btn icon" aria-label={`${u.name || '팀원'} 빼기`} onClick={() => setList((l) => l.filter((x) => x.key !== u.key))}>×</button>
            )}
          </div>
        ))}
        <datalist id="team-names">{[...new Set(list.map((u) => u.team).filter(Boolean))].map((t) => <option key={t} value={t} />)}</datalist>
        <button type="button" className="btn dashed strong" style={{ alignSelf: 'flex-start' }}
          onClick={() => setList((l) => [...l, { key: 'n' + Date.now(), name: '', team: lastTeam, email: '' }])}>+ 팀원 추가</button>
        {dup && <div className="danger-box">'{dup}' 이름이 두 번 있어요. 담당자 칸은 이름으로 연결돼서 이름이 겹치면 안 돼요.</div>}
        {err && <div className="danger-box">{err}</div>}
        <div className="note-box">
          제품의 담당자 칸에 여기 이름을 넣으면, 같은 팀 사람에게 '팀의 제품 일정'으로 보여요.
          이메일을 적어 두면 그 사람이 회사 계정으로 들어왔을 때 자동으로 알아봐요.
          각자 회사 계정으로 들어오면 <b>자기가 담당인 제품만</b> 고칠 수 있고, 다른 사람 제품은 보기만 돼요. 관리자는 모든 제품을 고칠 수 있어요.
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
