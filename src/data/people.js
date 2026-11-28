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
