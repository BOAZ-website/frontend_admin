import type { AdvLeaderTarget } from '@/entities/attendance/api/advLeaderApi';
import type { Track } from '@/entities/track/model/track';
import { isApiError } from '@/shared/api/apiError';
import { api } from '@/shared/api/client';
import { responseData } from '@/shared/api/responseData';

const groupsPath = '/api/v1/admin/attendance/leader/groups';
type StudyKind = 'MENMEN' | 'GENERAL';
type Scope = 'VACATION' | 'SEMESTER';
export type StudyEntryRow = 'MENMEN' | 'CHINBA' | 'GENERAL';
export type StudyEntryStatus = 'PRESENT' | 'ABSENT_STUDY';

export interface LeaderStudyGroup {
  group_id: number;
  name: string;
  group_type: 'STUDY';
  study_kind: StudyKind;
  /** 멘멘 스터디의 부문. 일반 스터디는 null. */
  track: Track | null;
  planned_sessions: number;
  period_type: Scope;
  season: { season_id: number; name: string };
  suggested_round_no: number | null;
}

export interface LeaderAdvGroup {
  group_id: number;
  name: string;
  group_type: 'ADV_TEAM';
  track: Track;
  season: { season_id: number; name: string };
  /** 이번 주. 반기 기간 밖이면 null. 제출 내용은 advLeaderApi.ts(ATT-68·69)로 읽고 낸다. */
  current_target: AdvLeaderTarget | null;
}

interface StudySubmissionItem {
  enrollment_id: number;
  study_row: StudyEntryRow;
  status: StudyEntryStatus;
}

interface StudyEvidence {
  evidence_id: number;
  content_type: string;
  url: string;
}

export interface LeaderStudyRound {
  group: {
    group_id: number;
    name: string;
    study_kind: StudyKind;
    planned_sessions: number;
  };
  round_no: number;
  suggested_held_on: string | null;
  can_submit: boolean;
  blocked_reason: string | null;
  allowed_statuses: StudyEntryStatus[];
  pdf_required: boolean;
  submission: { version: number | null; status: 'PENDING' | 'CONFIRMED' | null };
  members: {
    enrollment_id: number;
    name: string;
    name_suffix: string | null;
    term: number;
    study_rows: StudyEntryRow[];
    items: Pick<StudySubmissionItem, 'study_row' | 'status'>[];
    present_count: number;
  }[];
  evidences: { photo: StudyEvidence | null; pdf: StudyEvidence | null };
}

async function fetchLeaderGroups(): Promise<(LeaderStudyGroup | LeaderAdvGroup)[]> {
  return responseData(await api.get(groupsPath));
}

/** 담당 그룹(ATT-67) 중 ADV 팀 id. 없거나, 맡은 그룹이 없거나 권한이 회수돼 403이면 null. */
export async function fetchLeaderAdvTeamId(): Promise<string | null> {
  try {
    const advTeam = (await fetchLeaderGroups()).find((group) => group.group_type === 'ADV_TEAM');
    return advTeam ? String(advTeam.group_id) : null;
  } catch (error) {
    if (isApiError(error, { status: 403 })) return null;
    throw error;
  }
}

export async function fetchLeaderAdvGroups(): Promise<LeaderAdvGroup[]> {
  const data = await fetchLeaderGroups();
  return data.filter((group): group is LeaderAdvGroup => group.group_type === 'ADV_TEAM');
}

export async function fetchLeaderStudyGroups(): Promise<LeaderStudyGroup[]> {
  const data = await fetchLeaderGroups();
  return data.filter((group): group is LeaderStudyGroup => group.group_type === 'STUDY');
}

const submissionPath = (groupId: number, roundNo: number) =>
  `${groupsPath}/${groupId}/rounds/${roundNo}/submission`;

export async function fetchLeaderStudyRound(
  groupId: number,
  roundNo: number,
): Promise<LeaderStudyRound> {
  return responseData(await api.get(submissionPath(groupId, roundNo)));
}

export async function submitLeaderStudyRound(
  groupId: number,
  roundNo: number,
  input: {
    version: number | null;
    held_on?: string;
    items: StudySubmissionItem[];
  },
  photo: File | null,
  pdf: File | null,
): Promise<void> {
  const body = new FormData();
  body.append('data', new Blob([JSON.stringify(input)], { type: 'application/json' }));
  if (photo) body.append('photo', photo);
  if (pdf) body.append('pdf', pdf);
  await api.put(submissionPath(groupId, roundNo), body);
}
