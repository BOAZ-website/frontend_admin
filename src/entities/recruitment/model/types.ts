/**
 * 리크루팅(모집 공고·지원서 문항·사전 알림 신청) 타입.
 * 키 이름과 값은 백엔드 응답(snake_case) 그대로다. 백엔드 `domain/recruitment/dto/response`가 기준이다.
 */
import type { components } from '@/shared/api/schema';

export const QUESTION_CATEGORIES = ['COMMON', 'ANALYSIS', 'VISUALIZATION', 'ENGINEERING'] as const;
export type QuestionCategory = (typeof QUESTION_CATEGORIES)[number];

export const QUESTION_TYPES = ['TEXT', 'TABLE'] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

type RecruitmentSchema = components['schemas']['RecruitmentResponse'];

/** 관리자 공고 목록과 기수별 조회의 한 건. 백엔드 코드에서 항상 값이 있는 것을 확인한 필드만 Required로 적는다. */
export interface Recruitment extends Required<
  Pick<RecruitmentSchema, 'recruitment_id' | 'term' | 'start_date' | 'end_date' | 'is_active'>
> {
  // start_date·end_date는 'YYYY-MM-DDTHH:mm:ss'(한국 시각, 시간대 표기 없음)다.
  /** 전형 일정. 서버는 항목 모양을 검사하지 않고 보낸 JSON 배열을 그대로 저장한다. */
  schedule: unknown[];
  /** 홍보 책자 PDF 주소. 없으면 키가 빠진다. */
  brochure_url?: RecruitmentSchema['brochure_url'];
}

/** 표 형식 문항의 정의. 서버는 multiple이 boolean인지만 검사하고 나머지는 그대로 저장한다. */
export interface QuestionMetadata {
  multiple?: boolean;
  columns?: string[];
  rows?: string[];
}

type QuestionSchema = components['schemas']['QuestionResponse'];

/**
 * label은 같은 공고 안에서 겹칠 수 없고 20자까지다. order_num은 같은 공고·같은 분류 안에서 겹칠 수 없다.
 * 값이 없는 description은 키가 빠진다.
 */
type QuestionBase = Required<
  Pick<
    QuestionSchema,
    'question_id' | 'label' | 'category' | 'content' | 'order_num' | 'is_required'
  >
> &
  Pick<QuestionSchema, 'description'>;

/** TEXT 문항은 글자 수 제한만, TABLE 문항은 표 정의만 있다. */
export type Question = QuestionBase &
  ({ type: 'TEXT'; limit_length: number } | { type: 'TABLE'; metadata: QuestionMetadata });

/**
 * 사전 알림 신청. 서버가 보관하는 값은 이메일과 신청 시각뿐이다. created_at은 API 함수가 초까지 자른 'YYYY-MM-DDTHH:mm:ss'다.
 * 백엔드 문서에 필수 표시가 없어, 백엔드 코드에서 항상 값이 있는 것을 확인한 필드만 Required로 적는다.
 */
export type Subscription = Required<
  Pick<components['schemas']['SubscriptionResponse'], 'id' | 'email' | 'created_at'>
>;
