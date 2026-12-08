// 담당자(이름) ↔ 회사 구글 계정(이메일) 연결
// 담당자 칸에는 이름을 쉼표로 여러 명 적어요. 시트 '사용자' 탭의 이름과 같으면 그 계정과 연결돼요.
export const ownersOf = (p) => (p.owner || '').split(/[,/]/).map((s) => s.trim()).filter(Boolean);
export const joinOwners = (names) => names.join(', ');

export const findMe = (users, email) =>
  (email && users.find((u) => u.email.toLowerCase() === email.toLowerCase())) || null;

export function myProducts(products, me) {
  if (!me) return [];
  return products.filter((p) => ownersOf(p).includes(me.name));
}

export function teamProducts(products, users, me) {
  if (!me) return products;
  const names = users.filter((u) => u.team && u.team === me.team).map((u) => u.name);
  if (!names.includes(me.name)) names.push(me.name);
  return products.filter((p) => ownersOf(p).some((n) => names.includes(n)));
}

// 제품명 [ ] 안의 글자 = 브랜드 (없으면 '')
export const brandOf = (p) => {
  const m = /\[([^\]]+)\]/.exec(p.name || '');
  return m ? m[1].trim() : '';
};

// 같은 팀 사람들 (나 포함). 내 정보가 없으면 등록된 모든 사람
export function teamMembers(users, me) {
  if (!me) return users;
  const list = users.filter((u) => u.team && u.team === me.team);
  return list.some((u) => u.name === me.name) ? list : [me, ...list];
}

// 권한 이름 (시트 '사용자' 탭 '권한' 칸): 보기 / 편집 / 관리자
export const ROLES = ['대기', '보기', '편집', '관리자'];
export const roleOf = (u) => (u?.admin ? '관리자' : u?.viewer ? '보기' : u?.pending ? '대기' : u?.role || '편집');
// 새 제품 · 필요 일정 · 작업 유형처럼 "제품 하나"가 아닌 걸 고칠 수 있는지 (보기 권한만 빼고 모두)
export const canEditShared = (me) => !me?.viewer;

// 고칠 수 있는 제품인지: 담당자에 내 이름이 있거나, 내가 관리자이거나, 담당자가 아직 없을 때
// (관리자 = 웹앱을 배포한 사람 + 시트 '사용자' 탭 '권한' 칸에 '관리자'라고 적힌 사람)
export function canEditProduct(p, me) {
  if (!p) return false;
  if (me?.viewer) return false; // '보기' 권한은 아무것도 못 고쳐요
  const owners = ownersOf(p);
  if (owners.length === 0) return true;
  if (!me) return false;
  return !!me.admin || owners.includes(me.name);
}
