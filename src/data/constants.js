// 색과 이름표 같은 "고정 값"을 한 곳에 모아 둬요.

// 작업 유형(카테고리) 색 ("이 제품만" 볼 때 칩 색)
// 목록은 설정 › 작업 유형 관리에서 바꿀 수 있고, 구글 시트 설정 탭에 저장돼요.
// 고를 수 있는 색 (채도 낮은 톤)
export const KIND_PALETTE = [
  { dot: '#C2577F', tint: '#F7E6EC', ink: '#6E2440' },
  { dot: '#5B83C4', tint: '#E4ECF7', ink: '#26406B' },
  { dot: '#B8932A', tint: '#F6EFD6', ink: '#5C4610' },
  { dot: '#C97A4A', tint: '#F6E8DE', ink: '#683414' },
  { dot: '#3D4A7A', tint: '#E3E5EE', ink: '#262F55' },
  { dot: '#4E8A5F', tint: '#E4EFE7', ink: '#24452E' },
  { dot: '#7E6BB0', tint: '#ECE8F4', ink: '#3F3266' },
  { dot: '#3F8A9A', tint: '#E1EEF1', ink: '#1F4952' },
];
export const DEFAULT_KINDS = [
  { id: 'meet', name: '보고/회의', ...KIND_PALETTE[0] },
  { id: 'sample', name: '샘플 요청', ...KIND_PALETTE[1] },
  { id: 'ct', name: 'CT', ...KIND_PALETTE[2] },
  { id: 'data', name: '데이터 아웃/입고', ...KIND_PALETTE[3] },
];
const LAUNCH_KIND = { name: '런칭', dot: '#1F1F1F', tint: '#EFEFEC', ink: '#1F1F1F' };
export const UNKNOWN_KIND = { name: '미분류', dot: '#9A9A94', tint: '#EFEFEC', ink: '#3F3F3B' };

// KINDS[id] → { name, dot, tint, ink }. 지워진 유형이면 '미분류'(회색)로 보여요.
const registry = {};
export const KINDS = new Proxy(registry, {
  get: (t, k) => (k in t ? t[k] : typeof k === 'string' ? UNKNOWN_KIND : undefined),
});
// 범례·선택 목록에 보이는 순서 (런칭은 사람이 고르는 유형이 아님)
export const KIND_ORDER = [];
export function setKinds(list) {
  Object.keys(registry).forEach((k) => delete registry[k]);
  registry.launch = LAUNCH_KIND;
  (list || DEFAULT_KINDS).forEach((k) => { registry[k.id] = { name: k.name, dot: k.dot, tint: k.tint, ink: k.ink }; });
  KIND_ORDER.splice(0, KIND_ORDER.length, ...(list || DEFAULT_KINDS).map((k) => k.id));
}
setKinds(DEFAULT_KINDS);

// 제품 대표색 ("전체 제품" 볼 때 칩 색). 채도 낮은 톤.
export const PRODUCT_COLORS = [
  { id: 'green', label: '초록', dot: '#4E8A5F', tint: '#E4EFE7', ink: '#24452E' },
  { id: 'purple', label: '보라', dot: '#7E6BB0', tint: '#ECE8F4', ink: '#3F3266' },
  { id: 'teal', label: '청록', dot: '#3F8A9A', tint: '#E1EEF1', ink: '#1F4952' },
  { id: 'brown', label: '갈색', dot: '#B0705A', tint: '#F4E9E4', ink: '#5A3123' },
  { id: 'olive', label: '올리브', dot: '#8A7B3E', tint: '#F0EDDF', ink: '#463D18' },
  { id: 'gray', label: '회색', dot: '#6B7280', tint: '#ECEDEF', ink: '#2F333A' },
  { id: 'rose', label: '로즈', dot: '#C2577F', tint: '#F7E6EC', ink: '#6E2440' },
  { id: 'blue', label: '파랑', dot: '#5B83C4', tint: '#E4ECF7', ink: '#26406B' },
  { id: 'mustard', label: '머스터드', dot: '#C49A2E', tint: '#F7EFD9', ink: '#5E4710' },
  { id: 'coral', label: '코랄', dot: '#D9785F', tint: '#F9E8E2', ink: '#6B2E1E' },
  { id: 'navy', label: '남색', dot: '#3E4F86', tint: '#E3E6F1', ink: '#1E2747' },
  { id: 'mint', label: '민트', dot: '#4FA88A', tint: '#E2F3EC', ink: '#1F5141' },
  { id: 'plum', label: '자두', dot: '#8E4E7E', tint: '#F1E5EE', ink: '#46213D' },
  { id: 'sand', label: '모래', dot: '#A8916C', tint: '#F2EDE4', ink: '#4F4129' },
];

// 직접 고른 색('#a1b2c3')에서 연한 바탕색 · 진한 글자색을 만들어요
const mix = (hex, to, t) => {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (to - v) * t));
  return '#' + ch.map((v) => v.toString(16).padStart(2, '0')).join('');
};
export const isCustomColor = (id) => typeof id === 'string' && /^#[0-9a-fA-F]{6}$/.test(id);
export const colorOf = (id) => {
  if (isCustomColor(id)) return { id, label: '직접 고른 색', dot: id, tint: mix(id, 255, 0.86), ink: mix(id, 0, 0.55) };
  return PRODUCT_COLORS.find((c) => c.id === id) || PRODUCT_COLORS[0];
};

export const UNITS = ['영업일', '주', '달'];
export const MATERIAL_KINDS = ['튜브', '라벨', '단상자'];
export const CHANNELS = ['올리브영', '자사몰', '쿠팡', '무신사'];
export const PRODUCT_TYPES = ['튜브형 핸드크림', '세니타이저'];

// 한국 공휴일 (대체공휴일 포함). 예시용 목록이라 실제 서비스 전에 한 번 더 확인해요.
export const HOLIDAYS = {
  '2026-01-01': '신정',
  '2026-02-16': '설날', '2026-02-17': '설날', '2026-02-18': '설날',
  '2026-03-01': '삼일절', '2026-03-02': '대체공휴일',
  '2026-05-05': '어린이날', '2026-05-24': '부처님오신날', '2026-05-25': '대체공휴일',
  '2026-06-03': '지방선거', '2026-06-06': '현충일',
  '2026-08-15': '광복절', '2026-08-17': '대체공휴일',
  '2026-09-24': '추석', '2026-09-25': '추석', '2026-09-26': '추석',
  '2026-10-03': '개천절', '2026-10-05': '대체공휴일', '2026-10-09': '한글날',
  '2026-12-25': '성탄절',
  '2027-01-01': '신정',
  '2027-02-06': '설날', '2027-02-07': '설날', '2027-02-08': '설날', '2027-02-09': '대체공휴일',
  '2027-03-01': '삼일절',
  '2027-05-05': '어린이날', '2027-05-13': '부처님오신날',
  '2027-06-06': '현충일',
  '2027-08-15': '광복절', '2027-08-16': '대체공휴일',
  '2027-09-14': '추석', '2027-09-15': '추석', '2027-09-16': '추석',
  '2027-10-03': '개천절', '2027-10-04': '대체공휴일',
  '2027-10-09': '한글날', '2027-10-11': '대체공휴일',
  '2027-12-25': '성탄절', '2027-12-27': '대체공휴일',
};

// 제품 정보 수정에서 날짜를 직접 고르는 회의 (부자재와 상관없이 제품 전체 일정)
export const MEETINGS = ['컨셉회의', '개발회의'];

// 브랜드: 제품명 맨 앞 [ ] 안의 글자로 알아봐요. 예) [타입넘버] 핸드크림 40ml
export const BRANDS = ['더마토리', '힐링버드', '타입넘버'];

// 대시보드 왼쪽 아래 '사용 가이드 영상' 버튼이 여는 주소 (구글 드라이브 공유 링크)
// 영상을 바꾸면 이 주소만 고치면 돼요.
export const GUIDE_VIDEO_URL = 'https://drive.google.com/file/d/1GqRNih2gzHyKfyyVcth3iq4SrRcmtWF1/view';
