/** 팀 출결 화면과 API가 함께 쓰는 순수 함수. */
import { sessionKey } from '@/entities/attendance/model/lib';
import type { AttendanceState, AttendanceStatus } from '@/entities/attendance/model/types';
import type { UserProfile } from '@/entities/user/model/types';
import type { Track } from '@/entities/track/model/track';

import type { StudyTeamInfo } from './types';

/** 출결 셀 하나의 변경. memberKey는 일반 스터디는 멤버ID, 멘멘 스터디는 "멤버ID:멘멘" / "멤버ID:친바". */
export interface AttendanceChange {
  /** 팀 id (팀 이름은 부문이 다르면 겹칠 수 있다) */
  teamId: string;
  weekNum: number;
  memberKey: string;
  status?: AttendanceStatus;
}

/** 출결 셀 변경을 반영한 새 상태를 돌려준다. 해당 주차 레코드가 없으면 그대로 돌려준다. */
export function applyAttendanceChange(
  attendance: AttendanceState,
  change: AttendanceChange,
): AttendanceState {
  const key = sessionKey(`w${change.weekNum}`, 'study', change.teamId);
  const record = attendance[key];
  if (!record) return attendance;
  return {
    ...attendance,
    [key]: {
      ...record,
      statuses: change.status
        ? { ...record.statuses, [change.memberKey]: change.status }
        : record.statuses,
    },
  };
}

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
