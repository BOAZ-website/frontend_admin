/**
 * 리크루팅 관리 API의 요청·응답 본문. 백엔드 `domain/recruitment/dto/request`가 기준이다.
 */
import type { components } from '@/shared/api/schema';

import type { QuestionMetadata } from './types';

type Schemas = components['schemas'];

// 일정과 표 정의는 생성한 타입이 unknown이라 화면이 쓰는 모양으로 좁혀 적는다.
export type RecruitmentCreateRequest = Omit<Schemas['RecruitmentCreateRequest'], 'schedule'> & {
  schedule: unknown[];
};

/** 보낸 값만 바뀐다. brochure_url은 null을 보내면 지운다. */
export type RecruitmentUpdateRequest = Omit<
  Schemas['RecruitmentUpdateRequest'],
  'schedule' | 'brochure_url'
> & { schedule?: unknown[]; brochure_url?: string | null };

export type RecruitmentIdResponse = Required<
  Pick<Schemas['RecruitmentIdResponse'], 'recruitment_id'>
>;

/** TEXT는 limit_length, TABLE은 metadata가 있어야 한다(없으면 400 MISSING_PARAMETER). */
export type QuestionCreateItem = Omit<Schemas['QuestionItemRequest'], 'metadata'> & {
  metadata?: QuestionMetadata;
};

/**
 * 보낸 값만 바뀐다. description·limit_length·metadata는 null을 보내면 지운다.
 * type을 바꿀 때는 새 유형에 맞는 limit_length(TEXT)나 metadata(TABLE)를 함께 보내야 한다.
 */
export type QuestionUpdateRequest = Omit<
  Schemas['QuestionUpdateRequest'],
  'description' | 'limit_length' | 'metadata'
> & {
  description?: string | null;
  limit_length?: number | null;
  metadata?: QuestionMetadata | null;
};

export type QuestionIdsResponse = Required<Pick<Schemas['QuestionIdsResponse'], 'ids'>>;

export type QuestionIdResponse = Required<Pick<Schemas['QuestionIdResponse'], 'question_id'>>;
