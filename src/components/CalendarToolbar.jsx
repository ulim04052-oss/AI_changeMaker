import { KINDS, KIND_ORDER, colorOf } from '../data/constants.js';

export default function CalendarToolbar({ scope, setScope, vendor, setVendor, vendorOptions, products, center, right, hiddenKinds, onToggleKind, onShowAllKinds, onEditKinds, hiddenProducts, onToggleProduct, onShowAllProducts }) {
  const one = scope === 'one';
  const anyHidden = KIND_ORDER.some((k) => hiddenKinds.has(k));
  return (
    <>
      <div className="toolbar">
        <div className="toolbar-left">
        <div className="segmented" role="group" aria-label="보기 범위">
          <button className={one ? 'on' : ''} aria-pressed={one} onClick={() => setScope('one')}>이 제품만</button>
          <button className={!one ? 'on' : ''} aria-pressed={!one} onClick={() => setScope('all')}>전체 제품</button>
        </div>
        <label className="vendor-select">
          <span>업체:</span>
          <select value={vendor} onChange={(e) => setVendor(e.target.value)}>
            <option value="전체">전체</option>
            {vendorOptions.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </label>
        </div>
        <div className="toolbar-center">{center}</div>
        <div className="toolbar-right">{right}</div>
      </div>
      {!one && products.length > 0 && (
        <div className="legend" role="group" aria-label="제품 골라 보기">
          {products.map((p) => {
            const c = colorOf(p.color);
            const on = !hiddenProducts.has(p.id);
            return (
              <button
                key={p.id} type="button" aria-pressed={on} title={on ? '누르면 숨겨요' : '누르면 보여요'}
                className={'legend-item legend-toggle' + (on ? '' : ' off')}
                style={{ background: c.tint, color: c.ink }}
                onClick={() => onToggleProduct(p.id)}
              >
                <Check on={on} />
                <span className="dot sm" style={{ background: c.dot }} />{p.name}
              </button>
            );
          })}
          <span className="grow" />
          {products.some((p) => hiddenProducts.has(p.id)) && <button type="button" className="btn sm" onClick={onShowAllProducts}>모두 보기</button>}
        </div>
      )}
      <div className="legend" role="group" aria-label="작업 유형 골라 보기">
        {KIND_ORDER.map((k) => {
          const c = KINDS[k];
          const on = !hiddenKinds.has(k);
          return (
            <button
              key={k} type="button" aria-pressed={on} title={on ? '누르면 숨겨요' : '누르면 보여요'}
              className={'legend-item legend-toggle' + (on ? '' : ' off')}
              style={one ? { background: c.tint, color: c.ink } : { background: '#F3F3F0', color: 'var(--ink-2)' }}
              onClick={() => onToggleKind(k)}
            >
              <Check on={on} />
              <span className="dot sm" style={{ background: c.dot }} />{c.name}
            </button>
          );
        })}
        <span className="grow" />
        {anyHidden && <button type="button" className="btn sm" onClick={onShowAllKinds}>모두 보기</button>}
        {onEditKinds && <button type="button" className="btn sm" onClick={onEditKinds}>유형 편집</button>}
      </div>
    </>
  );
}

function Check({ on }) {
  return (
    <span className="check" aria-hidden="true">{on && <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg>}</span>
  );
}
