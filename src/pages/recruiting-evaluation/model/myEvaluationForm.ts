/**
 * 개인 평가 입력 폼의 규칙(EVL-MY, MY-06~08). 검증·변경 여부·저장 실패 안내를 계산하고, 그리기는 하지 않는다.
 * 문구는 FE 기능명세 v1.1 §4.4~4.6, §8.2~8.3을 따른다.
 */
import { isApiError } from '@/shared/api/apiError';
import { errorCodeLine, formatApiError } from '@/shared/lib/formatApiError';

import type {
  ApplicationStatus,
  EvaluationDecision,
  MyEvaluationDto,
  MyEvaluationInput,
} from './types';

/** 점수 선택지. FE·BE 명세의 score 범위(1~10 정수)를 1점 단위로 둔다. */
export const SCORE_OPTIONS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** 점수 드롭다운 선택지. 맨 앞 '선택'(빈 값)은 점수 없음이다. 점수는 비워도 저장된다(서류 평가 앱과 같음). */
export const SCORE_SELECT_OPTIONS: readonly { value: string; label: string }[] = [
  { value: '', label: '선택' },
  ...SCORE_OPTIONS.map((score) => ({ value: String(score), label: `${score}점` })),
];

/** 드롭다운 값('' 또는 '1'~'10')을 점수로 바꾼다. 빈 값이면 점수 없음(null). */
export const scoreFromSelect = (value: string): number | null =>
  value === '' ? null : Number(value);

/** 입력 중인 내 평가. 판정을 아직 고르지 않았으면 decision이 null이다. */
export interface MyEvaluationDraft {
  decision: EvaluationDecision | null;
  score: number | null;
  memo: string;
  interview_question: string;
}

export const EMPTY_DRAFT: MyEvaluationDraft = {
  decision: null,
  score: null,
  memo: '',
  interview_question: '',
};

/**
 * 저장된 내 평가로 폼을 채운다. 평가가 없으면(null) 빈 폼이고, 점수가 없으면 '선택'(null)으로 둔다.
 * 예전에 판정을 해제해 미정(PENDING)으로 저장된 평가는 판정을 고르지 않은 것으로 두어, 셋 중 하나를 골라야 저장되게 한다.
 */
export function draftFromMyEvaluation(mine: MyEvaluationDto | null): MyEvaluationDraft {
  if (!mine) return EMPTY_DRAFT;
  return {
    decision: mine.decision === 'PENDING' ? null : mine.decision,
    score: mine.score,
    memo: mine.memo ?? '',
    interview_question: mine.interview_question ?? '',
  };
}

/** 저장된 값과 다른지. 다르면 다른 지원자·메뉴로 옮기기 전에 확인한다(§4.5). */
export const isDraftChanged = (draft: MyEvaluationDraft, saved: MyEvaluationDraft): boolean =>
  draft.decision !== saved.decision ||
  draft.score !== saved.score ||
  draft.memo !== saved.memo ||
  draft.interview_question !== saved.interview_question;

/** 필드별 오류 문구. 오류가 없는 필드는 빠진다. */
export interface MyEvaluationErrors {
  decision?: string;
  score?: string;
}

/** 저장 전 검증(§4.4, §7.4). 판정은 필수, 점수는 비워도 되지만 있으면 1~10 정수여야 한다. */
export function validateMyEvaluation(draft: MyEvaluationDraft): MyEvaluationErrors {
  const errors: MyEvaluationErrors = {};
  if (draft.decision === null) errors.decision = '평가 판정을 골라 주세요.';
  if (
    draft.score !== null &&
    !(Number.isInteger(draft.score) && draft.score >= 1 && draft.score <= 10)
  ) {
    errors.score = '점수는 1~10 사이 숫자로 골라 주세요.';
  }
  return errors;
}

/** 검증을 통과한 초안을 저장 요청으로 바꾼다. 네 필드를 모두 보낸다(§4.4). 판정이 없으면 null. */
export function toSaveInput(draft: MyEvaluationDraft): MyEvaluationInput | null {
  if (draft.decision === null) return null;
  return {
    decision: draft.decision,
    score: draft.score,
    memo: draft.memo,
    interview_question: draft.interview_question,
  };
}

/**
 * 저장 실패를 사용자에게 어떻게 알릴지(§4.6, §8.2~8.3). 오류 코드로 고르고 서버 문구는 분기에 쓰지 않는다.
 * leave가 true면 안내 뒤 평가 화면을 닫고 목록으로 돌아간다. 입력한 값은 어느 경우에도 지우지 않는다.
 */
export interface SaveFailureNotice {
  message: string;
  leave: boolean;
}

export function saveFailureNoticeOf(
  error: unknown,
  applicantStatus: ApplicationStatus,
): SaveFailureNotice {
  const code = isApiError(error) ? error.code : null;
  // 화면이 고른 문구에도 오류 코드·상태 줄을 붙인다(R10-11).
  const withCode = (message: string): string => {
    const line = errorCodeLine(error);
    return line ? `${message}\n\n오류: ${line}` : message;
  };
  if (code === 'ACCESS_DENIED') {
    return { message: withCode('이 지원서를 평가할 권한이 없습니다.'), leave: false };
  }
  if (code === 'APPLICATION_NOT_FOUND') {
    return { message: withCode('지원서를 찾을 수 없어 목록으로 돌아갑니다.'), leave: true };
  }
  if (code === 'INVALID_INPUT_VALUE') {
    // 서버가 DRAFT 여부를 따로 알려 주지 않으므로 화면이 아는 지원서 상태로 문구를 고른다(§8.2 주의).
    return applicantStatus === 'DRAFT'
      ? {
          message: withCode('제출을 마친 지원서만 평가할 수 있어 목록으로 돌아갑니다.'),
          leave: true,
        }
      : {
          message: withCode('점수나 판정이 올바르지 않습니다. 확인한 뒤 다시 저장해 주세요.'),
          leave: false,
        };
  }
  // 시간 초과·연결 실패는 이미 저장됐을 수 있어 공통 문구(반영 여부 확인 안내)를 그대로 쓴다(R10-3).
  return {
    message:
      isApiError(error) && error.status > 0
        ? withCode('평가를 저장하지 못했습니다. 다시 시도해 주세요.')
        : formatApiError(error),
    leave: false,
  };
}

/** 저장하지 않은 평가가 있을 때 다른 지원자·메뉴로 옮기기 전 확인 문구. 확인이면 저장하고 옮기고, 취소면 머문다. */
export const UNSAVED_EVALUATION_MESSAGE =
  '저장하지 않은 평가가 있습니다. 저장하고 옮길까요?\n취소하면 이 화면에 머뭅니다.';
