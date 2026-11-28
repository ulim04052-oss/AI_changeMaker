import { useState } from 'react';
import { joinOwners } from '../data/people.js';

// 담당자 여러 명 고르기. 목록은 시트 '사용자' 탭의 팀원이에요 (목록에 없는 이름도 적을 수 있어요).
export default function OwnerPicker({ value, users, onChange }) {
  const names = value.split(/[,/]/).map((s) => s.trim()).filter(Boolean);
  const [text, setText] = useState('');
  const known = new Set(users.map((u) => u.name));
  const add = (n) => {
    const t = (n ?? text).trim();
    if (t && !names.includes(t)) onChange(joinOwners([...names, t]));
    setText('');
  };
  const options = users.filter((u) => !names.includes(u.name));
  return (
    <div className="row wrap gap6">
      {names.map((n) => (
        <span key={n} className={'pill type-pill on' + (known.has(n) ? '' : ' unknown')} title={known.has(n) ? '회사 계정과 연결됨' : "'사용자' 탭에 없는 이름이에요"}>
          <span className="type-name">{n}</span>
          <button type="button" className="type-x" aria-label={`${n} 빼기`} onClick={() => onChange(joinOwners(names.filter((x) => x !== n)))}>
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </span>
      ))}
      {options.length > 0 && (
        <select className="input sm" value="" onChange={(e) => e.target.value && add(e.target.value)} aria-label="담당자 추가">
          <option value="">+ 팀원에서 추가</option>
          {options.map((u) => <option key={u.email || u.name} value={u.name}>{u.name}{u.team ? ` · ${u.team}` : ''}</option>)}
        </select>
      )}
      <input
        className="input sm owner-text" value={text} placeholder="이름 직접 적기" aria-label="담당자 이름 직접 적기"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
        onBlur={() => text.trim() && add()}
      />
    </div>
  );
}
