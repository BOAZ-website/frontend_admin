/**
 * 스터디 점수 현황 표 3개(전체, 멘멘 전체, 일반 전체). 점수는 API(fetchStudyScoreSummary)가 계산하고 여기서는 표시만 한다.
 * 열과 묶는 순서는 이슈 #174와 팀 Notion "스터디 관련 문의 (2가지)"를 따른다.
 */
import { useEffect, useState } from 'react';

import { fetchStudyScoreSummary } from '@/entities/attendance/api/attendanceApi';
import type {
  StudyScoreGroupDto,
  StudyScoreRowDto,
  StudyScoreSummaryResponse,
} from '@/entities/attendance/model/dto';
import type { AttendanceStatus } from '@/entities/attendance/model/types';
import type { StudyPeriod } from '@/entities/study-team/model/dto';
import { getTrackLabel, TRACKS } from '@/entities/track/model/track';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';

import type { StudyScoreView } from '../model/studyScoreView';

interface StudyScoreSummaryProps {
  view: StudyScoreView;
  semester: string | undefined;
  period: StudyPeriod;
  cohort: number;
  /** 바뀌면 다시 읽는다(출결 저장 뒤 점수 반영). */
  refreshKey: unknown;
  reservedPx: number;
}

// 칸 크기·선·바탕은 스터디 팀 출결 표, 글자 색·굵기는 운영지원팀 점수 엑셀(멘멘·일반 스터디 탭, 스터디 집계)을 따른다.
const TH =
  'px-2 py-4 text-center text-sm font-semibold text-[#4b4d52] bg-slate-100 break-keep min-w-[72px]';
const TD = 'px-2 py-4 leading-5 text-center text-sm text-[#4b4d52] whitespace-nowrap';
/** 총 점수 열: 엑셀처럼 머리글과 값을 파랑 굵게. */
const TOTAL_TH = TH.replace('text-[#4b4d52]', 'text-blue-600');
/** 같은 묶음(부문·조·스터디명·기수)을 합친 칸. */
const MERGED_TD = `${TD} bg-white align-middle font-bold text-slate-900`;
const ROW = 'hover:bg-slate-50/70 transition-colors divide-x divide-slate-200';
const EMPTY = <span className="text-slate-200">-</span>;

const formatScore = (value: number | null) =>
  value === null ? EMPTY : String(Math.round(value * 100) / 100);

function RoundCell({ status }: { status: AttendanceStatus | null }) {
  if (status === null) return <td className={TD}>{EMPTY}</td>;
  const isAttended = !['absent', 'excusedAbsent', 'unexcusedAbsent', 'unmarked'].includes(status);
  return (
    <td className={`${TD} ${isAttended ? '' : 'text-rose-600'}`}>{isAttended ? '출석' : '결석'}</td>
  );
}

function TotalCell({ value }: { value: number }) {
  return <td className={`${TD} font-bold text-blue-600`}>{formatScore(value)}</td>;
}

/** 같은 값이 이어지는 줄을 합칠 때 칸 수. 앞 줄과 이어지면 0(칸을 그리지 않음). */
function spanAt<T>(items: readonly T[], index: number, keyOf: (item: T) => string): number {
  const key = keyOf(items[index]!);
  if (index > 0 && keyOf(items[index - 1]!) === key) return 0;
  let span = 1;
  while (index + span < items.length && keyOf(items[index + span]!) === key) span += 1;
  return span;
}

/** 역할 표시: 멘토는 노란 바탕, 팀장은 굵은 글자. */
function NameCell({ name, group }: { name: string; group: StudyScoreGroupDto }) {
  return (
    <td
      className={`${TD} text-slate-900 ${group.isMentor ? 'bg-yellow-100' : ''} ${
        group.isLeader ? 'font-bold' : ''
      }`}
    >
      {name}
    </td>
  );
}

/** 판정 점수를 "스터디 점수"(가점)와 "미이수 감점"으로 나눠 보인다. */
const splitPoints = (points: number | null) => ({
  study: points === null ? null : Math.max(points, 0),
  penalty: points === null ? null : Math.min(points, 0),
});

const linesOf = (rows: readonly StudyScoreRowDto[], kind: StudyScoreGroupDto['studyKind']) =>
  rows.flatMap((row) =>
    row.studyGroups.filter((group) => group.studyKind === kind).map((group) => ({ row, group })),
  );

function MentoringTable({ rows, cohort }: { rows: StudyScoreRowDto[]; cohort: number }) {
  const lines = linesOf(rows, 'MENTORING').sort(
    (a, b) =>
      TRACKS.indexOf(a.group.track) - TRACKS.indexOf(b.group.track) ||
      a.group.name.localeCompare(b.group.name, 'ko'),
  );
  const roundCount = Math.max(7, ...lines.map((line) => line.group.plannedSessions));
  return (
    <table className="w-full text-sm border-collapse">
      <thead>
        <tr className="border-b border-slate-200 divide-x divide-slate-200">
          <th className={TH}>부문</th>
          <th className={TH}>조</th>
          <th className={TH}>이름</th>
          {Array.from({ length: roundCount }, (_, index) => (
            <th key={index} className={TH}>
              {index + 1}회차
            </th>
          ))}
          <th className={TH}>친바 참여 횟수</th>
          <th className={TH}>친바 참여 점수</th>
          <th className={TH}>멘멘 참여 횟수</th>
          <th className={TH}>스터디 점수</th>
          <th className={TH}>미이수 감점</th>
          <th className={TH}>팀장 가점</th>
          <th className={TOTAL_TH}>총 점수</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-200 font-mono">
        {lines.map(({ row, group }, index) => {
          const trackSpan = spanAt(lines, index, (line) => line.group.track);
          const teamSpan = spanAt(lines, index, (line) => line.group.groupId);
          const { study, penalty } = splitPoints(group.points);
          return (
            <tr key={`${group.groupId}-${row.userId}`} className={ROW}>
              {trackSpan > 0 && (
                <td rowSpan={trackSpan} className={MERGED_TD}>
                  {getTrackLabel(group.track, cohort)}
                </td>
              )}
              {teamSpan > 0 && (
                <td rowSpan={teamSpan} className={MERGED_TD}>
                  {group.name}
                </td>
              )}
              <NameCell name={row.name} group={group} />
              {Array.from({ length: roundCount }, (_, round) => (
                <RoundCell key={round} status={group.rounds[round] ?? null} />
              ))}
              <td className={TD}>{group.chinbaPresentCount ?? EMPTY}</td>
              <td className={TD}>{formatScore(group.chinbaPoints)}</td>
              <td className={TD}>{group.presentCount}</td>
              <td className={TD}>{formatScore(study)}</td>
              <td className={TD}>{formatScore(penalty)}</td>
              <td className={TD}>{formatScore(group.leaderBonus)}</td>
              <TotalCell value={group.totalScore} />
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function GeneralTable({ rows }: { rows: StudyScoreRowDto[] }) {
  const lines = linesOf(rows, 'GENERAL').sort((a, b) =>
    a.group.name.localeCompare(b.group.name, 'ko'),
  );
  const roundCount = Math.max(8, ...lines.map((line) => line.group.plannedSessions));
  return (
    <table className="w-full text-sm border-collapse">
      <thead>
        <tr className="border-b border-slate-200 divide-x divide-slate-200">
          <th className={TH}>스터디명</th>
          <th className={TH}>이름</th>
          <th className={TH}>기수</th>
          {Array.from({ length: roundCount }, (_, index) => (
            <th key={index} className={TH}>
              {index + 1}회차
            </th>
          ))}
          <th className={TH}>진행 회차</th>
          <th className={TH}>결석 횟수</th>
          <th className={TH}>스터디 점수</th>
          <th className={TH}>미이수 감점</th>
          <th className={TH}>팀장 가점</th>
          <th className={TOTAL_TH}>총 점수</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-200 font-mono">
        {lines.map(({ row, group }, index) => {
          const teamSpan = spanAt(lines, index, (line) => line.group.groupId);
          const { study, penalty } = splitPoints(group.points);
          return (
            <tr key={`${group.groupId}-${row.userId}`} className={ROW}>
              {teamSpan > 0 && (
                <td rowSpan={teamSpan} className={MERGED_TD}>
                  {group.name}
                </td>
              )}
              <NameCell name={row.name} group={group} />
              <td className={TD}>{row.term}기</td>
              {Array.from({ length: roundCount }, (_, round) => (
                <RoundCell key={round} status={group.rounds[round] ?? null} />
              ))}
              <td className={TD}>{group.confirmedRoundCount}</td>
              <td className={TD}>{group.absentCount}</td>
              <td className={TD}>{formatScore(study)}</td>
              <td className={TD}>{formatScore(penalty)}</td>
              <td className={TD}>{formatScore(group.leaderBonus)}</td>
              <TotalCell value={group.totalScore} />
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function OverallTable({
  rows,
  period,
  cohort,
}: {
  rows: StudyScoreRowDto[];
  period: StudyPeriod;
  cohort: number;
}) {
  const hasMentoring = period === '방학';
  // 열은 스터디(groupId)마다 하나. 이름은 부문 안에서만 겹치지 않으므로, 겹치면 머리글에 부문을 붙인다.
  const generalStudies = [
    ...new Map(linesOf(rows, 'GENERAL').map(({ group }) => [group.groupId, group])).values(),
  ].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const labelOf = (study: StudyScoreGroupDto) =>
    generalStudies.filter((other) => other.name === study.name).length > 1
      ? `${study.name} (${getTrackLabel(study.track, cohort)})`
      : study.name;
  const totalOf = (row: StudyScoreRowDto, pick: (group: StudyScoreGroupDto) => boolean) => {
    const groups = row.studyGroups.filter(pick);
    return groups.length === 0 ? EMPTY : formatScore(groups.reduce((s, g) => s + g.totalScore, 0));
  };
  const termSpan = (index: number) => spanAt(rows, index, (row) => String(row.term));
  return (
    <table className="w-full text-sm border-collapse">
      <thead>
        <tr className="border-b border-slate-200 divide-x divide-slate-200">
          <th className={TH}>기수</th>
          <th className={TH}>이름</th>
          {hasMentoring && <th className={TH}>멘멘</th>}
          {generalStudies.map((study) => (
            <th key={study.groupId} className={TH}>
              {labelOf(study)}
            </th>
          ))}
          <th className={TH}>참여 스터디 수</th>
          <th className={TOTAL_TH}>최종 스터디 점수</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-200 font-mono">
        {rows.map((row, index) => (
          <tr key={row.userId} className={ROW}>
            {termSpan(index) > 0 && (
              <td rowSpan={termSpan(index)} className={MERGED_TD}>
                {row.term}기
              </td>
            )}
            <td className={`${TD} text-slate-900`}>{row.name}</td>
            {hasMentoring && (
              <td className={TD}>{totalOf(row, (group) => group.studyKind === 'MENTORING')}</td>
            )}
            {generalStudies.map((study) => (
              <td key={study.groupId} className={TD}>
                {totalOf(row, (group) => group.groupId === study.groupId)}
              </td>
            ))}
            <td className={TD}>{row.studyGroups.length}</td>
            <TotalCell value={row.totalScore} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function StudyScoreSummary({
  view,
  semester,
  period,
  cohort,
  refreshKey,
  reservedPx,
}: StudyScoreSummaryProps) {
  const [data, setData] = useState<StudyScoreSummaryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isCancelled = false;
    fetchStudyScoreSummary({ semester, period })
      .then((response) => {
        if (isCancelled) return;
        setData(response);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (isCancelled) return;
        setData(null);
        setError(cause instanceof Error ? cause.message : '점수를 불러오지 못했습니다.');
      });
    return () => {
      isCancelled = true;
    };
  }, [semester, period, refreshKey]);

  if (error) return <p className="py-10 text-center text-sm text-red-600">{error}</p>;
  if (!data) return <p className="py-10 text-center text-sm text-slate-500">불러오는 중입니다</p>;

  const rows =
    view === 'MENTORING'
      ? data.rows.filter((row) => row.studyGroups.some((g) => g.studyKind === 'MENTORING'))
      : view === 'GENERAL'
        ? data.rows.filter((row) => row.studyGroups.some((g) => g.studyKind === 'GENERAL'))
        : data.rows;

  return (
    <div className="space-y-2">
      {rows.length === 0 ? (
        <div className="flex min-h-[40vh] items-center justify-center">
          <p className="text-sm text-slate-500">등록된 스터디가 없습니다</p>
        </div>
      ) : (
        <div className="rounded-md border border-slate-200 bg-white overflow-hidden shadow-2xs">
          <ScrollTableBox reservedPx={reservedPx}>
            {view === 'MENTORING' ? (
              <MentoringTable rows={rows} cohort={cohort} />
            ) : view === 'GENERAL' ? (
              <GeneralTable rows={rows} />
            ) : (
              <OverallTable rows={rows} period={period} cohort={cohort} />
            )}
          </ScrollTableBox>
        </div>
      )}
    </div>
  );
}
