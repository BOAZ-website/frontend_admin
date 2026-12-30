/**
 * 리크루팅 관리 API 호출. 화면은 경로를 직접 쓰지 않고 이 함수들을 부른다.
 * 경로는 백엔드 RecruitmentAdminController와 같다. 임시 API도 { status, data }로 감싸 주므로 모두 responseData로 푼다.
 */
import { api } from '@/shared/api/client';
import { invalidApiResponse, responseData } from '@/shared/api/responseData';

import type {
  QuestionCreateItem,
  QuestionIdResponse,
  QuestionIdsResponse,
  QuestionUpdateRequest,
  RecruitmentCreateRequest,
  RecruitmentIdResponse,
  RecruitmentUpdateRequest,
} from '../model/dto';
import type { Question, Recruitment, Subscription } from '../model/types';

const BASE = '/api/v1/admin/recruitment';

async function fetchList<T>(path: string): Promise<T[]> {
  const data = responseData<unknown>(await api.get(path));
  if (!Array.isArray(data)) {
    throw invalidApiResponse();
  }
  return data as T[];
}

/** 지우고 응답의 data가 null인지 본다. */
async function remove(path: string): Promise<void> {
  if (responseData<unknown>(await api.delete(path), 'write') !== null) {
    throw invalidApiResponse('write');
  }
}

/** [REC-ADMIN-02] 모집 공고 목록. 기수가 큰 순서다. */
export function fetchRecruitments(): Promise<Recruitment[]> {
  return fetchList(BASE);
}

/** [REC-02] 기수로 찾는 공고 하나. 공개 API라 공고 조회 권한이 없어도 읽는다. 없으면 404 RECRUITMENT_NOT_FOUND. */
export async function fetchRecruitmentByTerm(term: number): Promise<Recruitment> {
  return responseData(await api.get(`/api/v1/recruitment/${term}`));
}

/** [REC-ADMIN-03] 같은 기수의 공고가 있으면 409 DUPLICATE_TERM으로 거절된다. */
export async function createRecruitment(
  request: RecruitmentCreateRequest,
): Promise<RecruitmentIdResponse> {
  return responseData(await api.post(BASE, request), 'write');
}

/** [REC-ADMIN-04] 보낸 값만 바뀐다. */
export async function updateRecruitment(
  recruitmentId: number,
  request: RecruitmentUpdateRequest,
): Promise<RecruitmentIdResponse> {
  return responseData(await api.patch(`${BASE}/${recruitmentId}`, request), 'write');
}

/** [REC-ADMIN-05] 문항이나 지원자가 있는 공고는 400 RECRUITMENT_HAS_REFERENCES로 거절된다. */
export function deleteRecruitment(recruitmentId: number): Promise<void> {
  return remove(`${BASE}/${recruitmentId}`);
}

/** [REC-ADMIN-07] 한 공고의 문항 전체. 순서 번호 순이다. */
export function fetchQuestions(recruitmentId: number): Promise<Question[]> {
  return fetchList(`${BASE}/${recruitmentId}/questions`);
}

/** [REC-ADMIN-06] 문항을 한 번에 여러 개 등록한다. 하나라도 거절되면 모두 등록되지 않는다. */
export async function createQuestions(
  recruitmentId: number,
  questions: QuestionCreateItem[],
): Promise<QuestionIdsResponse> {
  return responseData(
    await api.post(`${BASE}/questions`, { recruitment_id: recruitmentId, questions }),
    'write',
  );
}

/** [REC-ADMIN-08] 보낸 값만 바뀐다. */
export async function updateQuestion(
  questionId: number,
  request: QuestionUpdateRequest,
): Promise<QuestionIdResponse> {
  return responseData(await api.patch(`${BASE}/questions/${questionId}`, request), 'write');
}

/** [REC-ADMIN-09] 답변이 있는 문항은 400 QUESTION_HAS_ANSWERS로 거절된다. */
export function deleteQuestion(questionId: number): Promise<void> {
  return remove(`${BASE}/questions/${questionId}`);
}

/** [REC-ADMIN-11] 사전 알림 신청 명단. 최근 신청 순이다. */
export async function fetchSubscriptions(): Promise<Subscription[]> {
  const subscriptions = responseData<unknown>(await api.get(`${BASE}/subscriptions`));
  if (
    !Array.isArray(subscriptions) ||
    !subscriptions.every(
      (item: unknown) =>
        typeof item === 'object' &&
        item !== null &&
        'id' in item &&
        Number.isSafeInteger(item.id) &&
        'email' in item &&
        typeof item.email === 'string' &&
        'created_at' in item &&
        typeof item.created_at === 'string',
    )
  ) {
    throw invalidApiResponse();
  }
  // 백엔드는 소수 초(.123456)까지 보내므로 초까지만 남긴다.
  return (subscriptions as Subscription[]).map((item) => ({
    ...item,
    created_at: item.created_at.slice(0, 19),
  }));
}

/** [REC-ADMIN-12] 사전 알림 신청 명단을 모두 지운다. 한 명만 지우는 API는 없다. */
export function deleteAllSubscriptions(): Promise<void> {
  return remove(`${BASE}/subscriptions`);
}
