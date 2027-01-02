/** 팀 출결 화면과 API가 함께 쓰는 순수 함수. */
import { sessionKey } from '@/entities/attendance/model/lib';
import type { AttendanceState, AttendanceStatus } from '@/entities/attendance/model/types';
import type { UserProfile } from '@/entities/user/model/types';
import type { Track } from '@/entities/track/model/track';

import type { StudyTeamInfo } from './types';

export function getStudyCell(
  attendance: AttendanceState,
  teamId: string,
  weekNum: number,
  memberKey: string,
): { status: AttendanceStatus; memo?: string } | undefined {
  const record = attendance[sessionKey(`w${weekNum}`, 'study', teamId)];
  const status = record?.statuses?.[memberKey];
  return status ? { status, memo: record?.memos?.[memberKey] } : undefined;
}

/** 팀 카드 제목. 설정한 이름을 그대로 쓰고, 없으면 팀명. ADV는 프로젝트 이름이 보인다. */
export function studyDisplayName(team: Pick<StudyTeamInfo, 'teamName' | 'studyName'>): string {
  return team.studyName || team.teamName;
}

/** BASE 팀 id 접미사. 시드·기존 출결이 이 id를 쓰므로 코드가 바뀌어도 접미사는 그대로 둔다. */
const BASE_TRACK_KEYS: Record<Track, string> = {
  ANALYSIS: 'analysis',
  VISUALIZATION: 'vis',
  ENGINEERING: 'eng',
};

/** BASE 트랙 팀 id. 기수와 트랙으로 정해진다(예: base_27_analysis). */
export function baseTeamId(cohort: number, track: Track): string {
  return `base_${cohort}_${BASE_TRACK_KEYS[track]}`;
}

/** ADV 팀 만들기 창이 넘기는 값. */
export interface CreateAdvTeamInput {
  cohort: number;
  track: Track;
  members: readonly UserProfile[];
  leaderId?: number | null;
  teamName?: string | null;
}
