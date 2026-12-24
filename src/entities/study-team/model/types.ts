export interface Member {
  id: string;
  /** 회원 id(member.id). 팀장 지정은 이 값으로 한다. */
  userId?: number;
  name: string;
  year: string;
  track?: string;
  /** 그 반기의 병행 부문. 없으면 병행하지 않는다. */
  parallelTrack?: string | null;
}

type StudyPeriodType = '방학 스터디' | '학기 스터디';

export interface StudyTeamInfo {
  id: string;
  /** 팀장인 member.id. 팀장 프로필 조회는 이 FK를 우선 사용한다. */
  leaderId?: number;
  teamName: string;
  studyName: string;
  leaderName: string;
  category: string;
  schedule: string;
  studyType: StudyPeriodType;
  /** 방학 멘멘 스터디 여부. 없으면 일반 스터디로 취급한다. */
  studyKind?: 'MENTORING' | 'GENERAL';
  /** 멘멘 스터디의 부문 코드(Track). */
  track?: string;
  description?: string;
  createdAt: string;
  plannedSessions?: number | null;
  /** 활동 기수. 없으면 기본(현재) 기수로 본다. */
  cohort?: number;
}

/** 반기 명단(ATT-18)의 groups만으로 알 수 있는 스터디 정보. */
export type RosterStudy = Pick<StudyTeamInfo, 'id' | 'teamName' | 'studyName' | 'studyKind'>;
