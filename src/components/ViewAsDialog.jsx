import Modal from './Modal.jsx';
import { roleOf } from '../data/people.js';

// 관리자 전용: 팀원을 골라 "그 사람이 들어왔을 때 보이는 화면"을 미리 봐요. 저장은 안 돼요.
export default function ViewAsDialog({ users, onClose, onPick }) {
  const teams = [...new Set(users.map((u) => u.team || '팀 미정'))];
  return (
    <Modal title="다른 사람 화면으로 보기" hint="그 사람이 들어왔을 때와 똑같이 보여요" onClose={onClose} width={520}>
      <div className="modal-body col gap8">
        {users.length === 0 && <div className="muted">이메일이 적힌 다른 팀원이 없어요. 팀원 관리에서 먼저 등록해 주세요.</div>}
        {teams.map((t) => (
          <div key={t} className="col gap6">
            <div className="muted small strong">{t}</div>
            {users.filter((u) => (u.team || '팀 미정') === t).map((u) => (
              <button key={u.email} className="menu-item row view-as-row" onClick={() => onPick(u)}>
                <span className="grow strong">{u.name}</span>
                <span className="role-pill">{roleOf(u)}</span>
                <span className="muted small">{u.email}</span>
              </button>
            ))}
          </div>
        ))}
        <div className="note-box">보는 동안에는 무엇을 눌러도 <b>저장되지 않아요.</b> 위쪽 [내 화면으로 돌아가기]를 누르면 끝나요.</div>
      </div>
    </Modal>
  );
}

export function ViewAsBanner({ who, onExit }) {
  return (
    <div className="view-as-banner" role="status">
      <span>👀 <b>{who.name}</b>님 화면으로 보는 중이에요 · 여기서 바꾼 건 저장되지 않아요</span>
      <button className="btn sm" onClick={onExit}>내 화면으로 돌아가기</button>
    </div>
  );
}
