import { weekStatusOf, type WeekInfo } from '@/entities/attendance/model/week';
import { getTrackLabel, TRACKS, type Track } from '@/entities/track/model/track';

/** ADV 출결 관리 목록의 부문 이름. 이 목록에서만 기수와 상관없이 분석을 "AI (분석)"으로 쓴다. */
export const advTrackName = (track: Track): string =>
  track === 'ANALYSIS' ? 'AI (분석)' : getTrackLabel(track, null);

/** 부문 전체 칸과 그 화면의 제목. */
export const advTrackViewTitle = (track: Track): string =>
  `${track === 'ANALYSIS' ? 'AI' : advTrackName(track)} 출석 현황`;

/** 부문 전체 칸을 고른 값. 팀 id 자리에 저장하므로 팀 id와 겹치지 않게 앞말을 붙인다. */
export const advTrackViewId = (track: Track): string => `TRACK:${track}`;

export const advTrackOfViewId = (viewId: string): Track | undefined =>
  TRACKS.find((track) => advTrackViewId(track) === viewId);

/** 부문 전체에서 입력하는 주차: 팀장 입력이 시작되기 전. 팀장 입력을 열지 않은 반기(null)는 모든 주차다. */
export const isAdvDirectWeek = (weekNum: number, leaderEntryFromWeek: number | null): boolean =>
  weekNum !== 0 && (leaderEntryFromWeek === null || weekNum < leaderEntryFromWeek);

/** 부문 전체에서 수정 버튼으로 고치는 주차: 직접 입력 구간의 지난 주차. 진행 중 주차는 버튼 없이 바로 고른다. */
export const isAdvTrackWeekCorrectable = (
  weeks: readonly WeekInfo[],
  weekNum: number,
  leaderEntryFromWeek: number | null,
): boolean =>
  isAdvDirectWeek(weekNum, leaderEntryFromWeek) && weekStatusOf(weeks, weekNum) === 'CLOSED';

/** ADV 줄의 부문은 회원의 본래 부문이 아니라 팀의 부문이다. 병행 회원은 팀마다 부문이 다르다(ATT-41). */
export function withTeamTrack<Row extends { teamId: string; track: string }>(
  rows: readonly Row[],
  teams: readonly { id: string; track?: string }[],
): Row[] {
  const trackOf = new Map(teams.map((team) => [team.id, team.track]));
  return rows.map((row) => ({ ...row, track: trackOf.get(row.teamId) ?? row.track }));
}
