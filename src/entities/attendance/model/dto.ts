/**
 * 출결 API의 요청·응답 형태. 백엔드와 맞출 계약의 초안이며, 화면 상태 타입(AttendanceState 등)과는 별개다.
 */
import type { SemesterDto, SemesterWeekDto } from '@/entities/cohort/model/dto';
import type { StudyKind, StudyPeriod, TeamGroup } from '@/entities/study-team/model/dto';
import type { GroupStudyKind } from '@/entities/study-team/model/groupDto';
import type { Track } from '@/entities/track/model/track';

import type { StudyResult } from '@/entities/score-rule/model/studyScore';

import type { AttendanceStatus } from './types';
import type { WeekInfo } from './week';

/** 멘멘 스터디만 '멘멘' | '친바'. 그 외에는 ''. */
export type SubType = '' | '멘멘' | '친바';
export type StatusCounts = Record<AttendanceStatus, number>;

// ───────────────────────────── 기준 데이터 ─────────────────────────────

export interface AttendanceMetaResponse {
  /** 현재 반기와 지난 반기(큰 기수부터). 다음 반기는 넣지 않는다. */
  semesters: SemesterDto[];
  currentSemester: SemesterDto;
  /** 다음 반기. 아직 등록되지 않았으면 출결 생성(BASE·ADV) 때 등록될 반기의 값이다. */
  nextSemester: SemesterDto;
  /** 다음 반기가 아직 DB에 등록되지 않아 생성할 수 있는지 여부. */
  canCreateNextSemester: boolean;
  /** 요청한 반기(생략하면 현재 반기). 아래 weeks·defaultWeekNum이 이 반기 기준이다. */
  semester: SemesterDto;
  tracks: Track[];
  periods: ('방학' | '학기')[];
  weeks: SemesterWeekDto[];
  /** 화면이 처음 보여줄 주차(진행 중 → 마지막 종료 주차). */
  defaultWeekNum: number;
}

// ───────────────────────────── 팀 주차 출결 ─────────────────────────────

export interface AttendanceRecordDto {
  memberId: string;
  subType: SubType;
  status: AttendanceStatus;
  memo: string | null;
}

interface AttachedFileDto {
  url: string;
  name: string | null;
  size: string | null;
}

export interface SessionDto {
  weekNum: number;
  weekLabel: string;
  period: '방학' | '학기';
  weekStatus: WeekInfo['status'];
  submitted: boolean;
  submittedAt: string | null;
  photo: AttachedFileDto | null;
  pdf: AttachedFileDto | null;
  records: AttendanceRecordDto[];
}

export interface SessionSummaryDto {
  weekNum: number;
  weekStatus: WeekInfo['status'];
  submitted: boolean;
  submittedAt: string | null;
  hasPhoto: boolean;
  hasPdf: boolean;
  counts: StatusCounts;
}

export interface AttendanceRecordInput {
  memberId: string;
  subType?: SubType;
  status: AttendanceStatus;
  /** 보내지 않으면 기존 비고를 유지하고, 빈 문자열이나 null이면 지운다. */
  memo?: string | null;
}

/** 첨부 파일. 백엔드 연동 시 multipart로 바꾼다. */
export interface FileUpload {
  /** data URL 또는 이미 올라가 있는 파일 경로·URL. */
  dataUrl: string;
  name: string;
  size?: string;
}

export interface SaveWeekAttendanceRequest {
  records: AttendanceRecordInput[];
}

export interface SubmitWeekRequest {
  records?: AttendanceRecordInput[];
  /** 생략하면 기존 사진 유지, null이면 삭제. */
  photo?: FileUpload | null;
  /** 멘멘 스터디만. 생략하면 기존 PDF 유지, null이면 삭제. */
  pdf?: FileUpload | null;
}

export interface SubmitWeekResponse {
  submittedAt: string;
  /** 이미 제출한 주차를 다시 제출했는지(운영진 수정 후 재제출). */
  resubmitted: boolean;
  session: SessionDto;
}

// ───────────────────────────── 점수 ─────────────────────────────

export interface MemberScoreDto {
  memberId: string;
  userId: number;
  name: string;
  term: number;
  track: string;
  subType: SubType;
  isLeader: boolean;
  weeks: { weekNum: number; status: AttendanceStatus; points: number }[];
  attendedCount: number;
  /** 스터디만. 이 줄에 배정된 판정 점수·친바 가점·팀장 가점. */
  points?: number | null;
  chinba_points?: number | null;
  leader_bonus?: number;
  totalScore: number;
}

export interface TeamScoreDto {
  teamId: string;
  teamName: string;
  group: TeamGroup;
  track: string;
  kind: StudyKind;
  members: MemberScoreDto[];
}

export interface AttendanceScoresResponse {
  semester: SemesterDto;
  rule: { id: string | null; name: string; term: number; version: number };
  teams: TeamScoreDto[];
}

export interface AttendanceScoresQuery {
  /** 생략하면 현재 반기. */
  semester?: string;
  group?: TeamGroup;
  teamId?: string;
  weekNum?: number;
  /** 방학 또는 학기 주차만 계산한다. 생략하면 반기 전체 주차다. */
  period?: StudyPeriod;
}

// ───────────────────────────── 점수표(엑셀 양식) ─────────────────────────────

/** 점수표 기준 팀 구분. BASE 중간·최종은 BASE 트랙 출결, ADV 중간·최종은 ADV 팀 출결로 계산한다. */
export type ScoreSheetGroup = 'BASE' | 'ADV';

/** 회원 한 명의 점수표 행. 아직 데이터가 없는 활동 점수(친바·홍보·과제 등)는 0으로 내려온다. */
export interface ScoreSheetMemberDto {
  /** member.id */
  id: number;
  name: string;
  term: number;
  track: string;
  /** 응답의 weeks와 같은 순서의 주차별 출결 상태. 기록이 없으면 null. */
  statuses: (AttendanceStatus | null)[];
  baseDefaultScore: number;
  lateCount: number;
  lateDeduction: number;
  earlyLeaveCount: number;
  earlyLeaveDeduction: number;
  absentCount: number;
  absentDeduction: number;
  attendanceScore: number;
  baseStudyScore: number;
  chinbaScore: number;
  promoScore: number;
  baseTaskScore: number;
  mtScore: number;
  etcScore: number;
  baseMidScore: number;
  baseFinalRefScore: number;
  advStudyScore: number;
  confScore: number;
  advMidScore: number;
  /** 학기 주차만 집계한 감점. */
  termAttendance?: {
    lateDeduction: number;
    earlyLeaveDeduction: number;
    absentDeduction: number;
  };
  termSessionScore: number;
  finalTaskScore: number;
  termStudyScore: number;
  officerScore: number;
  jointSessionScore: number;
  finalEtcScore: number;
  newRecruitPromoScore: number;
  parallelMidScore: number;
  parallelScore: number;
  parallelAttendance: number;
  /** 병행 포기 여부 표시값. 병행 회원이면 '미연동', 아니면 '-'. */
  parallelGiveup: string;
  baseFinalScore: number;
  advFinalScore: number;
  isTop5: boolean;
}

export interface ScoreSheetResponse {
  semester: SemesterDto;
  group: ScoreSheetGroup;
  /** 점수표의 주차 열. 이 구분의 팀에 출결 세션이 있는 주차만 담는다. */
  weeks: SemesterWeekDto[];
  members: ScoreSheetMemberDto[];
}

// ───────────────────────────── 스터디 점수 현황 ─────────────────────────────
// 백엔드 ATT-72 `rows[].study_groups[]`와 같은 값을 쓰고, 회차별 출결(ATT-48)과 멘토 여부를 함께 준다.

export interface StudyScoreGroupDto {
  groupId: string;
  name: string;
  study_kind: GroupStudyKind;
  track: Track;
  plannedSessions: number;
  /** 진행했거나 진행 중인 회차 수(공식 인정 회차). */
  confirmedRoundCount: number;
  presentCount: number;
  absentCount: number;
  /** 출석률(%) = presentCount / plannedSessions × 100, 반올림 전 값. */
  attendanceRate: number;
  studyResult: StudyResult;
  /** 이수 점수(개근·이수). 미이수면 0, 판정 전이면 null. */
  points: number | null;
  /** 미이수 감점. 미이수가 아니면 0. */
  failPenalty: number;
  /** 멘멘만. 일반 스터디는 null. */
  chinbaPresentCount: number | null;
  chinbaPoints: number | null;
  isLeader: boolean;
  leaderBonus: number;
  isMentor?: boolean;
  /** 1~plannedSessions 회차의 출결. 아직 진행하지 않은 회차는 null. */
  rounds: (AttendanceStatus | null)[];
  /** 서버가 준 그룹 소계(ATT-72 study_groups[].subtotal). */
  totalScore: number;
}

export interface StudyScoreRowDto {
  userId: number;
  name: string;
  term: number;
  track: Track;
  /** 소속 스터디가 없으면 NOT_ASSIGNED. 반기 합계에서는 방학 감점 대상이다. */
  studyStatus: 'ASSIGNED' | 'NOT_ASSIGNED';
  studyGroups: StudyScoreGroupDto[];
  /** 반기 합계에서 유효한 방학 스터디가 0개일 때 감점 값, 그 밖은 0. 반기 진행 중에는 예상값이다. */
  noneCompletedPenalty: number;
  /** 서버가 준 종류별 소계(ATT-72 study_kind_subtotals[]). 미참여 감점은 들어 있지 않다. */
  studyKindSubtotals: Record<GroupStudyKind, number>;
  totalScore: number;
}

export interface StudyScoreSummaryResponse {
  semester: SemesterDto;
  period: StudyPeriod;
  /** 반기 종료 고정 값이면 true, 진행 중 예상 값이면 false. */
  isFinal: boolean;
  rows: StudyScoreRowDto[];
}
