import assert from 'node:assert/strict';
import test from 'node:test';

import initSqlJs from 'sql.js';

import type { AdminAccount } from '../src/entities/admin-account/model/types';
import type { AuditActorOption, AuditLogPage } from '../src/entities/audit-log/model/dto';
import { ECHO_ROUTE } from './echoRoute';
import { groupApi } from './groupApi';
import { AUDIT_ACTIONS } from '../src/entities/audit-log/model/types';
import { AUDIT_RULES, IGNORED_WRITES, recordWrite } from '../src/shared/api/mock/audit';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { ApiError } from '../src/shared/api/apiError';
import { createRouter } from '../src/shared/api/mock/router';
import { filesOfBody } from '../src/pages/system-audit/model/bodyFiles';
import { createDatabase, execute, queryAll } from '../src/shared/db/createDatabase';
import { schemaSql as schema, seedSql as seed } from './dbSql';

async function setup() {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter(MOCK_ROUTES, { aroundWrite: recordWrite });
  const call = <T>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
  ) => router.dispatch(db, method, path, body) as T;
  // 임시 API는 세션이 없으면 요청자가 없다(운영진 계정 API는 401). 시험은 1번 계정으로 로그인한 채 시작한다.
  call('PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const logCount = () => queryAll<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM audit_log')[0].n;
  const latest = () => call<AuditLogPage>('GET', '/api/v1/admin/audit-logs?size=1').items[0];
  /** 기록 행의 원본 값(DB). 응답에는 대상이 없어 target_ids는 DB에서 읽는다. */
  const rowOf = (entryId: number) => {
    const row = queryAll<{ target_ids: string; detail: string | null }>(
      db,
      'SELECT target_ids, detail FROM audit_log WHERE id = ?',
      [entryId],
    )[0];
    return {
      targetIds: JSON.parse(row.target_ids) as string[],
      detail: (row.detail ? JSON.parse(row.detail) : null) as Record<string, unknown> | null,
    };
  };
  const targetIdsOf = (entryId: number) => rowOf(entryId).targetIds;
  /** 대상이 콘텐츠 targetId인 시드 기록(한 건)의 응답 항목. 콘텐츠 번호는 종류마다 따로라 액션으로도 고른다. */
  const entryOfContent = (action: string, targetId: number) => {
    const id = queryAll<{ id: number }>(
      db,
      "SELECT id FROM audit_log WHERE target_type = 'CONTENT' AND action = ? AND target_ids = ?",
      [action, JSON.stringify([String(targetId)])],
    )[0].id;
    return call<AuditLogPage>('GET', '/api/v1/admin/audit-logs?size=200').items.find(
      (entry) => entry.id === id,
    );
  };
  return { db, call, logCount, latest, rowOf, targetIdsOf, entryOfContent };
}

/** MEM-03 회원 수정. version은 DB의 지금 값을 넣는다. */
function patchMember(
  db: Awaited<ReturnType<typeof setup>>['db'],
  call: Awaited<ReturnType<typeof setup>>['call'],
  memberId: number,
  body: Record<string, unknown>,
) {
  const [{ version }] = queryAll<{ version: number }>(
    db,
    'SELECT version FROM member WHERE id = ?',
    [memberId],
  );
  return call('PATCH', `/api/v1/admin/members/${memberId}`, { version, ...body });
}

function expectApiError(work: () => unknown, status: number) {
  assert.throws(work, (error: unknown) => error instanceof ApiError && error.status === status);
}

test('모든 쓰기 API는 감사 액션이 정해져 있다(경로의 audit 또는 audit.ts 규칙, 기록하지 않는 것은 따로 적는다)', () => {
  const missing = MOCK_ROUTES.filter((route) => route.method !== 'GET')
    .filter(
      (route) =>
        route.audit === undefined &&
        !AUDIT_RULES.some(
          (rule) => rule.method === route.method && rule.pattern === route.pattern,
        ) &&
        !IGNORED_WRITES.some(
          (item) => item.method === route.method && item.pattern === route.pattern,
        ),
    )
    .map((route) => `${route.method} ${route.pattern}`);

  assert.deepEqual(missing, []);
});

test('쓰기가 성공하면 수행자·액션·대상·API가 남고, 개인정보 값은 가리고 그 밖의 값은 전·후를 남긴다', async () => {
  const { db, call, latest, rowOf } = await setup();
  patchMember(db, call, 71, { phone: '01099990000', major: '통계학과' });
  const entry = latest();

  assert.equal(entry.action, 'MEMBER_UPDATE');
  assert.equal(entry.category, 'SYSTEM');
  assert.equal(entry.actorId, 1);
  assert.equal(entry.actorName, '남민서');
  assert.deepEqual(rowOf(entry.id).targetIds, ['71']);
  assert.deepEqual(entry.api, { method: 'PATCH', path: '/api/v1/admin/members/71' });
  // 연락처는 값을 남기지 않고, 전공은 보낸 값과 바뀌기 전·후를 남긴다.
  assert.ok(!JSON.stringify(entry.detail).includes('01099990000'));
  assert.deepEqual(entry.requestBody, { version: 0, phone: '(비공개)', major: '통계학과' });
  const changes = rowOf(entry.id).detail?.changes as Record<string, unknown[]>;
  assert.deepEqual(changes.phone, ['(비공개)', '(비공개)']);
  assert.equal(changes.major[1], '통계학과');
  assert.notEqual(changes.major[0], '통계학과');
  assert.deepEqual(entry.detail, rowOf(entry.id).detail);
});

test('회원 수정(MEM-03) 기록은 바꾼 칸만 남기고 version은 남기지 않는다', async () => {
  const { call, latest, rowOf } = await setup();
  call('PATCH', '/api/v1/admin/members/6', { version: 0, major: '통계학과' });
  const entry = latest();

  assert.equal(entry.action, 'MEMBER_UPDATE');
  assert.deepEqual(rowOf(entry.id).targetIds, ['6']);
  const detail = rowOf(entry.id).detail;
  assert.deepEqual(detail?.fields, ['major']);
  assert.deepEqual(Object.keys(detail?.changes as object), ['major']);

  const created = call<{ data: { member_id: number } }>('POST', '/api/v1/admin/members', {
    name: '이동명',
    term: 26,
    track: 'ANALYSIS',
    status: 'COMPLETED',
  }).data.member_id;
  assert.equal(latest().action, 'MEMBER_CREATE');
  assert.deepEqual(rowOf(latest().id).targetIds, [String(created)]);

  // 상태는 요청의 status와 member.status를 비교해 바뀌기 전·후를 남긴다.
  call('PATCH', '/api/v1/admin/members/6', { version: 1, status: 'WITHDRAWN' });
  const statusChanges = rowOf(latest().id).detail?.changes as Record<string, unknown[]>;
  assert.deepEqual(statusChanges.status, ['COMPLETED', 'WITHDRAWN']);
});

test('실패한 쓰기는 기록되지 않는다', async () => {
  const { db, call, logCount } = await setup();
  const before = logCount();

  // 활동 중인 회원의 이름은 고칠 수 없어 409(MEMBER_IDENTITY_LOCKED)로 거절된다.
  expectApiError(() => patchMember(db, call, 72, { name: '김서하' }), 409);
  assert.equal(logCount(), before);
});

test('동아리원 탈동은 "동아리원 수정"으로 기록되고, 바꾼 활동 상태를 남긴다', async () => {
  const { db, call, latest, targetIdsOf } = await setup();
  const member = queryAll<{ id: number; name: string; term: number; status: string }>(
    db,
    `SELECT id, name, term, status FROM member
      WHERE status = 'ACTIVE' AND id NOT IN (SELECT member_id FROM admin)
        AND id NOT IN (SELECT e.member_id FROM admin_group_leader l
                         JOIN member_enrollment e ON e.id = l.enrollment_id WHERE l.revoked_at IS NULL)
      LIMIT 1`,
  )[0];
  patchMember(db, call, member.id, { status: 'WITHDRAWN' });
  const entry = latest();

  assert.equal(entry.action, 'MEMBER_UPDATE');
  assert.equal(AUDIT_ACTIONS[entry.action].label, '동아리원 수정');
  assert.deepEqual(entry.api, { method: 'PATCH', path: `/api/v1/admin/members/${member.id}` });
  assert.deepEqual(targetIdsOf(entry.id), [String(member.id)]);
  // 바꾼 칸(status)과 보낸 값을 남긴다. 이름은 detail에 넣지 않는다.
  assert.ok(JSON.stringify(entry.detail).includes('WITHDRAWN'));
  assert.ok(!JSON.stringify(entry.detail).includes(member.name));
});

test('지운 팀은 기록할 때의 이름을 남긴다', async () => {
  const { db, call, latest, rowOf } = await setup();
  const [{ name }] = queryAll<{ name: string }>(
    db,
    'SELECT name FROM activity_group WHERE id = 101',
  );
  // 출결이 있는 팀은 409라 지우지 못하므로(ATT-28), 출결을 먼저 비운다.
  execute(
    db,
    'DELETE FROM attendance_record WHERE session_id IN (SELECT id FROM attendance_session WHERE group_id = 101)',
  );
  call('DELETE', '/api/v1/admin/attendance/groups/101', { version: 0 });
  const teamEntry = latest();
  assert.equal(teamEntry.action, 'TEAM_DELETE');
  assert.equal(rowOf(teamEntry.id).detail?.group, 'ADV');
  assert.deepEqual(rowOf(teamEntry.id).targetIds, ['101']);
  assert.equal(rowOf(teamEntry.id).detail?.label, name);
});

test('그룹 API로 지운 스터디도 기록할 때의 이름을 남긴다', async () => {
  const { db, call, latest, rowOf } = await setup();
  const study = groupApi(db, call, 6);
  const [{ name }] = queryAll<{ name: string }>(
    db,
    'SELECT name FROM activity_group WHERE id = ?',
    [study.groupId ?? null],
  );
  study.removeWithAttendance();
  const entry = latest();
  assert.deepEqual(rowOf(entry.id).targetIds, [String(study.groupId)]);
  assert.equal(rowOf(entry.id).detail?.label, name);
});

test('분류·수행자·기간·검색어로 거르고, 최신 기록부터 한 쪽씩 준다', async () => {
  const { call } = await setup();
  const list = (query: string) => call<AuditLogPage>('GET', `/api/v1/admin/audit-logs?${query}`);

  const content = list('category=CONTENT');
  assert.ok(content.total > 0);
  assert.ok(content.items.every((entry) => entry.category === 'CONTENT'));

  const byActor = list('actorId=6');
  assert.ok(byActor.items.every((entry) => entry.actorId === 6));

  const october = list('from=2026-10-01&to=2026-10-31');
  assert.ok(october.items.every((entry) => entry.occurredAt.startsWith('2026-10')));

  const searched = list('q=쿠버네티스');
  assert.ok(searched.total > 0);
  // 검색은 서버가 대상 이름으로 한다. 응답에는 대상이 없어, 기록 때 남긴 이름(detail.label)으로 본다.
  assert.ok(
    searched.items.every((entry) => String(entry.detail?.label ?? '').includes('쿠버네티스')),
  );

  const all = list('size=5');
  assert.equal(all.items.length, 5);
  assert.ok(
    all.items.every((entry, i) => i === 0 || all.items[i - 1].occurredAt >= entry.occurredAt),
  );
  const second = list('size=5&page=2');
  assert.notEqual(second.items[0].id, all.items[0].id);

  expectApiError(() => list('page=1e2'), 400);
  expectApiError(() => list('category=NOPE'), 400);
  expectApiError(() => list('from=2026/10/01'), 400);
});

test('수행자 선택지는 기록에 나온 계정이다', async () => {
  const { call } = await setup();
  const actors = call<AuditActorOption[]>('GET', '/api/v1/admin/audit-logs/actors');

  assert.ok(actors.some((actor) => actor.id === 1 && actor.name === '남민서'));
  assert.equal(new Set(actors.map((actor) => actor.userId ?? actor.id)).size, actors.length);
});

test('HOST 계정이 한 기록도 수행자 선택지에 나오고 actorUserId로 찾는다', async () => {
  const { call } = await setupEcho();
  // 시드의 HOST 계정(host_c, admin 101번, 계정 주인 45). 운영진 계정은 없다.
  const hostUserId = 45;
  call('POST', '/api/v1/auth/admin/login', { username: 'host_c', password: 'boaz2026!c' });
  call('PATCH', '/api/v1/test/echo', { major: '통계학과' });
  call('PUT', '/api/v1/mock/admin-session', { accountId: 1 });

  const actors = call<AuditActorOption[]>('GET', '/api/v1/admin/audit-logs/actors');
  const option = actors.find((actor) => actor.userId === hostUserId);
  assert.ok(option);
  assert.equal(option.id, 101);
  assert.equal(option.role, 'HOST');

  const byHost = call<AuditLogPage>('GET', `/api/v1/admin/audit-logs?actorUserId=${hostUserId}`);
  assert.ok(byHost.total >= 1);
  assert.ok(byHost.items.every((entry) => entry.actorId === 101 && entry.actorRole === 'HOST'));

  // 운영진이 한 기록도 회원 id로 찾으면 운영진 계정 id로 찾은 것과 같다.
  const masterUserId = actors.find((actor) => actor.id === 1)?.userId;
  assert.ok(masterUserId);
  const byUser = call<AuditLogPage>('GET', `/api/v1/admin/audit-logs?actorUserId=${masterUserId}`);
  const byAdmin = call<AuditLogPage>('GET', '/api/v1/admin/audit-logs?actorId=1');
  assert.equal(byUser.total, byAdmin.total);
});

test('감사 로그 조회 권한이 없으면 403이다', async () => {
  const { call } = await setup();
  call('PUT', '/api/v1/mock/admin-session', { accountId: 4 });

  expectApiError(() => call('GET', '/api/v1/admin/audit-logs'), 403);
});

test('분류는 사이드바 메뉴 묶음 다섯 개이고, 그룹 계정(HOST) 관리는 출결 및 점수 시스템에 든다', async () => {
  const { call } = await setup();
  const list = (query: string) => call<AuditLogPage>('GET', `/api/v1/admin/audit-logs?${query}`);

  const system = list('category=SYSTEM&size=100');
  assert.ok(system.items.some((entry) => entry.action === 'PERMISSION_CHANGE'));
  assert.ok(system.items.some((entry) => entry.action === 'MEMBER_UPDATE'));

  const attendance = list('category=ATTENDANCE&size=100');
  assert.ok(attendance.items.some((entry) => entry.action === 'HOST_ACCOUNT_UPDATE'));
  assert.ok(attendance.items.some((entry) => entry.action === 'TEAM_CREATE'));
});

test('수행자의 기수·부문·등급과 지금 권한 여부가 함께 나온다', async () => {
  const { db, call, latest } = await setup();
  const all = call<AuditLogPage>('GET', '/api/v1/admin/audit-logs?size=100').items;

  const master = all.find((entry) => entry.actorId === 1);
  assert.equal(master?.actorUserId, 15);
  assert.equal(master?.actorTerm, 26);
  assert.equal(master?.actorRole, 'MASTER');
  assert.equal(master?.actorHasPermission, true);
  assert.equal(master?.actorHasAccount, true);

  const host = all.find((entry) => entry.actorRole === 'HOST');
  assert.equal(host?.actorUserId, 45);
  assert.equal(host?.actorHasPermission, true);

  // 운영진 계정이 지워진 사람: 기록할 때의 등급은 남고, 지금 권한은 없다.
  const former = all.find((entry) => entry.actorId === 99);
  assert.equal(former?.actorName, '오하린');
  assert.equal(former?.actorRole, 'TEAM');
  assert.equal(former?.actorHasPermission, false);
  assert.equal(former?.actorHasAccount, false);

  // 새로 남기는 기록에는 그때의 회원 id와 등급이 저장된다.
  patchMember(db, call, 71, { major: '통계학과' });
  assert.equal(latest().actorUserId, 15);
  assert.equal(latest().actorRole, 'MASTER');
});

test('기록마다 권한 매트릭스의 어느 권한으로 생성·수정·삭제 중 무엇을 했는지 나온다', async () => {
  const { call } = await setup();
  const all = call<AuditLogPage>('GET', '/api/v1/admin/audit-logs?size=100').items;
  const find = (action: string) => all.find((entry) => entry.action === action);

  assert.deepEqual(find('CONTENT_DELETE')?.permission, {
    key: 'CONTENT_WRITE',
    label: '콘텐츠 CUD',
  });
  assert.equal(find('CONTENT_DELETE')?.operation, 'DELETE');
  assert.equal(find('PERMISSION_CHANGE')?.permission?.key, 'ADMIN_PERMISSION_WRITE');
  assert.equal(find('RECRUITMENT_CREATE')?.operation, 'CREATE');
  // HOST가 제출한 출결은 담당 스터디 입력 권한이다.
  const hostSubmit = all.find(
    (entry) => entry.action === 'ATTENDANCE_SUBMIT' && entry.actorRole === 'HOST',
  );
  assert.equal(hostSubmit?.permission?.key, 'ATTENDANCE_STUDY_ENTRY_OWN_GROUP_WRITE');
  // 권한 매트릭스에 항목이 없는 작업(동아리원 관리)은 권한이 비어 있다.
  assert.equal(find('MEMBER_UPDATE')?.permission, null);
});

test('권한으로 거르면 그 권한으로 한 기록만 남고, NONE은 매트릭스에 없는 작업이다', async () => {
  const { call } = await setup();
  const list = (query: string) => call<AuditLogPage>('GET', `/api/v1/admin/audit-logs?${query}`);

  const content = list('category=CONTENT&permission=CONTENT_WRITE');
  assert.ok(content.total > 0);
  assert.ok(content.items.every((entry) => entry.permission?.key === 'CONTENT_WRITE'));
  assert.equal(list('permission=CONTENT_READ').total, 0);

  const unmatched = list('permission=NONE&size=100');
  assert.ok(unmatched.total > 0);
  assert.ok(unmatched.items.every((entry) => entry.permission === null));

  expectApiError(() => list('permission=NOPE'), 400);
});

test('같은 날짜를 from·to로 주면 그날 기록만 나온다', async () => {
  const { call } = await setup();
  const day = call<AuditLogPage>('GET', '/api/v1/admin/audit-logs?from=2026-09-22&to=2026-09-22');
  assert.ok(day.total > 0);
  assert.ok(day.items.every((entry) => entry.occurredAt.startsWith('2026-09-22')));
});

test('계정을 발급하면 누구에게 어떤 등급·팀·권한을 줬는지 상세에 남는다', async () => {
  const { call, latest, rowOf } = await setup();
  call('POST', '/api/v1/admin/accounts', {
    member_id: 81,
    username: 'boaz_pr_lead',
    password: 'Boaz!2027',
    team_name: '기획팀',
    is_leader: false,
  });
  const entry = latest();
  const { targetIds, detail } = rowOf(entry.id);

  assert.equal(entry.action, 'ADMIN_ACCOUNT_CREATE');
  assert.equal(targetIds.length, 1);
  assert.equal(detail?.role, 'TEAM');
  assert.equal(detail?.teamName, '기획팀');
  assert.ok(((detail?.permissions as string[] | undefined)?.length ?? 0) > 0);
  assert.ok(!JSON.stringify(entry.detail).includes('Boaz!2027'));
  assert.deepEqual(entry.api, { method: 'POST', path: '/api/v1/admin/accounts' });
  assert.deepEqual(entry.requestBody, {
    member_id: 81,
    username: 'boaz_pr_lead',
    password: '(비공개)',
    team_name: '기획팀',
    is_leader: false,
  });
});

test('권한을 바꾸면 더한 권한과 뺀 권한이 남는다', async () => {
  const { call, latest, rowOf } = await setup();
  const before = call<{ data: AdminAccount[] }>('GET', '/api/v1/admin/accounts').data.find(
    (account) => account.admin_id === 6,
  )!;
  const removedKey = before.effective_permissions.find((key) => key !== 'CONTENT_WRITE')!;
  const next = [
    ...before.effective_permissions.filter((key) => key !== removedKey),
    'AUDIT_LOG_READ',
  ];
  call('PUT', '/api/v1/admin/accounts/6/permissions', { permissions: next });
  const entry = latest();
  const { detail } = rowOf(entry.id);

  assert.equal(entry.action, 'PERMISSION_CHANGE');
  assert.deepEqual(detail?.added, ['AUDIT_LOG_READ']);
  assert.deepEqual(detail?.removed, [removedKey]);
});

test('콘텐츠 기록에는 종류·제목과, Body에 올린 파일({ name, url }, 사진만 주소)이 남는다', async () => {
  const { entryOfContent } = await setup();
  const entry = entryOfContent('CONTENT_CREATE', 3);
  const files = entry?.requestBody?.files as { name: string; url: string | null }[] | undefined;

  assert.equal(entry?.detail?.kind, 'ARCHIVE');
  assert.equal(entry?.detail?.label, '공모전 수상작 다시 보기 대시보드');
  assert.deepEqual(entry?.api, { method: 'POST', path: '/api/v1/admin/archiving/projects' });
  // 상세 팝업이 쓰는 모양: { name, url } 배열. 사진 1개는 주소가 있고, PDF 2개는 url이 null이다.
  assert.ok(Array.isArray(files));
  assert.ok(files.every((file) => Object.keys(file).sort().join(',') === 'name,url'));
  assert.deepEqual(
    files.map((file) => [file.name, typeof file.url === 'string' && file.url.startsWith('http')]),
    [
      ['대표이미지.jpg', true],
      ['발표자료.pdf', false],
      ['결과보고서.pdf', false],
    ],
  );
  assert.equal(files[1].url, null);
  assert.equal(files[2].url, null);
});

test('콘텐츠 삭제 기록은 Body가 없고(null), 지운 사진 2장은 기록 원본(detail.files)에 남는다', async () => {
  const { entryOfContent } = await setup();
  const entry = entryOfContent('CONTENT_DELETE', 87);
  const files = entry?.detail?.files as { name: string; url: string | null }[] | undefined;

  assert.deepEqual(entry?.api, {
    method: 'DELETE',
    path: '/api/v1/admin/archiving/activities/87',
  });
  assert.equal(entry?.requestBody, null);
  assert.deepEqual(
    files?.map((file) => [file.name, file.url !== null]),
    [
      ['발표회_01.jpg', true],
      ['발표회_02.jpg', true],
    ],
  );
});

test('응답 항목에는 지운 필드(targets·detailItems·attachments)가 없다', async () => {
  const { db, call } = await setup();
  patchMember(db, call, 71, { major: '통계학과' });
  const items = call<AuditLogPage>('GET', '/api/v1/admin/audit-logs?size=200').items;

  assert.ok(items.length > 0);
  for (const entry of items) {
    for (const key of ['targets', 'detailItems', 'attachments']) {
      assert.ok(!(key in entry), `기록 ${entry.id}에 ${key}가 남아 있다`);
    }
  }
});

// ── requestBody: 기록에 남긴 보낸 값(2026-10-22 감사 로그 API Body 계약) ──

test('배열 본문(행사 참가자 명단)은 명단을 복제하지 않고 인원 수와 ID 목록만 남긴다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter(MOCK_ROUTES, { aroundWrite: recordWrite });
  const call = <T>(method: 'GET' | 'PUT', path: string, body?: unknown) =>
    router.dispatch(db, method, path, body) as T;
  call('PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const latest = () => call<AuditLogPage>('GET', '/api/v1/admin/audit-logs?size=1').items[0];
  const attendeesOf = (eventId: string) =>
    call<Record<string, unknown>[]>('GET', `/api/v1/event-attendees?eventId=${eventId}`);
  const eventId = call<{ id: string }[]>('GET', '/api/v1/events')
    .map((event) => event.id)
    .find((id) => attendeesOf(id).length > 0)!;
  const attendees = attendeesOf(eventId);
  assert.ok(attendees.length > 0);

  call('PUT', `/api/v1/events/${eventId}/attendees`, attendees);
  const entry = latest();
  assert.equal(entry.action, 'EVENT_ATTENDEES_UPDATE');
  assert.deepEqual(entry.requestBody, {
    itemCount: attendees.length,
    ids: attendees.map((attendee) => attendee.id),
  });
  const text = JSON.stringify(entry.requestBody);
  for (const attendee of attendees) assert.ok(!text.includes(String(attendee.name)));
});

async function setupEcho() {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter([...MOCK_ROUTES, ECHO_ROUTE], { aroundWrite: recordWrite });
  const call = <T>(method: 'GET' | 'POST' | 'PATCH' | 'PUT', path: string, body?: unknown) =>
    router.dispatch(db, method, path, body) as T;
  call('PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const latest = () => call<AuditLogPage>('GET', '/api/v1/admin/audit-logs?size=1').items[0];
  return { db, call, latest };
}

test('행사 참가자 추가와 부분 저장 기록은 추가 답변의 열 이름만 남기고 값은 가린다', async () => {
  const { call, latest } = await setup();
  const path = '/api/v1/events/evt_ex_newcomer/attendees';
  const customAnswers = { 연락처: '01012345678', 이메일: 'gildong@example.com' };
  const hidden = { 연락처: '(비공개)', 이메일: '(비공개)' };

  call('POST', path, {
    id: 'att_audit',
    isExternal: true,
    name: '홍길동',
    affiliation: '',
    email: '',
    phone: '',
    status: 'unmarked',
    checkedInAt: '-',
    customAnswers,
  });
  assert.deepEqual(latest().requestBody?.customAnswers, hidden);

  call('PATCH', `${path}/att_audit`, { customAnswers });
  assert.deepEqual(latest().requestBody, { customAnswers: hidden });
  assert.ok(!JSON.stringify(latest()).includes('01012345678'));
});

test('객체 본문 안의 배열·객체에 든 이름·연락처도 (비공개)로 가린다', async () => {
  const { call, latest } = await setupEcho();
  call('PATCH', '/api/v1/test/echo', {
    major: '통계학과',
    contacts: [{ name: '홍길동', phone: '010-1234-5678', relation: '보호자' }],
    profile: { email: 'gildong@example.com', hobby: '등산' },
  });
  assert.deepEqual(latest().requestBody, {
    major: '통계학과',
    contacts: [{ name: '(비공개)', phone: '(비공개)', relation: '보호자' }],
    profile: { email: '(비공개)', hobby: '등산' },
  });
});

test('키 이름이 snake_case이거나 password·token이 들어가면 목록에 없어도 (비공개)로 가린다', async () => {
  const { call, latest } = await setupEcho();
  call('PATCH', '/api/v1/test/echo', {
    major: '통계학과',
    new_password: 'Plain!2027',
    initial_password: 'Plain!2028',
    access_token: 'tok-123',
    phone_number: '01000000000',
    PHONE: '010-1111-1111',
  });
  const entry = latest();
  assert.deepEqual(entry.requestBody, {
    major: '통계학과',
    new_password: '(비공개)',
    initial_password: '(비공개)',
    access_token: '(비공개)',
    phone_number: '01000000000',
    PHONE: '(비공개)',
  });
});

test('POST 기록의 requestBody는 보낸 값 그대로이고, 이름·연락처·이메일은 (비공개)로 가린다', async () => {
  const { call, latest } = await setup();
  const body = {
    name: '홍길동',
    email: 'gildong@example.com',
    phone: '01012345678',
    university: '한국대학교',
    major: '통계학과',
    term: 20,
    track: 'VISUALIZATION',
    status: 'COMPLETED',
  };
  call('POST', '/api/v1/admin/members', body);
  const entry = latest();

  assert.equal(entry.action, 'MEMBER_CREATE');
  assert.deepEqual(entry.requestBody, {
    ...body,
    name: '(비공개)',
    email: '(비공개)',
    phone: '(비공개)',
  });
  const text = JSON.stringify(entry.requestBody);
  assert.ok(!text.includes('홍길동') && !text.includes('gildong') && !text.includes('1234-5678'));
});

test('DELETE 기록의 requestBody는 null이고, 회원 삭제는 지운 회원을 대상으로 남긴다', async () => {
  const { db, call, latest, targetIdsOf } = await setup();
  const memberId = queryAll<{ id: number }>(
    db,
    `SELECT id FROM member
      WHERE id NOT IN (SELECT member_id FROM admin WHERE member_id IS NOT NULL)
        AND id NOT IN (SELECT member_id FROM member_enrollment) LIMIT 1`,
  )[0].id;
  call('DELETE', `/api/v1/admin/members/${memberId}`);
  const entry = latest();

  assert.equal(entry.api?.method, 'DELETE');
  assert.equal(entry.action, 'MEMBER_DELETE');
  assert.deepEqual(targetIdsOf(entry.id), [String(memberId)]);
  assert.equal(entry.requestBody, null);
});

test('기수 일괄 수료는 처리 전 그 기수의 활동 회원 전원을 대상으로, 기수를 내용으로 남긴다', async () => {
  const { db, call, latest, rowOf } = await setup();
  // 27기에서 HOST가 아닌 운영진 계정을 지워 수료 처리가 막히지 않게 한다(1번 계정은 26기라 로그인은 그대로다).
  queryAll(
    db,
    "DELETE FROM admin WHERE role <> 'HOST' AND member_id IN (SELECT id FROM member WHERE term = 27)",
  );
  const activeIds = queryAll<{ id: number }>(
    db,
    "SELECT id FROM member WHERE term = 27 AND status = 'ACTIVE' AND deleted_at IS NULL",
  ).map((row) => String(row.id));
  assert.ok(activeIds.length > 0);

  call('POST', '/api/v1/admin/members/completion', { term: 27 });
  const entry = latest();
  const { targetIds, detail } = rowOf(entry.id);

  assert.equal(entry.action, 'MEMBER_COMPLETE');
  assert.deepEqual([...targetIds].sort(), [...activeIds].sort());
  assert.equal(detail?.term, 27);
});

test('시드의 POST·PATCH·PUT 예시 기록 중 requestBody가 있는 것이 있고, 개인정보 키는 (비공개)다', async () => {
  const { call } = await setup();
  const first = call<AuditLogPage>('GET', '/api/v1/admin/audit-logs?size=200&page=1');
  const pageCount = Math.ceil(first.total / first.size);
  const entries = [first.items];
  for (let page = 2; page <= pageCount; page += 1) {
    entries.push(call<AuditLogPage>('GET', `/api/v1/admin/audit-logs?size=200&page=${page}`).items);
  }
  const writes = entries
    .flat()
    .filter((entry) => ['POST', 'PATCH', 'PUT'].includes(entry.api?.method ?? ''));

  assert.ok(writes.length > 0, '시드에 POST·PATCH·PUT 예시 기록이 있어야 한다');
  // 본문을 받지 않는 API(제출·적용 등)의 예시 기록은 null일 수 있어 한 건 이상만 본다.
  assert.ok(
    writes.some((entry) => entry.requestBody !== null),
    '보낸 값이 채워진 POST·PATCH·PUT 예시 기록이 한 건 이상 있어야 한다',
  );
  for (const entry of writes) {
    for (const key of ['name', 'phone', 'email', 'password']) {
      const value = entry.requestBody?.[key];
      if (value !== undefined) assert.equal(value, '(비공개)', `${entry.api?.path}의 ${key}`);
    }
  }
});

test('비밀번호 변경 기록의 requestBody는 새 비밀번호·현재 비밀번호를 (비공개)로 가린다', async () => {
  const { db, call, latest } = await setup();
  const accountId = queryAll<{ id: number }>(
    db,
    'SELECT id FROM admin WHERE username IS NOT NULL AND id <> 1 LIMIT 1',
  )[0].id;
  call('PATCH', `/api/v1/admin/accounts/${accountId}/password`, {
    new_password: 'New!Pass2027',
    current_password: 'Old!Pass2026',
  });
  const entry = latest();

  assert.equal(entry.action, 'ADMIN_PASSWORD_RESET');
  assert.deepEqual(entry.requestBody, { new_password: '(비공개)', current_password: '(비공개)' });
  assert.ok(!JSON.stringify(entry).includes('New!Pass2027'));
  assert.ok(!JSON.stringify(entry).includes('Old!Pass2026'));
});

test('객체 기본 속성 이름(toString 등)은 감사 액션으로 받지 않는다', async () => {
  const { call } = await setup();

  for (const action of ['toString', 'constructor', 'hasOwnProperty']) {
    expectApiError(() => call('GET', `/api/v1/admin/audit-logs?action=${action}`), 400);
  }
});

test('대상 id 칸이 배열이 아닌 기록이 섞여 있어도 목록 조회가 실패하지 않는다', async () => {
  const { db, call } = await setup();
  const before = call<AuditLogPage>('GET', '/api/v1/admin/audit-logs?size=200').total;
  queryAll(
    db,
    `INSERT INTO audit_log (occurred_at, actor_admin_id, action, target_type, target_ids, ip)
     VALUES ('2026-10-01 10:00:00', 1, 'SCORE_RULE_CREATE', 'SCORE_RULE', '{"id":"x"}', '127.0.0.1')`,
  );

  const page = call<AuditLogPage>('GET', '/api/v1/admin/audit-logs?size=200');

  assert.equal(page.total, before + 1);
});

test('조회 날짜는 달력에 있는 날짜여야 하고, 시작일이 종료일보다 늦으면 400이다', async () => {
  const { call } = await setup();

  expectApiError(() => call('GET', '/api/v1/admin/audit-logs?from=2026-02-30'), 400);
  expectApiError(() => call('GET', '/api/v1/admin/audit-logs?from=2026-10-02&to=2026-10-01'), 400);
});

test('상세 창 파일: 주소에 쿼리 문자열이 붙어도 사진으로 보고, http·https가 아닌 주소는 링크로 쓰지 않는다', () => {
  const files = filesOfBody(
    {
      files: [
        { name: '표지', url: 'https://example.com/a.png?v=2' },
        { name: '위험', url: 'javascript:alert(1)' },
        '이름만.pdf',
        { url: 'https://example.com/no-name.png' },
      ],
    },
    'https://admin.example.com',
  );

  assert.deepEqual(files, [
    { name: '표지', url: 'https://example.com/a.png?v=2', isImage: true },
    { name: '위험', url: null, isImage: false },
    { name: '이름만.pdf', url: null, isImage: false },
  ]);
});

test('상세 칸이 깨진 JSON·배열이거나 대상 id 배열에 문자열이 아닌 값이 섞여도 목록 조회가 실패하지 않는다', async () => {
  const { db, call } = await setup();
  const before = call<AuditLogPage>('GET', '/api/v1/admin/audit-logs?size=200').total;
  queryAll(
    db,
    `INSERT INTO audit_log (occurred_at, actor_admin_id, action, target_type, target_ids, detail, ip) VALUES
       ('2026-10-01 10:00:00', 1, 'SCORE_RULE_CREATE', 'SCORE_RULE', '["a", 3, null]', '{깨짐', '127.0.0.1'),
       ('2026-10-01 10:00:01', 1, 'SCORE_RULE_CREATE', 'SCORE_RULE', 'null', '[1, 2]', '127.0.0.1')`,
  );

  const page = call<AuditLogPage>('GET', '/api/v1/admin/audit-logs?size=200');

  assert.equal(page.total, before + 2);
  assert.ok(
    page.items.every(
      (entry) => entry.requestBody === null || typeof entry.requestBody === 'object',
    ),
  );
});

test('본인 계정을 지운 기록에도 행위자 id와 역할이 남는다', async () => {
  const { db, call, latest } = await setup();
  const [before] = queryAll<{ member_id: number; role: string }>(
    db,
    'SELECT member_id, role FROM admin WHERE id = 2',
  );
  execute(
    db,
    `INSERT INTO admin_permission_override (admin_id, permission, effect, granted_by, created_at) VALUES
       (2, 'ADMIN_ACCOUNT_CREATE_DELETE', 'GRANT', 1, '2026-10-17 10:00:00')`,
  );
  call('PUT', '/api/v1/mock/admin-session', { accountId: 2 });
  call('DELETE', '/api/v1/admin/accounts/2');
  call('PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const entry = latest();
  assert.equal(entry.actorId, 2);
  assert.equal(entry.actorRole, before.role);
  const [row] = queryAll<{ actor_user_id: number }>(
    db,
    'SELECT actor_user_id FROM audit_log WHERE id = ?',
    [entry.id],
  );
  assert.equal(row.actor_user_id, before.member_id);
});

test('BASE 옛 경로의 출결 저장 기록은 삭제된 팀이 아니라 부문 이름으로 찾는다', async () => {
  const { db, call, latest, rowOf } = await setup();
  call('PUT', '/api/v1/base-tracks/base_27_analysis/weeks/1/attendance', { records: [] });
  const { id } = latest();
  assert.equal(rowOf(id).detail?.label, '분석');

  // 이름을 남기지 않은 예전 기록도 지금 트랙에서 이름을 찾는다.
  execute(db, 'UPDATE audit_log SET detail = NULL WHERE id = ?', [id]);
  const found = call<AuditLogPage>(
    'GET',
    `/api/v1/admin/audit-logs?q=${encodeURIComponent('분석')}&size=200`,
  );
  assert.ok(found.items.some((entry) => entry.id === id));
});
