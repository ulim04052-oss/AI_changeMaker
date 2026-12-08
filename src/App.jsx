import { useEffect, useMemo, useRef, useState } from 'react';
import { loadAll, saveAll, exportBackup, parseBackup, storageMode, onSaveStatus, hasRemoteChanges, retrySave } from './storage/storage.js';
import { allEvents, findEvent } from './data/selectors.js';
import {
  addWorkdays, arrivals, isOffDay, md, parse, prevWorkday, stepsFromTemplate, todayIso, workdayDiff,
} from './engine/dates.js';
import Header from './components/Header.jsx';
import ProductSidebar from './components/ProductSidebar.jsx';
import TaskDetail from './components/TaskDetail.jsx';
import CalendarToolbar from './components/CalendarToolbar.jsx';
import MonthCalendar from './components/MonthCalendar.jsx';
import ListView from './components/ListView.jsx';
import MonthNav from './components/MonthNav.jsx';
import Notices from './components/Notices.jsx';
import EmptyState from './components/EmptyState.jsx';
import NewProductDialog from './components/NewProductDialog.jsx';
import ProductEditDialog from './components/ProductEditDialog.jsx';
import TemplateEditorDialog from './components/TemplateEditorDialog.jsx';
import TemplateListDialog from './components/TemplateListDialog.jsx';
import ImportConfirmDialog from './components/ImportConfirmDialog.jsx';
import ApplyTemplateDialog from './components/ApplyTemplateDialog.jsx';
import { applyCandidates, freshSteps, recomputeMaterial } from './engine/applyTemplate.js';
import { PRODUCT_TYPES, setKinds } from './data/constants.js';
import KindsDialog from './components/KindsDialog.jsx';
import Dashboard from './components/Dashboard.jsx';
import { findMe, canEditProduct, canEditShared, myProducts } from './data/people.js';
import { registerUser, saveUsers, requestJoin } from './storage/storage.js';
import TeamDialog from './components/TeamDialog.jsx';
import ViewAsDialog, { ViewAsBanner } from './components/ViewAsDialog.jsx';

const uid = (p) => p + Math.random().toString(36).slice(2, 8);
const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);

// 처음에 저장소에서 데이터를 불러온 뒤 달력을 그려요.
export default function App() {
  const [loaded, setLoaded] = useState(null); // { data, key }
  const [error, setError] = useState(null);
  const [saveStatus, setSaveStatus] = useState({ state: 'demo' });
  // 'dashboard' = 첫 화면, 'calendar' = 큰 달력 (다시 불러와도 보던 화면 유지)
  const [page, setPage] = useState('dashboard');
  // 관리자 "다른 사람으로 보기": { email, name } 이면 그 사람 화면으로 보여요 (저장 안 됨)
  const [viewAs, setViewAs] = useState(null);

  const load = (note, as = null) => {
    setError(null);
    loadAll(as?.email)
      .then((data) => setLoaded((x) => ({ data, key: (x?.key || 0) + 1, note })))
      .catch((e) => setError(e.message || String(e)));
  };
  useEffect(() => { load(); return onSaveStatus(setSaveStatus); }, []);

  // 다른 창에 갔다 돌아오면, 그사이 팀원이 바꾼 게 있는지 확인
  useEffect(() => {
    if (storageMode() !== 'sheet') return undefined;
    const onFocus = () => hasRemoteChanges().then((changed) => changed && load('팀원이 바꾼 내용을 불러왔어요.')).catch(() => {});
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  if (error) {
    return (
      <div className="loading">
        <b>불러오지 못했어요</b>
        <span className="muted">{error}</span>
        <button className="btn primary" onClick={() => load()}>다시 시도</button>
      </div>
    );
  }
  if (!loaded) return <div className="loading"><span className="muted">구글 시트에서 불러오는 중…</span></div>;
  const startViewAs = (u) => { setViewAs(u); setLoaded(null); setPage('dashboard'); load(`${u.name}님 화면으로 보고 있어요.`, u); };
  const exitViewAs = () => { setViewAs(null); setLoaded(null); load('내 화면으로 돌아왔어요.'); };
  if (loaded.data.notRegistered) {
    return (
      <>
        {viewAs && <ViewAsBanner who={viewAs} onExit={exitViewAs} />}
        <NotRegistered info={loaded.data} onRetry={() => load(null, viewAs)} preview={!!viewAs} />
      </>
    );
  }
  return (
    <CalendarApp
      key={loaded.key}
      initialData={loaded.data}
      initialNote={loaded.note}
      saveStatus={saveStatus}
      page={page}
      setPage={setPage}
      onReload={() => load('최신 내용을 다시 불러왔어요.', viewAs)}
      viewAs={viewAs}
      onViewAs={startViewAs}
      onExitViewAs={exitViewAs}
    />
  );
}

function CalendarApp({ initialData, initialNote, saveStatus, page, setPage, onReload, viewAs, onViewAs, onExitViewAs }) {
  const [data, setData] = useState(initialData);
  setKinds(data.kinds); // 작업 유형 목록(이름·색)을 화면 전체에 반영
  const [hiddenKinds, setHiddenKinds] = useState(() => new Set()); // 달력에서 숨긴 작업 유형
  const [hiddenProducts, setHiddenProducts] = useState(() => new Set()); // '전체 제품'에서 숨긴 제품
  // 달력에 올릴 제품: 내 제품 / 팀원 제품 켜고 끄기. 내 제품이 하나도 없으면 처음엔 팀원 제품을 켜 둬요.
  const [show, setShow] = useState(() => {
    const mine = myProducts(data.products, findMe(data.users || [], data.me) || data.meUser || null);
    return { mine: true, team: mine.length === 0 };
  });
  const [selectedId, setSelectedId] = useState(() => {
    const mine = myProducts(data.products, findMe(data.users || [], data.me) || data.meUser || null);
    return (mine[0] || data.products[0])?.id || null;
  });
  const [scope, setScope] = useState('one'); // 'one' = 이 제품만, 'all' = 전체 제품
  const [vendor, setVendor] = useState('전체');
  const [calMode, setCalMode] = useState('calendar'); // 'calendar' | 'list'
  // 미리보기는 예시 데이터가 있는 2026년 12월부터, 실제(구글 시트)는 이번 달부터
  const [view, setView] = useState(() => {
    if (storageMode() === 'demo') return { year: 2026, month: 11 };
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [detailId, setDetailId] = useState(null);
  const [banner, setBanner] = useState(null); // 노란 물어보기 / 빨간 경고
  const [toast, setToast] = useState(initialNote ? { text: initialNote } : null); // 검은 알림 (+ 되돌리기)
  const [backupHidden, setBackupHidden] = useState(false);
  const [dialog, setDialog] = useState(null); // { type, ... }
  const [settingsOpen, setSettingsOpen] = useState(false);

  // 데이터가 바뀌면 저장 (처음 불러온 그대로일 땐 저장 안 함)
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    saveAll(data);
  }, [data]);

  const products = data.products;
  const me = findMe(data.users || [], data.me) || data.meUser || null;
  const viewer = !!me?.viewer; // '보기' 권한: 보기만
  const admin = !!me?.admin;
  const sharedOk = canEditShared(me);
  const myIds = new Set(myProducts(products, me).map((p) => p.id));
  const isMine = (p) => myIds.has(p.id);
  const pool = products.filter((p) => (isMine(p) ? show.mine : show.team));
  const toggleShow = (k) => setShow((s) => {
    const next = { ...s, [k]: !s[k] };
    return next.mine || next.team ? next : s; // 둘 다 끄지는 못해요
  });
  // 켜 둔 제품(내 제품 / 팀원 제품) 안에서만 고르고, 없으면 비워 둬요
  const product = pool.find((p) => p.id === selectedId) || pool[0] || null;
  const detail = detailId ? findEvent(products, detailId) : null;
  // 다른 사람 제품은 보기만 (담당자 · 관리자만 고칠 수 있어요)
  const canEdit = (pid) => canEditProduct(products.find((p) => p.id === pid), me);
  const guard = (pid) => {
    if (canEdit(pid)) return true;
    showToast(viewer ? '보기 권한이라 고칠 수 없어요. 필요하면 관리자에게 편집 권한을 부탁해 주세요.' : '이 제품은 담당자만 고칠 수 있어요. 보기만 가능해요.');
    return false;
  };

  // Esc: 열린 창 → 설정 메뉴 → 작업 상세 순서로 닫기
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (dialog) setDialog(null);
      else if (settingsOpen) setSettingsOpen(false);
      else setDetailId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog, settingsOpen]);

  const visibleProducts = scope === 'one' ? (product ? [product] : []) : pool;
  const vendorOptions = useMemo(
    () => [...new Set(visibleProducts.flatMap((p) => p.materials.map((m) => m.vendor)))],
    [visibleProducts]
  );
  const events = useMemo(() => {
    const list = allEvents(visibleProducts).filter((e) => !hiddenKinds.has(e.kind) && (scope === 'one' || !hiddenProducts.has(e.productId)));
    return vendor === '전체' ? list : list.filter((e) => e.vendor === vendor);
  }, [visibleProducts, vendor, hiddenKinds, hiddenProducts, scope]);

  // ---------- 데이터 바꾸기 도우미 ----------
  const updateProduct = (pid, fn) =>
    setData((d) => ({ ...d, products: d.products.map((p) => (p.id === pid ? fn(p) : p)) }));

  const goToDate = (iso) => {
    const d = parse(iso);
    setView({ year: d.getFullYear(), month: d.getMonth() });
  };

  const openDetail = (ev) => {
    setSelectedId(ev.productId);
    setDetailId(ev.id);
    goToDate(ev.date);
  };

  const showToast = (text, undoData) => setToast({ text, undoData });

  // ---------- 일정 옮기기 ----------
  const askMove = (stepId, newDate) => {
    const ev = findEvent(products, stepId);
    if (!ev || newDate === ev.date) return;
    if (!guard(ev.productId)) return;
    if (isOffDay(newDate)) {
      setBanner({ type: 'offday', stepId, newDate, prev: prevWorkday(newDate) });
      return;
    }
    proposeMove(stepId, newDate);
  };

  const proposeMove = (stepId, newDate) => {
    const ev = findEvent(products, stepId);
    const p = products.find((x) => x.id === ev.productId);
    const mat = p.materials.find((m) => m.id === ev.materialId);
    const delta = workdayDiff(ev.date, newDate);
    const later = mat.steps
      .filter((s) => s.id !== stepId && s.date > ev.date)
      .sort((a, b) => (a.date < b.date ? -1 : 1))
      .map((s) => ({ id: s.id, name: s.name, from: s.date, to: addWorkdays(s.date, delta) }));
    if (later.length === 0) {
      applyMove(stepId, newDate, []);
      return;
    }
    setBanner({ type: 'push', stepId, from: ev.date, to: newDate, label: ev.label, matName: mat.name, later });
  };

  const applyMove = (stepId, newDate, later) => {
    const before = data;
    const ev = findEvent(products, stepId);
    const p = products.find((x) => x.id === ev.productId);
    const moves = [{ id: stepId, from: ev.date, to: newDate }, ...later];
    const byId = Object.fromEntries(moves.map((m) => [m.id, m]));
    const next = {
      ...p,
      materials: p.materials.map((m) => ({
        ...m,
        steps: m.steps.map((s) =>
          byId[s.id] ? { ...s, date: byId[s.id].to, changes: [...(s.changes || []), `${md(byId[s.id].from)} → ${md(byId[s.id].to)}`] } : s
        ),
      })),
    };
    updateProduct(p.id, () => next);
    setBanner(null);
    goToDate(newDate);
    showToast(
      later.length ? `${ev.matName} 일정 ${later.length + 1}개를 같이 밀었어요.` : `${ev.label} 날짜를 ${md(newDate)}로 옮겼어요.`,
      before
    );
    // 밀린 일정이 부자재 입고일을 넘으면 빨간 경고
    const late = next.materials.flatMap((m) => m.steps).filter((s) => s.date > next.materialArrival);
    if (late.length) {
      setBanner({ type: 'late', names: late.map((s) => s.name), arrival: next.materialArrival });
    }
  };

  const undo = () => {
    if (toast?.undoData) setData(toast.undoData);
    setToast(null);
    setBanner(null);
  };

  // ---------- 완료 체크 (시트 '일정' 탭의 '완료' 칸에 저장돼 모두에게 보여요) ----------
  const toggleDone = (stepId) => {
    const ev = findEvent(products, stepId);
    if (ev && !guard(ev.productId)) return;
    setData((d) => ({
      ...d,
      products: d.products.map((p) => ({
        ...p,
        materials: p.materials.map((m) => (m.steps.some((s) => s.id === stepId)
          ? { ...m, steps: m.steps.map((s) => (s.id === stepId ? { ...s, done: !s.done } : s)) }
          : m)),
      })),
    }));
  };

  // ---------- 메모 ----------
  const addMemo = (pid, text, stepId) =>
    guard(pid) && updateProduct(pid, (p) => ({ ...p, memos: [...p.memos, { id: uid('m'), text, stepId: stepId || null }] }));

  const editMemo = (pid, id, text) =>
    guard(pid) && updateProduct(pid, (p) => ({ ...p, memos: p.memos.map((m) => (m.id === id ? { ...m, text } : m)) }));
  const deleteMemo = (pid, id) => {
    if (!guard(pid)) return;
    const before = data;
    updateProduct(pid, (p) => ({ ...p, memos: p.memos.filter((m) => m.id !== id) }));
    showToast('메모를 지웠어요.', before);
  };

  // ---------- 새 제품 ----------
  const createProduct = (form) => {
    const arr = arrivals(form.launch, form.gaps);
    const fixed = { 런칭: form.launch, '완제품 입고': arr.finished, '부자재 입고': arr.material };
    const pid = uid('p');
    const materials = form.materials.map((row) => {
      const t = data.templates.find((x) => x.id === row.templateId);
      return {
        id: uid(pid + '-'), name: row.kind, vendor: row.vendor, templateId: t.id, templateName: t.name,
        steps: stepsFromTemplate(t, fixed).map((s) => ({
          id: uid('s'), name: s.name, kind: s.kind, date: s.date, rule: s.rule, changes: [],
        })),
      };
    });
    const p = {
      id: pid, team: me?.team || '', name: form.name, type: form.type, channel: form.channel.trim(), maker: form.maker.trim(), owner: form.owner.trim(), color: form.color, launch: form.launch,
      finishedArrival: arr.finished, materialArrival: arr.material, gaps: form.gaps, materials, memos: [],
    };
    setData((d) => ({
      ...d,
      products: [...d.products, p],
      vendors: [...new Set([...d.vendors, ...form.materials.map((m) => m.vendor)])],
    }));
    setSelectedId(pid);
    if (!(me?.name && p.owner.split(/[,/]/).map((x) => x.trim()).includes(me.name))) setShow((x) => ({ ...x, team: true }));
    setDetailId(null);
    setScope('one');
    setVendor('전체');
    const first = materials.flatMap((m) => m.steps).map((s) => s.date).sort()[0] || arr.material;
    goToDate(first);
    setDialog(null);
    showToast(`'${p.name}' 제품을 만들었어요. 일정 ${materials.reduce((n, m) => n + m.steps.length, 0) + 3}개가 생겼어요.`);
  };

  // ---------- 제품 정보 수정 ----------
  const saveProductInfo = (pid, form) => {
    if (!guard(pid)) return;
    const before = data;
    const old = products.find((p) => p.id === pid);
    const arr = arrivals(form.launch, form.gaps);
    const fixed = { 런칭: form.launch, '완제품 입고': arr.finished, '부자재 입고': arr.material };
    const delta = form.reschedule === 'shift' ? workdayDiff(old.materialArrival, arr.material) : 0;
    const kept = new Set();
    const goneIds = new Set();
    const materials = form.materials.map((row) => {
      if (row.id) {
        kept.add(row.id);
        const m = old.materials.find((x) => x.id === row.id);
        // 필요 일정을 다른 것으로 바꿨으면, 그 필요 일정대로 다시 계산
        if (row.templateId && row.templateId !== m.templateId) {
          const t = data.templates.find((x) => x.id === row.templateId);
          const r = recomputeMaterial({ ...old, launch: form.launch, finishedArrival: arr.finished, materialArrival: arr.material }, m, t, () => uid('s'));
          r.removed.forEach((s) => goneIds.add(s.id));
          return { ...m, name: row.kind.trim(), vendor: (row.vendor || '').trim(), templateId: t.id, templateName: t.name, steps: r.steps };
        }
        return {
          ...m, name: row.kind.trim(), vendor: row.vendor.trim(),
          steps: delta === 0 ? m.steps : m.steps.map((s) => {
            const to = addWorkdays(s.date, delta);
            return { ...s, date: to, changes: [...(s.changes || []), `${md(s.date)} → ${md(to)}, 런칭일 변경`] };
          }),
        };
      }
      const t = data.templates.find((x) => x.id === row.templateId);
      return {
        id: uid(pid + '-'), name: row.kind.trim(), vendor: row.vendor.trim(), templateId: t.id, templateName: t.name,
        steps: stepsFromTemplate(t, fixed).map((s) => ({ id: uid('s'), name: s.name, kind: s.kind, date: s.date, rule: s.rule, changes: [] })),
      };
    });
    const goneSteps = new Set([...goneIds, ...old.materials.filter((m) => !kept.has(m.id)).flatMap((m) => m.steps.map((s) => s.id))]);
    updateProduct(pid, (p) => ({
      ...p, name: form.name.trim(), type: form.type, channel: form.channel.trim(), maker: form.maker.trim(), owner: form.owner.trim(), color: form.color,
      launch: form.launch, gaps: form.gaps, meetings: Object.fromEntries(Object.entries(form.meetings || {}).filter(([, v]) => v)), finishedArrival: arr.finished, materialArrival: arr.material, materials,
      memos: p.memos.map((m) => (goneSteps.has(m.stepId) ? { ...m, stepId: null } : m)),
    }));
    setData((d) => ({ ...d, vendors: [...new Set([...d.vendors, ...form.materials.map((m) => m.vendor.trim())])] }));
    setDetailId(null);
    setDialog(null);
    showToast('제품 정보를 고쳤어요.', before);
  };

  // ---------- 필요 일정 ----------
  const saveTemplate = (tpl, returnTo) => {
    const isNew = !data.templates.some((t) => t.id === tpl.id);
    setData((d) => {
      const exists = d.templates.some((t) => t.id === tpl.id);
      return { ...d, templates: exists ? d.templates.map((t) => (t.id === tpl.id ? tpl : t)) : [...d.templates, tpl] };
    });
    const candidates = applyCandidates(products.filter((p) => canEdit(p.id)), tpl, isNew);
    if (candidates.length) {
      setDialog({ type: 'applyTemplate', template: tpl, isNew, returnTo });
      return;
    }
    setDialog(returnTo || null);
    showToast(`"${tpl.name}" 필요 일정을 저장했어요. 새로 만드는 제품부터 적용돼요.`);
  };

  // 수정한 필요 일정을 고른 제품의 부자재에 반영
  const applyTemplate = (tpl, materialIds, returnTo) => {
    const before = data;
    const pick = new Set(materialIds);
    setData((d) => ({
      ...d,
      products: d.products.map((p) => {
        if (pick.has('add:' + p.id)) {
          const m = { id: uid(p.id + '-'), name: tpl.materialKind, vendor: '', templateId: tpl.id, templateName: tpl.name, steps: freshSteps(p, tpl, () => uid('s')) };
          return { ...p, materials: [...p.materials, m] };
        }
        if (!p.materials.some((m) => pick.has(m.id))) return p;
        const gone = new Set();
        const materials = p.materials.map((m) => {
          if (!pick.has(m.id)) return m;
          const r = recomputeMaterial(p, m, tpl, () => uid('s'));
          r.removed.forEach((s) => gone.add(s.id));
          return { ...m, templateId: tpl.id, templateName: tpl.name, steps: r.steps };
        });
        return { ...p, materials, memos: p.memos.map((n) => (gone.has(n.stepId) ? { ...n, stepId: null } : n)) };
      }),
    }));
    setDetailId(null);
    setDialog(returnTo || null);
    showToast(`"${tpl.name}"을 ${materialIds.length}곳에 ${materialIds.some((x) => x.startsWith('add:')) ? '추가' : '반영'}했어요.`, before);
  };

  const deleteTemplate = (tpl) => {
    const before = data;
    setData((d) => ({ ...d, templates: d.templates.filter((t) => t.id !== tpl.id) }));
    showToast(`"${tpl.name}" 필요 일정을 지웠어요.`, before);
  };

  // ---------- 백업 ----------
  const doExport = () => {
    const day = exportBackup(data);
    setData((d) => ({ ...d, lastBackupAt: day }));
    setBackupHidden(true);
    setSettingsOpen(false);
    showToast('백업 파일을 내려받았어요.');
  };
  const pickImportFile = (file) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        setDialog({ type: 'import', fileName: file.name, data: parseBackup(String(reader.result)) });
      } catch (e) {
        showToast(`불러오지 못했어요: ${e.message}`);
      }
    };
    reader.readAsText(file);
    setSettingsOpen(false);
  };
  const confirmImport = (next) => {
    setData(next);
    setSelectedId(next.products[0]?.id || null);
    setDetailId(null);
    setDialog(null);
    showToast('백업 파일로 바꿨어요.');
  };

  const daysSinceBackup = data.lastBackupAt ? daysBetween(data.lastBackupAt, todayIso()) : 999;
  // 구글 시트 모드에선 시트 자체에 변경 기록이 남아서 백업 알림은 안 띄워요.
  const showBackupNag = storageMode() === 'demo' && !backupHidden && products.length > 0 && daysSinceBackup >= 7;

  const headerProps = {
    view,
    onPrev: () => setView((v) => (v.month === 0 ? { year: v.year - 1, month: 11 } : { ...v, month: v.month - 1 })),
    onNext: () => setView((v) => (v.month === 11 ? { year: v.year + 1, month: 0 } : { ...v, month: v.month + 1 })),
    onToday: () => goToDate(todayIso()),
    onNew: sharedOk ? () => setDialog({ type: 'new' }) : null,
    canEditShared: sharedOk,
    isAdmin: admin,
    roleNote: viewer ? '보기 권한' : null,
    settingsOpen,
    setSettingsOpen,
    lastBackupAt: data.lastBackupAt,
    daysSinceBackup,
    onTemplates: () => { setSettingsOpen(false); setDialog({ type: 'templates' }); },
    onDashboard: () => { setDetailId(null); setBanner(null); setPage('dashboard'); },
    onTeam: () => { setSettingsOpen(false); setDialog({ type: 'team' }); },
    onViewAs: admin && !viewAs ? () => { setSettingsOpen(false); setDialog({ type: 'viewAs' }); } : null,
    onKinds: () => { setSettingsOpen(false); setDialog({ type: 'kinds' }); },
    onExport: doExport,
    onImportFile: pickImportFile,
    saveStatus,
    onRetrySave: retrySave,
    onReload,
  };

  const dialogs = (
    <>
      {dialog?.type === 'new' && (
        <NewProductDialog
          templates={data.templates}
          vendors={data.vendors}
          productTypes={data.productTypes || PRODUCT_TYPES}
          users={data.users || []}
          defaultOwner={me?.name}
          onTypesChange={(productTypes) => setData((d) => ({ ...d, productTypes }))}
          onClose={() => setDialog(null)}
          onCreate={createProduct}
          onNewTemplate={(draft) => setDialog({ type: 'template', template: null, returnTo: { type: 'new', draft } })}
          draft={dialog.draft}
        />
      )}
      {dialog?.type === 'editProduct' && product && (
        <ProductEditDialog
          product={product}
          templates={data.templates}
          vendors={data.vendors}
          productTypes={data.productTypes || PRODUCT_TYPES}
          users={data.users || []}
          onTypesChange={(productTypes) => setData((d) => ({ ...d, productTypes }))}
          onClose={() => setDialog(null)}
          onSave={(f) => saveProductInfo(product.id, f)}
        />
      )}
      {dialog?.type === 'team' && (
        <TeamDialog
          users={data.users || []}
          meEmail={data.me || ''}
          isAdmin={!!me?.admin}
          onClose={() => setDialog(null)}
          onSave={async (list) => {
            const users = await saveUsers(list);
            setData((d) => ({ ...d, users }));
            setDialog(null);
            showToast(`팀원 목록을 저장했어요. (${users.length}명)`);
          }}
        />
      )}
      {dialog?.type === 'viewAs' && (
        <ViewAsDialog
          users={(data.users || []).filter((u) => u.email && u.email.toLowerCase() !== (data.me || '').toLowerCase())}
          onClose={() => setDialog(null)}
          onPick={(u) => { setDialog(null); onViewAs({ email: u.email, name: u.name }); }}
        />
      )}
      {dialog?.type === 'kinds' && (
        <KindsDialog
          kinds={data.kinds}
          usage={products.reduce((u, p) => { p.materials.forEach((m) => m.steps.forEach((s) => { u[s.kind] = (u[s.kind] || 0) + 1; })); return u; }, {})}
          onClose={() => setDialog(null)}
          onSave={(kinds) => {
            const before = data;
            setData((d) => ({ ...d, kinds }));
            setHiddenKinds((h) => new Set([...h].filter((k) => kinds.some((x) => x.id === k))));
            setDialog(null);
            showToast('작업 유형을 고쳤어요.', before);
          }}
        />
      )}
      {dialog?.type === 'templates' && (
        <TemplateListDialog
          templates={data.templates}
          usage={Object.fromEntries(data.templates.map((t) => [t.id, products.reduce((n, p) => n + p.materials.filter((m) => m.templateId === t.id).length, 0)]))}
          onDelete={deleteTemplate}
          onClose={() => setDialog(null)}
          onEdit={(t) => setDialog({ type: 'template', template: t, returnTo: { type: 'templates' } })}
          onNew={() => setDialog({ type: 'template', template: null, returnTo: { type: 'templates' } })}
        />
      )}
      {dialog?.type === 'template' && (
        <TemplateEditorDialog
          template={dialog.template}
          onClose={() => setDialog(dialog.returnTo || null)}
          onSave={(t) => saveTemplate(t, dialog.returnTo)}
        />
      )}
      {dialog?.type === 'applyTemplate' && (
        <ApplyTemplateDialog
          template={dialog.template}
          candidates={applyCandidates(products.filter((p) => canEdit(p.id)), dialog.template, dialog.isNew)}
          isNew={dialog.isNew}
          onSkip={() => { setDialog(dialog.returnTo || null); showToast(`"${dialog.template.name}" 필요 일정을 저장했어요. 새로 만드는 제품부터 적용돼요.`); }}
          onApply={(ids) => applyTemplate(dialog.template, ids, dialog.returnTo)}
        />
      )}
      {dialog?.type === 'import' && (
        <ImportConfirmDialog
          fileName={dialog.fileName}
          data={dialog.data}
          onCancel={() => setDialog(null)}
          onConfirm={() => confirmImport(dialog.data)}
        />
      )}
    </>
  );

  // ---------- 대시보드 → 달력 이동 ----------
  const openFromDash = ({ productId, date, eventId, view: v, scope: sc }) => {
    if (productId) {
      setSelectedId(productId);
      // 팀원 제품을 눌러 들어왔으면 팀원 제품도 켜요
      if (!myIds.has(productId)) setShow((s) => ({ ...s, team: true }));
    } else {
      // '크게 보기': 내 제품부터
      const first = products.find((p) => myIds.has(p.id));
      if (first) { setSelectedId(first.id); setShow({ mine: true, team: false }); }
    }
    setScope(sc || 'one');
    setVendor('전체');
    setDetailId(eventId || null);
    if (v) setView(v); else if (date) goToDate(date);
    setBanner(null);
    setPage('calendar');
    window.scrollTo(0, 0);
  };

  const previewBar = viewAs ? <ViewAsBanner who={viewAs} onExit={onExitViewAs} /> : null;

  if (page === 'dashboard') {
    return (
      <>
        {previewBar}
        <Dashboard
          products={products}
          users={data.users || []}
          meEmail={data.me || ''}
          me={me}
          today={todayIso()}
          initialView={{ year: parse(todayIso()).getFullYear(), month: parse(todayIso()).getMonth() }}
          saveStatus={saveStatus}
          onRetrySave={retrySave}
          onReload={onReload}
          onOpenCalendar={(v) => openFromDash({ view: v, scope: 'all' })}
          onOpenProduct={(p, date) => openFromDash({ productId: p.id, date: date || todayIso() })}
          onOpenEvent={(e) => openFromDash({ productId: e.productId, date: e.date, eventId: e.id })}
          onToggleDone={toggleDone}
          canEdit={canEdit}
          onTeam={admin ? () => setDialog({ type: 'team' }) : null}
          onViewAs={headerProps.onViewAs}
          onRegister={async (name, team) => {
            const users = await registerUser(data.users || [], data.me || '', name, team);
            setData((d) => ({ ...d, users }));
          }}
        />
        <div className="dash-toast"><Notices toast={toast} onUndo={undo} onCloseToast={() => setToast(null)} /></div>
        {dialogs}
      </>
    );
  }

  if (products.length === 0) {
    return (
      <div className="app">
        {previewBar}
        <Header {...headerProps} />
        <EmptyState
          templates={data.templates}
          onNew={sharedOk ? () => setDialog({ type: 'new' }) : null}
          onImportFile={admin ? pickImportFile : null}
        />
        <Notices toast={toast} onUndo={undo} onCloseToast={() => setToast(null)} />
        {dialogs}
      </div>
    );
  }

  return (
    <div className="app">
      {previewBar}
      <Header {...headerProps} />
      <div className="layout">
        <aside className="sidebar">
          {!product ? (
            <section className="card col gap10 no-mine">
              <h3 className="card-title">{show.mine && !show.team ? '아직 내 제품이 없어요' : '보여 줄 제품이 없어요'}</h3>
              <p className="muted small" style={{ margin: 0 }}>
                {show.mine && !show.team ? '담당자 칸에 내 이름이 들어간 제품이 여기에 보여요.' : '위쪽에서 보여 줄 제품을 켜 주세요.'}
              </p>
              {!show.team && <button className="btn" onClick={() => toggleShow('team')}>팀원 제품 보기</button>}
              {sharedOk && <button className="btn primary" onClick={() => setDialog({ type: 'new' })}>+ 새 제품 만들기</button>}
            </section>
          ) : detail ? (
            <TaskDetail
              ev={detail}
              product={product}
              onBack={() => setDetailId(null)}
              onMove={(d) => askMove(detail.id, d)}
              ask={banner && banner.stepId === detail.id ? banner : null}
              onPushAll={() => applyMove(banner.stepId, banner.to, banner.later)}
              onPushOne={() => applyMove(banner.stepId, banner.to, [])}
              onOffdayKeep={() => proposeMove(banner.stepId, banner.newDate)}
              onOffdayPrev={() => proposeMove(banner.stepId, banner.prev)}
              onCancelAsk={() => setBanner(null)}
              onToggleDone={() => toggleDone(detail.id)}
              readOnly={viewer ? 'viewer' : !canEdit(product.id)}
              onChangeKind={(k) => guard(product.id) && updateProduct(product.id, (p) => ({
                ...p, materials: p.materials.map((m) => ({ ...m, steps: m.steps.map((s) => (s.id === detail.id ? { ...s, kind: k } : s)) })),
              }))}
              onAddMemo={(text) => addMemo(product.id, text, detail.id)}
              onEditMemo={(id, text) => editMemo(product.id, id, text)}
              onDeleteMemo={(id) => deleteMemo(product.id, id)}
            />
          ) : (
            <ProductSidebar
              product={product}
              products={pool.length ? pool : products}
              onSelect={(id) => { setSelectedId(id); setDetailId(null); setVendor('전체'); }}
              onNewProduct={sharedOk ? () => setDialog({ type: 'new' }) : null}
              readOnly={viewer ? 'viewer' : !canEdit(product.id)}
              onEditProduct={() => setDialog({ type: 'editProduct' })}
              onOpenStep={(id) => { const ev = findEvent(products, id); if (ev) openDetail(ev); }}
              onAddMemo={(text, stepId) => addMemo(product.id, text, stepId)}
              onEditMemo={(id, text) => editMemo(product.id, id, text)}
              onDeleteMemo={(id) => deleteMemo(product.id, id)}
            />
          )}
        </aside>
        <main className="main">
          <Notices
            // 왼쪽 상세에서 날짜를 바꿀 때 뜨는 질문은 왼쪽에만 보여요
            banner={banner && banner.stepId && banner.stepId === detailId ? null : banner}
            toast={toast}
            backupNag={showBackupNag ? daysSinceBackup : null}
            onBackupNow={doExport}
            onBackupLater={() => setBackupHidden(true)}
            onPushAll={() => applyMove(banner.stepId, banner.to, banner.later)}
            onPushOne={() => applyMove(banner.stepId, banner.to, [])}
            onOffdayKeep={() => proposeMove(banner.stepId, banner.newDate)}
            onOffdayPrev={() => proposeMove(banner.stepId, banner.prev)}
            onCloseBanner={() => setBanner(null)}
            onUndo={undo}
            onCloseToast={() => setToast(null)}
          />
          <CalendarToolbar
            scope={scope}
            setScope={(s) => { setScope(s); setVendor('전체'); }}
            vendor={vendor}
            setVendor={setVendor}
            vendorOptions={vendorOptions}
            products={visibleProducts}
            hiddenKinds={hiddenKinds}
            onToggleKind={(k) => setHiddenKinds((h) => { const n = new Set(h); n.has(k) ? n.delete(k) : n.add(k); return n; })}
            onShowAllKinds={() => setHiddenKinds(new Set())}
            onEditKinds={sharedOk ? () => setDialog({ type: 'kinds' }) : null}
            hiddenProducts={hiddenProducts}
            onToggleProduct={(id) => setHiddenProducts((h) => { const n = new Set(h); n.has(id) ? n.delete(id) : n.add(id); return n; })}
            onShowAllProducts={() => setHiddenProducts(new Set())}
            center={<MonthNav view={view} onPrev={headerProps.onPrev} onNext={headerProps.onNext} />}
            right={(
              <div className="cal-mode-group">
                <div className="segmented toggles" role="group" aria-label="달력에 보일 제품">
                  <button className={show.mine ? 'on' : ''} aria-pressed={show.mine} onClick={() => toggleShow('mine')}
                    title="내가 담당인 제품">내 제품</button>
                  <button className={show.team ? 'on' : ''} aria-pressed={show.team} onClick={() => toggleShow('team')}
                    title={admin ? '나 말고 다른 사람 제품 (관리자는 모든 팀)' : '같은 팀 다른 사람 제품'}>팀원 제품</button>
                </div>
                <button className="btn" onClick={headerProps.onToday}>오늘</button>
                <div className="segmented" role="group" aria-label="보기 방식">
                  <button className={calMode === 'calendar' ? 'on' : ''} aria-pressed={calMode === 'calendar'} onClick={() => setCalMode('calendar')}>캘린더</button>
                  <button className={calMode === 'list' ? 'on' : ''} aria-pressed={calMode === 'list'} onClick={() => setCalMode('list')}>리스트</button>
                </div>
              </div>
            )}
          />
          {calMode === 'list' ? (
            <ListView view={view} events={events} scope={scope} products={products} activeId={detailId} onPick={openDetail} />
          ) : (
          <MonthCalendar
            view={view}
            events={events}
            scope={scope}
            products={products}
            activeId={detailId}
            onPick={openDetail}
            onEmpty={() => setDetailId(null)}
          />
          )}
          <p className="foot-note">
            칩을 누르면 왼쪽이 그 작업 상세로 바뀌어요 · 돌아가기: 위 버튼, 달력 빈 칸, Esc · 지금은 예시 데이터예요
          </p>
        </main>
      </div>
      {dialogs}
    </div>
  );
}


// '사용자' 탭에 등록(승인)되지 않은 계정이 들어왔을 때: 제품 데이터는 하나도 받지 않아요.
//  - 회사 계정 + 처음: 이름 · 팀 골라서 신청 / 신청함: 승인 기다리는 중 / 회사 밖 계정: 안내만
function NotRegistered({ info, onRetry, preview }) {
  const { me: email, adminContacts: admins = [], canJoin, pending, teams = [] } = info;
  const [name, setName] = useState(info.name || '');
  const [team, setTeam] = useState(info.team || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(false);
  const adminLine = admins.length > 0 && <div className="muted small">관리자: {admins.join(', ')}</div>;

  if (canJoin && (pending || sent)) {
    return (
      <div className="loading">
        <div className="card not-registered">
          <h2 style={{ margin: 0 }}>승인을 기다리고 있어요</h2>
          <p className="muted" style={{ margin: 0 }}>
            {info.name || name}님, <b>{info.team || team}</b> 팀으로 신청했어요. 관리자가 승인하면 우리 팀 제품 일정이 보여요.
          </p>
          {adminLine}
          {!preview && <button className="btn primary" onClick={onRetry}>승인됐는지 다시 확인하기</button>}
        </div>
      </div>
    );
  }
  if (canJoin) {
    const submit = async (ev) => {
      ev.preventDefault();
      setBusy(true); setErr('');
      try {
        const res = await requestJoin(name.trim(), team.trim());
        if (res && res.approved) onRetry(); else setSent(true);
      } catch (e) { setErr(e.message || String(e)); } finally { setBusy(false); }
    };
    return (
      <div className="loading">
        <form className="card not-registered" onSubmit={submit} style={{ alignItems: 'stretch', textAlign: 'left' }}>
          <h2 style={{ margin: 0, textAlign: 'center' }}>처음 오셨네요</h2>
          <p className="muted" style={{ margin: 0, textAlign: 'center' }}>이름과 팀을 알려 주세요. 관리자가 승인하면 우리 팀 제품 일정이 보여요.</p>
          <label className="field"><span>이름</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} required placeholder="제품 담당자 칸에 쓰는 이름" disabled={preview} />
          </label>
          <label className="field"><span>팀</span>
            <input className="input" value={team} onChange={(e) => setTeam(e.target.value)} required list="join-teams" placeholder="목록에서 고르거나 새로 적어요" disabled={preview} />
            <datalist id="join-teams">{teams.map((t) => <option key={t} value={t} />)}</datalist>
          </label>
          <div className="muted small" style={{ textAlign: 'center' }}>{email}</div>
          {err && <div className="danger-box">{err}</div>}
          {!preview && <button className="btn primary" disabled={busy || !name.trim() || !team.trim()}>{busy ? '보내는 중…' : '승인 요청하기'}</button>}
        </form>
      </div>
    );
  }
  return (
    <div className="loading">
      <div className="card not-registered">
        <h2 style={{ margin: 0 }}>아직 등록되지 않은 계정이에요</h2>
        <p className="muted" style={{ margin: 0 }}>
          {email ? '회사 구글 계정으로만 들어올 수 있어요. 회사 계정으로 로그인했는지 확인해 주세요.' : '로그인한 회사 계정을 확인하지 못했어요.'}
          {' '}개인 gmail과 회사 계정이 같이 로그인돼 있으면, 회사 계정만 로그인한 창(개인정보 보호 창)에서 열어 보세요.
        </p>
        {email && <div className="strong">{email}</div>}
        {adminLine}
        {!preview && <button className="btn primary" onClick={onRetry}>다시 확인하기</button>}
      </div>
    </div>
  );
}
