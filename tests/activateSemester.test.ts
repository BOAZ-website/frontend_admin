import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import type { Season, SeasonArchiveReadiness } from '../src/entities/cohort/model/season';
import {
  archiveBlockMessage,
  confirmAndActivate,
} from '../src/pages/system-semesters/model/activateSemester';
import { ApiError } from '../src/shared/api/apiError';

const READY: SeasonArchiveReadiness = {
  blockReason: null,
  canArchive: true,
  lastWeek: { weekNo: 27, isClosed: true },
  blockingItems: [],
  newbieStudyMissing: [],
};

const seasonOf = (name: string, status: Season['status']): Season => ({
  id: name === '26-2' ? 27 : 28,
  name,
  half: name.endsWith('-1') ? 'H1' : 'H2',
  status,
  baseTerm: name === '26-2' ? 27 : 28,
  advTerm: name === '26-2' ? 26 : 27,
  startDate: '',
  endDate: '',
  isEditable: status === 'DRAFT',
});
const NEXT = seasonOf('27-1', 'DRAFT');
const CURRENT = seasonOf('26-2', 'ACTIVE');

let alerts: string[] = [];
let calls: string[] = [];

beforeEach(() => {
  alerts = [];
  calls = [];
  // 확인 창은 늘 확인을 누른 것으로 본다.
  globalThis.window = {
    confirm: () => true,
    alert: (message: string) => alerts.push(message),
  } as unknown as Window & typeof globalThis;
});

/** 호출 순서를 남기는 가짜 API. activateError를 주면 활성화가 그 오류로 실패한다. */
function actionsWith(readiness: SeasonArchiveReadiness, activateError?: Error) {
  return {
    checkArchive: async ({ name }: Season) => {
      calls.push(`check:${name}`);
      return readiness;
    },
    archive: async ({ name }: Season) => {
      calls.push(`archive:${name}`);
    },
    activate: async ({ name }: Season) => {
      calls.push(`activate:${name}`);
      if (activateError) throw activateError;
    },
  };
}

test('진행 반기가 있으면 종료 점검 → 종료 → 활성화 순서로 부른다', async () => {
  const isChanged = await confirmAndActivate(NEXT, CURRENT, actionsWith(READY));

  assert.equal(isChanged, true);
  assert.deepEqual(calls, ['check:26-2', 'archive:26-2', 'activate:27-1']);
});

test('종료 점검에서 막히면 이유를 알리고 종료·활성화를 부르지 않는다', async () => {
  const blocked: SeasonArchiveReadiness = {
    ...READY,
    canArchive: false,
    lastWeek: { weekNo: 27, isClosed: false },
    blockingItems: [{ reason: 'PENDING', groupName: 'ADV 1팀', weekNo: 15, roundNo: null }],
  };

  const isChanged = await confirmAndActivate(NEXT, CURRENT, actionsWith(blocked));

  assert.equal(isChanged, false);
  assert.deepEqual(calls, ['check:26-2']);
  assert.match(alerts[0], /마지막 27주차가 아직 끝나지 않았습니다/);
  assert.match(alerts[0], /ADV 1팀 15주차: 승인 대기/);
  assert.match(alerts[0], /마지막 주차가 끝난 뒤 다시 활성화해 주세요\./);
  assert.match(alerts[0], /승인 대기는 출결 관리 화면에서 승인 처리한 뒤 다시 활성화해 주세요\./);
  assert.doesNotMatch(alerts[0], /미제출은/);
  // 막힌 것은 종료하려던 진행 반기(26-2)이고, 활성화하지 않은 것은 새 반기(27-1)다.
  assert.match(alerts[0], /^26-2 반기를 종료할 수 없어 27-1 반기를 활성화하지 않았습니다\./);
});

test('진행 반기가 없으면 점검·종료 없이 활성화만 한다', async () => {
  await confirmAndActivate(NEXT, null, actionsWith(READY));

  assert.deepEqual(calls, ['activate:27-1']);
});

test('화면이 이미 종료한 반기를 진행 반기로 알고 있으면 종료를 건너뛰고 활성화한다', async () => {
  const ended: SeasonArchiveReadiness = {
    ...READY,
    blockReason: 'SEASON_ARCHIVED',
    canArchive: false,
  };

  const isChanged = await confirmAndActivate(NEXT, CURRENT, actionsWith(ended));

  assert.equal(isChanged, true);
  assert.deepEqual(calls, ['check:26-2', 'activate:27-1']);
  assert.deepEqual(alerts, []);
});

test('종료한 뒤 활성화만 실패하면 다시 누르라고 알리고, 반기 상태가 바뀌었으므로 true를 돌려준다', async () => {
  const isChanged = await confirmAndActivate(
    NEXT,
    CURRENT,
    actionsWith(READY, new ApiError(400, 'INVALID_INPUT_VALUE', '명단이 비었습니다.')),
  );

  assert.equal(isChanged, true);
  assert.deepEqual(alerts, [
    '명단이 비었습니다.\n\n오류: INVALID_INPUT_VALUE (400)',
    '26-2 반기는 종료되었습니다. 활성화 버튼을 다시 눌러 27-1 반기를 활성화해 주세요.',
  ]);
});

test('종료할 수 있으면 막힘 문구가 없다', () => {
  assert.equal(archiveBlockMessage('26-2', '27-1', READY), null);
});

test('방학 스터디에 들지 않은 신입이 있으면 이름을 보여 묻고, 취소하면 종료·활성화를 부르지 않는다', async () => {
  const warned: SeasonArchiveReadiness = {
    ...READY,
    newbieStudyMissing: [
      { name: '홍길동', term: 27 },
      { name: '김민수98', term: 27 },
    ],
  };
  const asked: string[] = [];
  // 첫 확인(활성화할까요?)은 확인, 신입 경고는 취소.
  globalThis.window = {
    confirm: (message: string) => {
      asked.push(message);
      return asked.length === 1;
    },
    alert: (message: string) => alerts.push(message),
  } as unknown as Window & typeof globalThis;

  const isChanged = await confirmAndActivate(NEXT, CURRENT, actionsWith(warned));

  assert.equal(isChanged, false);
  assert.deepEqual(calls, ['check:26-2']);
  assert.match(asked[1], /신입이 2명/);
  assert.match(asked[1], /- 27기 김민수98/);
  // 감점 값은 점수 규칙에서 바뀌므로 문구에 숫자로 적지 않는다.
  assert.match(asked[1], /'방학 스터디 미참여' 감점/);
  assert.doesNotMatch(asked[1], /\d+점/);
});

test('신입 경고에서 확인하면 그대로 종료하고 활성화한다', async () => {
  const warned: SeasonArchiveReadiness = {
    ...READY,
    newbieStudyMissing: [{ name: '홍길동', term: 27 }],
  };

  const isChanged = await confirmAndActivate(NEXT, CURRENT, actionsWith(warned));

  assert.equal(isChanged, true);
  assert.deepEqual(calls, ['check:26-2', 'archive:26-2', 'activate:27-1']);
});
