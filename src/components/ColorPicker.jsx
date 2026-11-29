import { PRODUCT_COLORS, isCustomColor } from '../data/constants.js';

// 제품 색: 정해진 색 + 맨 끝 [+] 동그라미로 원하는 색 직접 고르기
export default function ColorPicker({ value, onChange }) {
  const custom = isCustomColor(value) ? value : null;
  return (
    <div className="row gap8 wrap color-picker">
      {PRODUCT_COLORS.map((c) => (
        <button
          key={c.id} type="button" aria-label={c.label} title={c.label} aria-pressed={value === c.id}
          className={'swatch' + (value === c.id ? ' on' : '')} style={{ background: c.dot }}
          onClick={() => onChange(c.id)}
        />
      ))}
      {custom && (
        <button type="button" aria-label="직접 고른 색" title="직접 고른 색" aria-pressed="true" className="swatch on" style={{ background: custom }} />
      )}
      <label className="swatch swatch-add" title="색 직접 고르기">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        <input type="color" aria-label="색 직접 고르기" value={custom || '#888888'} onChange={(e) => onChange(e.target.value.toLowerCase())} />
      </label>
    </div>
  );
}
