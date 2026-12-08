/**
 * 제품 일정 캘린더 — 구글 Apps Script 서버 코드
 *
 * 이 파일이 하는 일
 *  1) 웹앱 주소로 들어오면 화면(Index.html)을 보여줘요.
 *  2) 화면이 "불러와 줘 / 저장해 줘" 하면 이 스프레드시트의 탭에 읽고 써요.
 *
 * 탭(시트) 구성: 제품 · 부자재 · 일정 · 이슈 메모 · 필요 일정 · 설정
 * ⚠️ 시트를 직접 고칠 때 'id'로 끝나는 칸은 바꾸지 마세요. 서로를 이어 주는 번호예요.
 *
 * 누가 무엇을 보나 (팀별 권한)
 *  - '사용자' 탭에 이메일이 등록된 사람만 들어올 수 있어요. 등록 안 된 사람은 안내 화면만 봐요.
 *  - 각자 "내 제품 + 같은 팀 제품"만 받아요. 다른 팀 제품은 서버가 아예 보내지 않아요.
 *  - '권한' 칸: 보기 = 보기만 / 편집(또는 빈칸) = 내가 담당인 제품 수정 / 관리자 = 모든 팀 보기·수정
 *  - 웹앱을 배포한 사람은 늘 관리자예요.
 *
 * 회사 계정 자동 등록
 *  - 배포한 사람과 같은 회사 메일(@clio.co.kr 등)로 들어오면 '사용자' 탭에 저절로 들어가요.
 *  - 회사 주소록(People API 서비스를 켜 둔 경우)에 부서가 있으면 그 부서가 팀이 되고 바로 쓸 수 있어요.
 *  - 부서를 못 찾으면 본인이 팀을 고르고, 관리자가 팀원 관리에서 [승인]을 누르면 쓸 수 있어요. (권한 칸 '대기')
 */

// true 로 바꾸면 본인이 팀을 고르자마자 승인 없이 바로 쓸 수 있어요.
var AUTO_APPROVE = false;
// 자동 등록된 사람의 기본 권한
var DEFAULT_ROLE = '편집';

var TABS = {
  products: { name: '제품', headers: ['id', '제품명', '담당', '유형', '제조사', '유통', '런칭일', '부자재 입고', '완제품 입고', '색', '입고 간격', '회의 날짜', '팀'] },
  materials: { name: '부자재', headers: ['id', '제품 id', '부자재', '업체', '필요 일정', '제품명(참고)', '필요 일정 id'] },
  steps: { name: '일정', headers: ['id', '제품 id', '부자재 id', '단계', '작업 유형', '날짜', '규칙', '변경 기록', '제품명(참고)', '부자재(참고)', '완료'] },
  memos: { name: '이슈 메모', headers: ['id', '제품 id', '연결 일정 id', '내용', '제품명(참고)'] },
  templates: { name: '필요 일정', headers: ['id', '이름', '부자재 종류', '단계(JSON)'] },
  settings: { name: '설정', headers: ['항목', '값'] },
  users: { name: '사용자', headers: ['이름', '팀', '이메일', '권한'] },
};

// 작업 유형: 시트에는 사람이 읽기 쉬운 이름으로 저장해요.
// 작업 유형 목록은 화면에서 바꿀 수 있어요(설정 탭 'kinds'). 아직 없으면 아래 기본값을 써요.
var DEFAULT_KIND_NAMES = { meet: '보고/회의', sample: '샘플 요청', ct: 'CT', data: '데이터 아웃/입고', mold: '금형/발주', launch: '런칭' };
function kindNames_(kinds) {
  var map = { launch: '런칭' };
  if (!kinds || !kinds.length) return DEFAULT_KIND_NAMES;
  kinds.forEach(function (k) { map[k.id] = k.name; });
  return map;
}

// ---------- 웹앱 ----------
function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('제품 일정 캘린더')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// ---------- 처음 한 번 실행: 탭 만들기 ----------
function setup() {
  Object.keys(TABS).forEach(function (key) { sheet_(key); });
  if (getSetting_('revision') === '') setSetting_('revision', '0');
  SpreadsheetApp.getActive().toast('준비 끝! 이제 [배포] 버튼으로 웹앱을 만들면 돼요.', '제품 일정 캘린더', 8);
}

// ---------- 화면에서 부르는 함수들 ----------
// 저장본 번호 = "내가 볼 수 있는 내용"의 지문(해시)이에요.
// 다른 팀이 저장해도 내 화면 내용이 그대로면 번호도 그대로라서, 괜히 "다른 팀원이 먼저 고쳤어요"가 뜨지 않아요.
function getRevision() {
  var me = currentUser_();
  if (!me.registered) return 'none';
  return fingerprint_(viewFor_(readAll_(), me));
}

function getData() {
  var me = currentUser_();
  if (!me.registered && !me.pending) me = autoJoin_(me);
  if (!me.registered) {
    // 등록(승인) 안 된 사람에게는 제품 데이터를 하나도 보내지 않아요.
    return JSON.stringify(joinInfo_(me));
  }
  var view = viewFor_(readAll_(), me);
  return JSON.stringify({ revision: fingerprint_(view), data: view.data, users: view.users, me: me.email, meUser: publicUser_(me) });
}

// 관리자 전용 "다른 사람으로 보기": 그 사람이 들어왔을 때와 똑같이 걸러서 보내요. (저장은 화면에서 막아요)
function getDataAs(email) {
  requireAdmin_();
  var target = String(email || '').trim().toLowerCase();
  var me = null;
  readUsers_().forEach(function (u) { if (target && u.email.toLowerCase() === target) me = u; });
  if (!me || me.pending) return JSON.stringify({ notRegistered: true, pending: !!me, me: target, adminContacts: adminNames_(), viewAs: true });
  me = publicUser_(me);
  me.email = target;
  me.registered = true;
  var view = viewFor_(readAll_(), me);
  return JSON.stringify({ revision: 'view-as', data: view.data, users: view.users, me: me.email, meUser: me, viewAs: true });
}

// 시트 전체를 읽어서 화면용 모양으로 (아직 아무것도 거르지 않은 상태)
function readAll_() {
  var products = readRows_('products');
  var materials = readRows_('materials');
  var steps = readRows_('steps');
  var memos = readRows_('memos');
  var templates = readRows_('templates');
  var savedKinds = parseJson_(getSetting_('kinds'), null);
  var kindByName = invert_(kindNames_(savedKinds));

  var data = {
    products: products.map(function (r) {
      var pid = r[0];
      return {
        id: pid, name: r[1], owner: r[2], type: r[3], maker: r[4], channel: r[5],
        launch: r[6], materialArrival: r[7], finishedArrival: r[8], color: r[9] || 'green',
        gaps: parseJson_(r[10], { finishedN: 1, finishedUnit: '달', materialN: 2, materialUnit: '주' }),
        meetings: parseJson_(r[11], {}),
        team: r[12] || '',
        materials: materials.filter(function (m) { return m[1] === pid; }).map(function (m) {
          return {
            id: m[0], name: m[2], vendor: m[3], templateName: m[4], templateId: m[6] || null,
            steps: steps.filter(function (s) { return s[2] === m[0]; }).map(function (s) {
              return {
                id: s[0], name: s[3], kind: kindByName[s[4]] || s[4] || 'meet', date: s[5], rule: s[6],
                changes: s[7] ? String(s[7]).split('\n') : [],
                done: s[10] === '완료',
              };
            }),
          };
        }),
        memos: memos.filter(function (n) { return n[1] === pid; }).map(function (n) {
          return { id: n[0], stepId: n[2] || null, text: n[3] };
        }),
      };
    }),
    templates: templates.map(function (t) {
      return { id: t[0], name: t[1], materialKind: t[2], steps: parseJson_(t[3], []) };
    }),
    vendors: parseJson_(getSetting_('vendors'), []),
    productTypes: parseJson_(getSetting_('productTypes'), null),
    kinds: savedKinds,
    lastBackupAt: getSetting_('lastBackupAt') || null,
  };
  return { data: data, users: readUsers_() };
}

// 이 사람에게 보여 줄 것만 남기기: 관리자는 전부, 나머지는 내 제품 + 같은 팀 제품, 같은 팀 사람만
function viewFor_(all, me) {
  if (me.admin) return { data: all.data, users: all.users.map(publicUser_) };
  var teamNames = teamNames_(all.users, me);
  var data = {};
  Object.keys(all.data).forEach(function (k) { data[k] = all.data[k]; });
  data.products = all.data.products.filter(function (p) { return canSeeProduct_(p, me, teamNames); });
  var users = all.users.filter(function (u) {
    return u.email.toLowerCase() === me.email || (!u.pending && !!me.team && u.team === me.team);
  }).map(publicUser_);
  return { data: data, users: users };
}

function fingerprint_(view) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(view), Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

/**
 * 화면의 데이터를 시트에 저장해요.
 * baseRevision: 화면이 불러왔던 저장본 번호. 그사이 내가 볼 수 있는 내용이 바뀌었으면 덮어쓰지 않고 알려줘요.
 * 관리자가 아니면 화면이 보낸 것 중 "내가 고칠 수 있는 제품"만 반영하고, 나머지(다른 팀 제품 포함)는 시트에 있던 그대로 둬요.
 */
function saveData(json, baseRevision) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var me = currentUser_();
    if (!me.registered) throw new Error('등록되지 않은 계정이라 저장할 수 없어요. 관리자에게 등록을 부탁해 주세요.');
    if (me.viewer) throw new Error('보기 권한이라 저장할 수 없어요. 고쳐야 하면 관리자에게 편집 권한을 부탁해 주세요.');
    var all = readAll_();
    var current = fingerprint_(viewFor_(all, me));
    if (baseRevision !== null && baseRevision !== undefined && String(baseRevision) !== String(current)) {
      return { conflict: true, revision: current };
    }
    var d = JSON.parse(json);
    if (!me.admin) {
      var teamNames = teamNames_(all.users, me);
      var incoming = {};
      (d.products || []).forEach(function (p) { incoming[p.id] = p; });
      var stored = {};
      var merged = [];
      all.data.products.forEach(function (p) {
        stored[p.id] = true;
        var mine = canSeeProduct_(p, me, teamNames) && canEditProduct_(p, me);
        if (!mine) { merged.push(p); return; } // 못 고치는 제품: 시트 그대로
        var next = incoming[p.id];
        if (!next) return; // 내가 고칠 수 있는 제품을 화면에서 지웠어요
        next.team = p.team || me.team; // 팀 칸은 관리자만 바꿔요
        merged.push(next);
      });
      (d.products || []).forEach(function (p) {
        if (stored[p.id]) return;
        p.team = me.team; // 새 제품은 만든 사람의 팀 제품이 돼요
        merged.push(p);
      });
      d.products = merged;
    }
    var P = [], M = [], S = [], N = [];
    var KIND_NAMES = kindNames_(d.kinds);
    (d.products || []).forEach(function (p) {
      P.push([p.id, p.name, p.owner || '', p.type || '', p.maker || '', p.channel || '', p.launch, p.materialArrival, p.finishedArrival, p.color || '', JSON.stringify(p.gaps || {}), JSON.stringify(p.meetings || {}), p.team || '']);
      (p.materials || []).forEach(function (m) {
        M.push([m.id, p.id, m.name, m.vendor, m.templateName || '', p.name, m.templateId || '']);
        (m.steps || []).forEach(function (s) {
          S.push([s.id, p.id, m.id, s.name, KIND_NAMES[s.kind] || s.kind, s.date, s.rule || '', (s.changes || []).join('\n'), p.name, m.name, s.done ? '완료' : '']);
        });
      });
      (p.memos || []).forEach(function (n) {
        N.push([n.id, p.id, n.stepId || '', n.text, p.name]);
      });
    });
    var T = (d.templates || []).map(function (t) { return [t.id, t.name, t.materialKind || '', JSON.stringify(t.steps || [])]; });

    writeRows_('products', P);
    writeRows_('materials', M);
    writeRows_('steps', S);
    writeRows_('memos', N);
    writeRows_('templates', T);
    setSetting_('vendors', JSON.stringify(d.vendors || []));
    setSetting_('productTypes', JSON.stringify(d.productTypes || []));
    setSetting_('kinds', JSON.stringify(d.kinds || []));
    setSetting_('lastBackupAt', d.lastBackupAt || '');
    setSetting_('revision', String(Number(getSetting_('revision') || 0) + 1));
    setSetting_('마지막 저장', new Date().toLocaleString('ko-KR') + ' · ' + me.email);
    SpreadsheetApp.flush();
    return { revision: fingerprint_(viewFor_(readAll_(), me)) };
  } finally {
    lock.releaseLock();
  }
}

// ---------- 시트 도우미 ----------
function sheet_(key) {
  var tab = TABS[key];
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(tab.name);
  if (!sh) {
    sh = ss.insertSheet(tab.name);
    sh.getRange(1, 1, 1, tab.headers.length).setValues([tab.headers]).setFontWeight('bold').setBackground('#EFEFEC');
    sh.setFrozenRows(1);
  }
  return sh;
}

// 2행부터 끝까지, 모두 글자로 읽기 (날짜가 날짜 형식으로 바뀌지 않게)
function readRows_(key) {
  var sh = sheet_(key);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var width = TABS[key].headers.length;
  return sh.getRange(2, 1, last - 1, width).getDisplayValues().filter(function (r) { return r[0] !== ''; });
}

function writeRows_(key, rows) {
  var sh = sheet_(key);
  var width = TABS[key].headers.length;
  sh.getRange(1, 1, 1, width).setValues([TABS[key].headers]); // 칸이 새로 생겼을 때 제목 줄도 맞춰요
  var last = sh.getLastRow();
  if (last >= 2) sh.getRange(2, 1, last - 1, width).clearContent();
  if (!rows.length) return;
  var range = sh.getRange(2, 1, rows.length, width);
  range.setNumberFormat('@'); // 글자 그대로 저장 (2027-03-16 이 날짜로 바뀌지 않게)
  range.setValues(rows);
}

function getSetting_(name) {
  var rows = readRows_('settings');
  for (var i = 0; i < rows.length; i++) if (rows[i][0] === name) return rows[i][1];
  return '';
}

function setSetting_(name, value) {
  var sh = sheet_('settings');
  var rows = readRows_('settings');
  for (var i = 0; i < rows.length; i++) {
    if (rows[i][0] === name) {
      var cell = sh.getRange(i + 2, 2);
      cell.setNumberFormat('@');
      cell.setValue(value);
      return;
    }
  }
  var r = sh.getRange(sh.getLastRow() + 1, 1, 1, 2);
  r.setNumberFormat('@');
  r.setValues([[name, value]]);
}

function parseJson_(text, fallback) {
  try { return text ? JSON.parse(text) : fallback; } catch (e) { return fallback; }
}

function invert_(obj) {
  var out = {};
  Object.keys(obj).forEach(function (k) { out[obj[k]] = k; });
  return out;
}

// ---------- 사용자 (회사 구글 계정 ↔ 이름 · 팀 · 권한) ----------
// '사용자' 탭은 앱 저장(saveData)이 건드리지 않아요. 시트에서 직접 고쳐도 안전해요.
// '권한' 칸에 적을 수 있는 말: 보기 / 편집 / 관리자 (빈칸 = 편집)
function myEmail_() {
  try { return Session.getActiveUser().getEmail() || ''; } catch (e) { return ''; }
}

// 웹앱을 배포한 사람(실행 계정)은 늘 관리자예요.
function deployerEmail_() {
  try { return Session.getEffectiveUser().getEmail() || ''; } catch (e) { return ''; }
}

function roleOf_(text) {
  var t = String(text || '').trim();
  if (t === '관리자') return '관리자';
  if (t === '보기') return '보기';
  if (t === '대기') return '대기';
  return '편집';
}

function readUsers_() {
  var boss = deployerEmail_().toLowerCase();
  return readRows_('users').map(function (r) {
    var email = String(r[2]).trim();
    var role = (!!email && email.toLowerCase() === boss) ? '관리자' : roleOf_(r[3]);
    return { name: String(r[0]).trim(), team: String(r[1]).trim(), email: email, role: role, admin: role === '관리자', viewer: role === '보기', pending: role === '대기' };
  });
}

function publicUser_(u) {
  return { name: u.name, team: u.team, email: u.email, role: u.role, admin: !!u.admin, viewer: !!u.viewer, pending: !!u.pending };
}

// 지금 로그인한 사람. registered = '사용자' 탭에 이메일이 있음 (배포한 사람은 늘 통과)
function currentUser_() {
  var email = myEmail_().toLowerCase();
  var me = null;
  readUsers_().forEach(function (u) { if (email && u.email.toLowerCase() === email) me = u; });
  var boss = !!email && email === deployerEmail_().toLowerCase();
  if (!me) me = { name: '', team: '', email: email, role: boss ? '관리자' : '', admin: boss, viewer: false, pending: false };
  me.email = email;
  me.registered = !!me.role && me.role !== '대기';
  return me;
}

// ---------- 회사 계정 자동 등록 ----------
function companyDomain_() {
  var d = (deployerEmail_().split('@')[1] || '').toLowerCase();
  return /^(gmail\.com|googlemail\.com)$/.test(d) ? '' : d; // 개인 gmail 로 배포했으면 자동 등록 안 함
}

function isCompanyEmail_(email) {
  var d = companyDomain_();
  return !!d && !!email && email.toLowerCase().split('@')[1] === d;
}

// 회사 주소록에서 이름 · 부서 찾기. People API 서비스를 안 켰거나 회사가 막아 두었으면 null.
function directoryLookup_(email) {
  try {
    if (typeof People === 'undefined') return null;
    var res = People.People.searchDirectoryPeople({
      query: email, readMask: 'names,emailAddresses,organizations',
      sources: ['DIRECTORY_SOURCE_TYPE_DOMAIN_PROFILE'],
    });
    var hit = null;
    (res.people || []).forEach(function (p) {
      (p.emailAddresses || []).forEach(function (e) { if (String(e.value).toLowerCase() === email) hit = p; });
    });
    if (!hit) return null;
    var name = hit.names && hit.names[0] ? hit.names[0].displayName || '' : '';
    var org = (hit.organizations || []).filter(function (o) { return o.department; })[0];
    return { name: String(name).trim(), team: org ? String(org.department).trim() : '' };
  } catch (e) {
    return null;
  }
}

function upsertUser_(name, team, email, role) {
  var sh = sheet_('users');
  sh.getRange(1, 1, 1, TABS.users.headers.length).setValues([TABS.users.headers]);
  var at = -1;
  readRows_('users').forEach(function (r, i) { if (String(r[2]).trim().toLowerCase() === email.toLowerCase()) at = i; });
  var range = at >= 0 ? sh.getRange(at + 2, 1, 1, 4) : sh.getRange(sh.getLastRow() + 1, 1, 1, 4);
  range.setNumberFormat('@').setValues([[name, team, email, role]]);
}

// 처음 온 회사 계정: 주소록에 부서가 있으면 바로 등록해요. 없으면 그대로(팀 고르기 화면으로).
function autoJoin_(me) {
  if (!isCompanyEmail_(me.email)) return me;
  var found = directoryLookup_(me.email);
  if (!found || !found.team || !found.name || nameTaken_(found.name, me.email)) return me;
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    upsertUser_(found.name, found.team, me.email, DEFAULT_ROLE);
  } finally {
    lock.releaseLock();
  }
  return currentUser_();
}

// 같은 이름이 다른 계정에 있는지 (담당자 칸이 이름으로 연결돼서 겹치면 안 돼요)
function nameTaken_(name, email) {
  return readUsers_().some(function (u) { return u.name === name && u.email.toLowerCase() !== email.toLowerCase(); });
}

// 등록 전 화면에 보낼 정보 (제품 데이터는 없음)
function joinInfo_(me) {
  var canJoin = isCompanyEmail_(me.email);
  var found = canJoin && !me.pending ? directoryLookup_(me.email) : null;
  var teams = [];
  if (canJoin) readUsers_().forEach(function (u) { if (u.team && !u.pending && teams.indexOf(u.team) < 0) teams.push(u.team); });
  return {
    notRegistered: true, me: me.email, adminContacts: adminNames_(),
    canJoin: canJoin, pending: !!me.pending, autoApprove: AUTO_APPROVE,
    name: me.name || (found && found.name) || '', team: me.team || '', teams: teams.sort(),
  };
}

// 팀 고르기 화면에서 [신청]을 누르면 불려요. 관리자 승인을 기다려요 (AUTO_APPROVE 면 바로 사용).
function requestJoin(name, team) {
  var me = currentUser_();
  if (!isCompanyEmail_(me.email)) throw new Error('회사 계정으로만 신청할 수 있어요.');
  if (me.registered) return JSON.stringify({ ok: true });
  name = String(name || '').trim(); team = String(team || '').trim();
  if (!name || !team) throw new Error('이름과 팀을 적어 주세요.');
  if (nameTaken_(name, me.email)) throw new Error("'" + name + "' 이름은 이미 다른 분이 쓰고 있어요. 이름 뒤에 구분할 글자를 붙여 주세요. (예: " + name + 'B)');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    upsertUser_(name, team, me.email, AUTO_APPROVE ? DEFAULT_ROLE : '대기');
  } finally {
    lock.releaseLock();
  }
  return JSON.stringify({ ok: true, approved: AUTO_APPROVE });
}

function adminNames_() {
  return readUsers_().filter(function (u) { return u.admin && u.name; }).map(function (u) { return u.name; });
}

// 나와 같은 팀 사람들의 이름 (나 포함)
function teamNames_(users, me) {
  var names = users.filter(function (u) { return !u.pending && !!me.team && u.team === me.team; }).map(function (u) { return u.name; });
  if (me.name) names.push(me.name);
  return names;
}

function ownersOf_(p) {
  return String(p.owner || '').split(/[,\/]/).map(function (x) { return x.trim(); }).filter(String);
}

// 볼 수 있는 제품: 관리자는 전부. 아니면 제품의 팀이 내 팀이거나, 담당자 중에 나 또는 우리 팀 사람이 있을 때
function canSeeProduct_(p, me, teamNames) {
  if (me.admin) return true;
  if (me.team && p.team && p.team === me.team) return true;
  return ownersOf_(p).some(function (n) { return teamNames.indexOf(n) >= 0; });
}

// 고칠 수 있는 제품: 보기 권한은 못 고쳐요. 관리자는 전부. 아니면 담당자에 내 이름이 있거나 담당자가 비었을 때.
// 화면의 canEditProduct와 같은 규칙.
function canEditProduct_(p, me) {
  if (me.viewer) return false;
  if (me.admin) return true;
  var owners = ownersOf_(p);
  if (!owners.length) return true;
  return !!me.name && owners.indexOf(me.name) >= 0;
}

function requireAdmin_() {
  var me = currentUser_();
  if (!me.admin) throw new Error('팀원 등록과 권한은 관리자만 바꿀 수 있어요.');
  return me;
}

// 관리자가 "내 정보 등록/수정"을 누르면 불려요. 로그인한 계정의 줄을 고치거나 새로 넣어요.
function registerUser(name, team) {
  requireAdmin_();
  var email = myEmail_();
  if (!email) throw new Error('로그인한 회사 계정을 확인할 수 없어요.');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = sheet_('users');
    sh.getRange(1, 1, 1, TABS.users.headers.length).setValues([TABS.users.headers]);
    var rows = readRows_('users');
    var at = -1;
    rows.forEach(function (r, i) { if (String(r[2]).trim().toLowerCase() === email.toLowerCase()) at = i; });
    var row = [[String(name).trim(), String(team).trim(), email]];
    var range = at >= 0 ? sh.getRange(at + 2, 1, 1, 3) : sh.getRange(sh.getLastRow() + 1, 1, 1, 3);
    range.setNumberFormat('@').setValues(row);
  } finally {
    lock.releaseLock();
  }
  return JSON.stringify(readUsers_().map(publicUser_));
}

// 팀원 관리 창에서 저장하면 불려요(관리자만). '사용자' 탭 전체를 이 목록으로 바꿔요.
function saveUsers(json) {
  requireAdmin_();
  var list = JSON.parse(json) || [];
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    writeRows_('users', list.filter(function (u) { return u && String(u.name || '').trim(); }).map(function (u) {
      var role = roleOf_(u.role || (u.admin ? '관리자' : ''));
      return [String(u.name).trim(), String(u.team || '').trim(), String(u.email || '').trim(), role];
    }));
  } finally {
    lock.releaseLock();
  }
  return JSON.stringify(readUsers_().map(publicUser_));
}

// =====================================================================
// 일정 알림 메일
//  - 평일(공휴일 빼고) 아침 9시쯤, 제품 담당자에게 한 사람당 한 통씩 보내요.
//  - 들어가는 것: 🔴 지난 일정(완료 안 됨) · 🟡 뒤 일정이 밀릴 수 있음 · 오늘 할 일
//    월요일에는 '이번 주 할 일'도 같이 들어가요.
//  - 알릴 게 하나도 없는 사람에게는 보내지 않아요.
//  - 런칭일이 지난 제품(끝난 제품)은 빼요.
//  - 메일은 이 스크립트를 설치한 사람(setupMailTrigger를 실행한 사람)의 메일 주소로 나가요.
//
// 처음 한 번: 함수 목록에서 setupMailTrigger 를 골라 ▶ 실행 → 권한 허용
// 미리보기: sendTestMail 을 ▶ 실행하면, 모든 사람의 메일 내용을 한 통에 모아 나에게만 보내요.
// 그만 보내기: stopMailTrigger 를 ▶ 실행
// =====================================================================

var MAIL_TZ = 'Asia/Seoul';
var MAIL_HOUR = 9;

// 한국 공휴일 (화면의 달력과 같은 목록). 해가 바뀌면 여기에 더 적어 주세요.
var MAIL_HOLIDAYS = {
  '2026-01-01': 1, '2026-02-16': 1, '2026-02-17': 1, '2026-02-18': 1, '2026-03-01': 1, '2026-03-02': 1,
  '2026-05-05': 1, '2026-05-24': 1, '2026-05-25': 1, '2026-06-03': 1, '2026-06-06': 1, '2026-08-15': 1,
  '2026-08-17': 1, '2026-09-24': 1, '2026-09-25': 1, '2026-09-26': 1, '2026-10-03': 1, '2026-10-05': 1,
  '2026-10-09': 1, '2026-12-25': 1,
  '2027-01-01': 1, '2027-02-06': 1, '2027-02-07': 1, '2027-02-08': 1, '2027-02-09': 1, '2027-03-01': 1,
  '2027-05-05': 1, '2027-05-13': 1, '2027-06-06': 1, '2027-08-15': 1, '2027-08-16': 1, '2027-09-14': 1,
  '2027-09-15': 1, '2027-09-16': 1, '2027-10-03': 1, '2027-10-04': 1, '2027-10-09': 1, '2027-10-11': 1,
  '2027-12-25': 1, '2027-12-27': 1,
};

// 처음 한 번 실행: 매일 아침 9시쯤 sendDailyDigest 가 저절로 돌게 예약해요. (여러 번 눌러도 하나만 남아요)
function setupMailTrigger() {
  stopMailTrigger_();
  ScriptApp.newTrigger('sendDailyDigest').timeBased().everyDays(1).atHour(MAIL_HOUR).inTimezone(MAIL_TZ).create();
  try {
    SpreadsheetApp.getActive().toast('평일 아침 9시쯤 담당자에게 일정 알림 메일이 가요.', '알림 메일 켜짐', 8);
  } catch (e) { /* 편집기에서 바로 실행하면 토스트가 안 보일 수 있어요 */ }
}

// 알림 메일 그만 보내기
function stopMailTrigger() {
  stopMailTrigger_();
  try { SpreadsheetApp.getActive().toast('알림 메일 예약을 지웠어요.', '알림 메일 꺼짐', 8); } catch (e) {}
}

function stopMailTrigger_() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'sendDailyDigest') ScriptApp.deleteTrigger(t);
  });
}

// 예약된 시간에 저절로 불려요. 주말 · 공휴일은 쉬어요. 같은 날 두 번 보내지 않아요.
function sendDailyDigest() {
  var today = Utilities.formatDate(new Date(), MAIL_TZ, 'yyyy-MM-dd');
  if (!isWorkday_(today)) return;
  if (getSetting_('lastMailDate') === today) return;
  var monday = dow_(today) === 1;
  var digests = buildDigests_(today, monday);
  digests.forEach(function (d) {
    try {
      MailApp.sendEmail({ to: d.user.email, subject: d.subject, htmlBody: d.html, name: '제품 일정 캘린더' });
    } catch (e) {
      console.error('메일 실패: ' + d.user.email + ' ' + e);
    }
  });
  setSetting_('lastMailDate', today);
  console.log('알림 메일 ' + digests.length + '통 보냄 (' + today + ')');
}

// 미리보기: 오늘 보낼 메일(월요일 '이번 주 할 일' 포함)을 전부 모아서 실행한 사람에게만 한 통으로 보내요.
function sendTestMail() {
  var to = myEmail_() || deployerEmail_();
  var today = Utilities.formatDate(new Date(), MAIL_TZ, 'yyyy-MM-dd');
  var digests = buildDigests_(today, true);
  var note = isWorkday_(today) ? '' : '<p style="color:#9a6b00">※ 오늘은 주말 또는 공휴일이라 실제로는 메일이 나가지 않아요.</p>';
  var body;
  if (!digests.length) {
    body = '<p>오늘은 알릴 일정이 있는 담당자가 없어요. 그래서 실제로는 아무에게도 메일이 가지 않아요.</p>' + note;
  } else {
    body = '<p style="font-size:14px">미리보기예요. 실제로는 아래 <b>' + digests.length + '명</b>에게 각자 한 통씩 가요. ' +
      '(이번 주 할 일은 월요일에만 들어가요)</p>' + note +
      digests.map(function (d) {
        return '<div style="border-top:3px solid #ddd;margin-top:28px;padding-top:12px">' +
          '<div style="color:#888;font-size:12px">받는 사람: ' + esc_(d.user.name) + ' &lt;' + esc_(d.user.email) + '&gt;<br>제목: ' + esc_(d.subject) + '</div>' +
          d.html + '</div>';
      }).join('');
  }
  MailApp.sendEmail({ to: to, subject: '[미리보기] 제품 일정 알림 메일', htmlBody: body, name: '제품 일정 캘린더' });
  console.log('미리보기 메일을 ' + to + ' 로 보냈어요. (받을 사람 ' + digests.length + '명)');
}

// ---------- 메일 내용 만들기 ----------
function buildDigests_(today, withWeek) {
  var all = readAll_();
  var products = all.data.products.filter(function (p) { return !p.launch || p.launch >= today; });
  var weekEnd = addDaysIso_(today, 4); // 월요일에만 쓰여요: 이번 주 월~금
  var url = '';
  try { url = ScriptApp.getService().getUrl() || ''; } catch (e) {}
  var out = [];
  all.users.forEach(function (u) {
    if (!u.email || u.pending || !u.name) return;
    var mine = products.filter(function (p) { return ownersOf_(p).indexOf(u.name) >= 0; });
    var red = [], yellow = [], todayList = [], weekList = [];
    mine.forEach(function (p) {
      var pname = p.name;
      p.materials.forEach(function (m) {
        var steps = m.steps.slice().sort(byDate_);
        var late = steps.filter(function (s) { return s.date && s.date < today && !s.done; });
        late.forEach(function (s) {
          red.push({ date: s.date, text: pname + ' · ' + m.name + ' · ' + s.name, extra: mdw_(s.date) + ' · ' + daysBetween_(s.date, today) + '일 지남' });
        });
        if (late.length) {
          var after = steps.filter(function (s) { return s.date && s.date >= today && !s.done; });
          if (after.length) {
            yellow.push({ date: after[0].date, text: pname + ' · ' + m.name,
              extra: '‘' + late[0].name + '’이 끝나지 않으면 뒤 일정 ' + after.length + '개(' + after[0].name + ' ' + md_(after[0].date) + '부터)가 밀릴 수 있어요' });
          }
        }
      });
      mailEvents_(p).forEach(function (e) {
        if (e.done || !e.date) return;
        if (e.date === today) todayList.push({ date: e.date, text: pname + ' · ' + e.label, extra: '' });
        else if (withWeek && e.date > today && e.date <= weekEnd) weekList.push({ date: e.date, text: pname + ' · ' + e.label, extra: mdw_(e.date) });
      });
    });
    if (!red.length && !yellow.length && !todayList.length && !weekList.length) return;
    [red, yellow, todayList, weekList].forEach(function (l) { l.sort(byDate_); });

    var bits = [];
    if (red.length) bits.push('지난 일정 ' + red.length);
    if (yellow.length) bits.push('밀릴 수 있음 ' + yellow.length);
    if (todayList.length) bits.push('오늘 ' + todayList.length);
    if (weekList.length) bits.push('이번 주 ' + weekList.length);
    var subject = '[제품 일정] ' + mdw_(today) + ' 알림 · ' + bits.join(' · ');

    var html = '<div style="font-family:-apple-system,\'Apple SD Gothic Neo\',\'Malgun Gothic\',sans-serif;color:#222;max-width:640px">' +
      '<p style="font-size:15px">' + esc_(u.name) + '님, 오늘(' + mdw_(today) + ') 확인할 일정이에요.</p>' +
      section_('🔴 지난 일정 (아직 완료 안 됨)', '#c0392b', red) +
      section_('🟡 뒤 일정이 밀릴 수 있어요', '#b7791f', yellow) +
      section_('📌 오늘 할 일', '#2f6f4f', todayList) +
      section_('🗓 이번 주 할 일 (오늘 빼고 ~' + md_(weekEnd) + ')', '#3b5b8a', weekList) +
      (url ? '<p style="margin-top:20px"><a href="' + url + '" style="background:#2f6f4f;color:#fff;padding:8px 14px;border-radius:6px;text-decoration:none">캘린더 열기</a></p>' : '') +
      '<p style="color:#999;font-size:12px;margin-top:20px">일을 끝냈으면 캘린더에서 완료 체크를 해 주세요. 그러면 다음 메일부터 빠져요.<br>' +
      '내가 담당인 제품만 들어가요. 평일 아침 9시쯤 한 번 와요.</p></div>';
    out.push({ user: u, subject: subject, html: html });
  });
  return out;
}

// 메일에 넣을 한 제품의 일정들 (부자재 일정 + 회의 + 입고일 + 런칭). 화면의 productEvents와 같은 범위.
function mailEvents_(p) {
  var list = [];
  p.materials.forEach(function (m) {
    m.steps.forEach(function (s) { list.push({ date: s.date, done: s.done, label: m.name + ' · ' + s.name }); });
  });
  var meetings = p.meetings || {};
  ['컨셉회의', '개발회의'].forEach(function (n) { if (meetings[n]) list.push({ date: meetings[n], done: false, label: n }); });
  list.push({ date: p.materialArrival, done: false, label: '부자재 입고 (공통)' });
  list.push({ date: p.finishedArrival, done: false, label: '완제품 입고' });
  list.push({ date: p.launch, done: false, label: '런칭' });
  return list;
}

function section_(title, color, items) {
  if (!items.length) return '';
  return '<h3 style="font-size:14px;color:' + color + ';margin:18px 0 6px">' + title + ' · ' + items.length + '</h3>' +
    '<ul style="margin:0;padding-left:18px;font-size:14px;line-height:1.7">' +
    items.map(function (i) {
      return '<li>' + esc_(i.text) + (i.extra ? ' <span style="color:#888">— ' + esc_(i.extra) + '</span>' : '') + '</li>';
    }).join('') + '</ul>';
}

// ---------- 날짜 도우미 (yyyy-MM-dd 글자로 계산) ----------
function isoToUtc_(iso) {
  var a = String(iso).split('-');
  return Date.UTC(+a[0], +a[1] - 1, +a[2]);
}
function addDaysIso_(iso, n) {
  return Utilities.formatDate(new Date(isoToUtc_(iso) + n * 86400000), 'UTC', 'yyyy-MM-dd');
}
function dow_(iso) { return new Date(isoToUtc_(iso)).getUTCDay(); }
function daysBetween_(a, b) { return Math.round((isoToUtc_(b) - isoToUtc_(a)) / 86400000); }
function isWorkday_(iso) { var d = dow_(iso); return d !== 0 && d !== 6 && !MAIL_HOLIDAYS[iso]; }
function md_(iso) { var a = String(iso).split('-'); return (+a[1]) + '/' + (+a[2]); }
function mdw_(iso) { return md_(iso) + '(' + '일월화수목금토'.charAt(dow_(iso)) + ')'; }
function byDate_(a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }
function esc_(t) {
  return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
