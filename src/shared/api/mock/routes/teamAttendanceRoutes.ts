/**
 * 팀의 주차 출결 API(옛 경로). 그룹 자체의 조회와 구성은 groupRoutes.ts(ATT-24~32)가, 스터디 출결은 studyAttendanceRoutes.ts가 맡는다.
 *   GET  /api/v1/adv-teams/attendance                   ADV 팀마다 팀원과 주차별 출결(scope=entry면 출결 입력 탭에서 볼 팀만)
 *   PUT  .../:teamId/weeks/:weekNum/attendance          출결·비고 저장(제출 전 임시 저장, 운영진의 수정)
 *   POST .../:teamId/weeks/:weekNum/submit              출결 + 활동 사진 + PDF를 한 번에 제출(재제출 가능)
 * 쓰기는 ADV와 BASE가 같은 경로 구조를 쓴다. ADV는 요청자의 담당 그룹 판정(groupEntry.ts)을 거친다. 로그인하지 않았으면 401이다.
 */
import type { Database } from 'sql.js';

import type { SubmitWeekResponse } from '@/entities/attendance/model/dto';
import type { AttendanceStatus } from '@/entities/attendance/model/types';
import { saveAttendanceRecord } from '@/entities/study-team/api/teamRepository';
import type { TeamApiGroup, TeamAttendanceDto } from '@/entities/study-team/model/dto';
import { execute, queryAll } from '@/shared/db/createDatabase';
import { localDateTime } from '@/shared/lib/date';
import { toFilePath } from '@/shared/lib/file';
import { toImagePath } from '@/shared/lib/imagePath';

import { checkGroupEntryWrite, entryTeamFilter } from '../groupEntry';
import {
  ATTENDANCE_STATUSES,
  currentSemester,
  findTeam,
  findSemesterWeek,
  listMembers,
  listTeams,
  loadSessions,
  MENTORING_SUB_TYPES,
  type SubType,
  TEAM_PATHS,
  type TeamDto,
  weekIdOf,
} from '../queries';
import { ApiError, type MockRequest, type MockRoute } from '../router';
import {
  type Body,
  filePayload,
  type FilePayload,
  oneOf,
  parsePositiveInt,
  readBody,
  requiredString,
} from '../validate';
import { requireAny } from './adminAccountRoutes';

/** 화면에 보이는 형식(YYYY-MM-DD HH:MM)의 현재 시각. 시드 데이터와 같은 형식이다. */
export function nowStamp(): string {
  return localDateTime().slice(0, 16);
}

interface RecordInput {
  memberId: string;
  subType: SubType;
  status: AttendanceStatus;
  memo: string | null | undefined;
}

interface WeekContext {
  team: TeamDto;
  weekId: string;
  weekNum: number;
}

function resolveWeekContext(db: Database, request: MockRequest, group: TeamApiGroup): WeekContext {
  const team = findTeam(db, request.params.teamId, group);
  const weekNum = parsePositiveInt(request.params.weekNum, 'weekNum') as number;
  // 주차 진행 상태는 팀이 출결을 진행하는 반기의 값을 따른다.
  const week = findSemesterWeek(db, team.seasonId, weekNum);
  if (week.status === 'UPCOMING') {
    throw new ApiError(
      409,
      'WEEK_NOT_OPEN',
      `${week.label}는 아직 열리지 않아 출결을 입력할 수 없습니다.`,
    );
  }
  // 그룹·주차 검증 뒤에 요청자 판정을 한다(설계 5.5). BASE는 출결 입력 탭이 없어 판정하지 않는다.
  if (group === 'ADV') checkGroupEntryWrite(db, team, week);
  return { team, weekId: weekIdOf(db, weekNum), weekNum };
}

function parseRecords(db: Database, team: TeamDto, body: Body): RecordInput[] {
  const raw = body.records;
  if (raw === undefined) return [];
  if (!Array.isArray(raw))
    throw new ApiError(400, 'INVALID_INPUT_VALUE', 'records 값은 배열이어야 합니다.');

  const memberIds = new Set(listMembers(db, team).map((member) => member.id));
  const allowedSubTypes: readonly SubType[] =
    team.kind === 'MENTORING' ? ['', ...MENTORING_SUB_TYPES] : [''];
  return raw.map((item) => {
    const record = readBody(item);
    const memberId = requiredString(record, 'memberId');
    if (!memberIds.has(memberId)) {
      throw new ApiError(400, 'MEMBER_NOT_IN_TEAM', `팀원이 아닌 사람의 출결입니다: ${memberId}`);
    }
    const subType = (typeof record.subType === 'string' ? record.subType : '') as SubType;
    if (!allowedSubTypes.includes(subType)) {
      throw new ApiError(
        400,
        'INVALID_SUB_TYPE',
        '멘멘/친바 구분은 멘멘 스터디에서만 쓸 수 있습니다.',
      );
    }
    const memo = record.memo;
    if (memo !== undefined && memo !== null && typeof memo !== 'string') {
      throw new ApiError(400, 'INVALID_INPUT_VALUE', 'memo 값은 문자열이어야 합니다.');
    }
    return {
      memberId,
      subType,
      status: oneOf(
        requiredString(record, 'status'),
        ATTENDANCE_STATUSES,
        'status',
      ) as AttendanceStatus,
      memo: memo as string | null | undefined,
    };
  });
}

function ensureSession(db: Database, teamId: string, weekId: string): { submitted: boolean } {
  execute(db, 'INSERT OR IGNORE INTO attendance_sessions (team_id, week_id) VALUES (?, ?)', [
    teamId,
    weekId,
  ]);
  const row = queryAll<{ submitted: number }>(
    db,
    'SELECT submitted FROM attendance_sessions WHERE team_id = ? AND week_id = ?',
    [teamId, weekId],
  )[0];
  return { submitted: row.submitted === 1 };
}

/** 보낸 줄만 바꾼다(보내지 않은 팀원의 기록은 그대로). memo를 보내지 않으면 기존 비고를 유지한다. */
function writeRecords(
  db: Database,
  teamId: string,
  weekId: string,
  records: readonly RecordInput[],
): void {
  records.forEach((record) =>
    saveAttendanceRecord(db, {
      ...record,
      teamId,
      weekId,
      memo: record.memo === undefined ? undefined : record.memo?.trim() || null,
    }),
  );
}

function writePhoto(db: Database, teamId: string, weekId: string, photo: FilePayload | null): void {
  let imageId: number | null = null;
  if (photo) {
    execute(
      db,
      'INSERT INTO images (path, url, original_name, size_label) VALUES (?, NULL, ?, ?)',
      [toImagePath(photo.dataUrl), photo.name, photo.size],
    );
    imageId = queryAll<{ id: number }>(db, 'SELECT last_insert_rowid() AS id')[0].id;
  }
  execute(db, 'UPDATE attendance_sessions SET image_id = ? WHERE team_id = ? AND week_id = ?', [
    imageId,
    teamId,
    weekId,
  ]);
}

function writePdf(db: Database, team: TeamDto, weekId: string, pdf: FilePayload | null): void {
  if (pdf && team.kind !== 'MENTORING') {
    throw new ApiError(400, 'PDF_NOT_ALLOWED', 'PDF 자료는 멘멘 스터디만 첨부할 수 있습니다.');
  }
  execute(
    db,
    'UPDATE attendance_sessions SET pdf_url = ?, pdf_name = ?, pdf_size = ? WHERE team_id = ? AND week_id = ?',
    [pdf ? toFilePath(pdf.dataUrl) : null, pdf?.name ?? null, pdf?.size ?? null, team.id, weekId],
  );
}

function currentSession(db: Database, context: WeekContext) {
  return loadSessions(db, context.team, context.weekNum)[0];
}

function attendanceRoutesFor(group: TeamApiGroup): MockRoute[] {
  const base = `${TEAM_PATHS[group]}/:teamId/weeks/:weekNum`;

  return [
    {
      method: 'PUT',
      pattern: `${base}/attendance`,
      summary: '주차 출결·비고 저장(제출 전 임시 저장 또는 운영진 수정). 보낸 팀원 줄만 바뀐다',
      handler: (request) => {
        const { db } = request;
        const context = resolveWeekContext(db, request, group);
        const records = parseRecords(db, context.team, readBody(request.body));
        ensureSession(db, context.team.id, context.weekId);
        writeRecords(db, context.team.id, context.weekId, records);
        return currentSession(db, context);
      },
    },
    {
      method: 'POST',
      pattern: `${base}/submit`,
      summary:
        '주차 출결 제출: records·photo·pdf(멘멘 스터디)를 한 요청으로 저장하고 제출 완료로 표시(재제출 가능)',
      handler: (request) => {
        const { db } = request;
        const context = resolveWeekContext(db, request, group);
        const body = readBody(request.body);
        const records = parseRecords(db, context.team, body);
        const photo = filePayload(body, 'photo');
        const pdf = filePayload(body, 'pdf');

        // 이미 제출한 주차도 다시 제출할 수 있다(운영진이 수정한 뒤 재제출). HOST의 마감 주차 수정은 resolveWeekContext가 막는다.
        const resubmitted = ensureSession(db, context.team.id, context.weekId).submitted;
        writeRecords(db, context.team.id, context.weekId, records);
        if (photo !== undefined) writePhoto(db, context.team.id, context.weekId, photo);
        if (pdf !== undefined) writePdf(db, context.team, context.weekId, pdf);

        const session = currentSession(db, context);
        if (session.records.length === 0) {
          throw new ApiError(400, 'EMPTY_ATTENDANCE', '제출할 출결 대상이 없습니다.');
        }
        const submittedAt = nowStamp();
        execute(
          db,
          'UPDATE attendance_sessions SET submitted = 1, submitted_at = ? WHERE team_id = ? AND week_id = ?',
          [submittedAt, context.team.id, context.weekId],
        );
        const response: SubmitWeekResponse = {
          submittedAt,
          resubmitted,
          session: currentSession(db, context),
        };
        return response;
      },
    },
  ];
}

// shortcut: ADV 출결을 팀마다 통째로 준다. ADV 출결 기록을 명세 경로로 옮기면(#372) 지운다.
const advAttendanceRoute: MockRoute = {
  method: 'GET',
  pattern: `${TEAM_PATHS.ADV}/attendance`,
  summary:
    'ADV 팀마다 팀원과 주차별 출결(모든 반기). scope=entry면 현재 반기에서 요청자가 출결 입력 탭에 볼 수 있는 팀만',
  handler: ({ db, query }): TeamAttendanceDto[] => {
    const isEntry = query.get('scope') === 'entry';
    // 전체 조회는 ADV 그룹 목록(ATT-24)과 같은 권한을 요구한다. entry는 아래 필터가 거른다.
    if (!isEntry) requireAny(db, 'ATTENDANCE_GROUP_WRITE', 'ATTENDANCE_ADV_READ');
    const teams = isEntry
      ? listTeams(db, { group: 'ADV', semesterCohort: currentSemester(db).cohort }).filter(
          entryTeamFilter(db),
        )
      : listTeams(db, { group: 'ADV' });
    return teams.map((team) => ({
      teamId: team.id,
      members: listMembers(db, team),
      sessions: loadSessions(db, team),
    }));
  },
};

export const teamAttendanceRoutes: MockRoute[] = [
  advAttendanceRoute,
  ...(['ADV', 'BASE'] as const).flatMap(attendanceRoutesFor),
];
