/**
 * 요청 본문·쿼리 검증. 백엔드가 400으로 거절할 입력을 임시 API에서도 똑같이 거절해,
 * 화면이 오류 처리 경로를 미리 갖추도록 한다.
 */
import { PASSWORD_ERROR, validatePassword } from '@/shared/lib/inputFormat';

import { ApiError } from './router';

export type Body = Readonly<Record<string, unknown>>;

const badRequest = (message: string) => new ApiError(400, 'INVALID_INPUT_VALUE', message);

export function readBody(body: unknown): Body {
  if (body === undefined || body === null) return {};
  if (typeof body !== 'object' || Array.isArray(body)) {
    throw badRequest('요청 본문은 JSON 객체여야 합니다.');
  }
  return body as Body;
}

export function requiredString(body: Body, key: string): string {
  const value = body[key];
  if (typeof value !== 'string' || value.trim() === '') {
    throw badRequest(`${key} 값이 필요합니다.`);
  }
  return value.trim();
}

/**
 * 새로 정하는 비밀번호. 앞뒤 공백도 비밀번호의 일부라 지우지 않고, 백엔드 규칙(`validatePassword`)에 맞지 않으면
 * 400 INVALID_INPUT_VALUE로 거절한다. 보내지 않았거나 빈 값이면 undefined다(필수 여부는 부르는 쪽이 정한다).
 */
export function optionalNewPassword(body: Body, key: string): string | undefined {
  const value = body[key];
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') throw badRequest(`${key} 값은 문자열이어야 합니다.`);
  if (validatePassword(value)) throw badRequest(PASSWORD_ERROR);
  return value;
}

/** 필수인 새 비밀번호. 비어 있으면 400, 규칙에 맞지 않아도 400이다. */
export function requiredNewPassword(body: Body, key: string): string {
  const value = optionalNewPassword(body, key);
  if (value === undefined) throw badRequest(`${key} 값이 필요합니다.`);
  return value;
}

/**
 * 로그인·현재 비밀번호 확인에서 받는 비밀번호. 새 비밀번호(`optionalNewPassword`)와 같이 앞뒤 공백을 지우지 않고 그대로 비교한다.
 * 규칙 검사는 하지 않는다(예전에 정한 값을 확인할 뿐이다). 보내지 않았거나 빈 값이면 undefined다.
 */
export function optionalPassword(body: Body, key: string): string | undefined {
  const value = body[key];
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') throw badRequest(`${key} 값은 문자열이어야 합니다.`);
  return value;
}

export function requiredPassword(body: Body, key: string): string {
  const value = optionalPassword(body, key);
  if (value === undefined) throw badRequest(`${key} 값이 필요합니다.`);
  return value;
}

/** 로그인 아이디 길이 상한(백엔드 컬럼과 같다). */
const USERNAME_MAX_LENGTH = 255;

/**
 * 새로 정하는 로그인 아이디(이미 앞뒤 공백을 지운 값). 글자 종류는 제한하지 않지만 255자를 넘거나
 * 줄바꿈(CR·LF)이 있으면 400이다. 한 줄 로그인 칸에는 줄바꿈을 넣을 수 없어 그 아이디로는 로그인할 수 없다.
 */
export function requireValidUsername(username: string): void {
  if (username.length > USERNAME_MAX_LENGTH) {
    throw badRequest(`아이디는 ${USERNAME_MAX_LENGTH}자 이하로 입력해 주세요.`);
  }
  if (/[\r\n]/.test(username)) throw badRequest('아이디에는 줄바꿈을 넣을 수 없습니다.');
}

export function optionalString(body: Body, key: string): string | undefined {
  const value = body[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw badRequest(`${key} 값은 문자열이어야 합니다.`);
  return value.trim();
}

export function optionalNumber(body: Body, key: string): number | undefined {
  const value = body[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw badRequest(`${key} 값은 양의 정수여야 합니다.`);
  }
  return value;
}

/** 회원 id처럼 꼭 있어야 하는 양의 정수. */
export function requiredPositiveInt(body: Body, key: string): number {
  const value = optionalNumber(body, key);
  if (value === undefined) throw badRequest(`${key} 값이 필요합니다.`);
  return value;
}

export function optionalBoolean(body: Body, key: string): boolean | undefined {
  const value = body[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'boolean') throw badRequest(`${key} 값은 true 또는 false여야 합니다.`);
  return value;
}

export function stringArray(body: Body, key: string, { required = false } = {}): string[] {
  const value = body[key];
  if (value === undefined || value === null) {
    if (required) throw badRequest(`${key} 값이 필요합니다.`);
    return [];
  }
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw badRequest(`${key} 값은 문자열 배열이어야 합니다.`);
  }
  return [...new Set(value as string[])];
}

/** 회원 id 목록 같은 양의 정수 배열. 겹치는 값은 하나로 줄인다. */
export function positiveIntArray(body: Body, key: string, { required = false } = {}): number[] {
  const value = body[key];
  if (value === undefined || value === null) {
    if (required) throw badRequest(`${key} 값이 필요합니다.`);
    return [];
  }
  if (!Array.isArray(value) || value.some((item) => !Number.isInteger(item) || item <= 0)) {
    throw badRequest(`${key} 값은 양의 정수 배열이어야 합니다.`);
  }
  return [...new Set(value as number[])];
}

export function oneOf<T extends string>(
  value: string | undefined,
  allowed: readonly T[],
  key: string,
): T | undefined {
  if (value === undefined) return undefined;
  if (!(allowed as readonly string[]).includes(value)) {
    throw badRequest(`${key} 값은 ${allowed.join(', ')} 중 하나여야 합니다.`);
  }
  return value as T;
}

/** 경로·쿼리의 숫자 값. 없으면 undefined, 숫자가 아니면 400. */
export function parsePositiveInt(
  value: string | null | undefined,
  key: string,
): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0)
    throw badRequest(`${key} 값은 양의 정수여야 합니다.`);
  return parsed;
}

/** 주차별 날짜(주차 번호 → YYYY-MM-DD). */
export function weekDatesOf(body: Body, key = 'weekDates'): Record<number, string> | undefined {
  const value = body[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw badRequest(`${key} 값은 {주차 번호: 'YYYY-MM-DD'} 형태여야 합니다.`);
  }
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([week, date]) => {
      const weekNum = Number(week);
      if (!Number.isInteger(weekNum) || weekNum < 1 || weekNum > 16) {
        throw badRequest(`${key}의 주차 번호는 1~16이어야 합니다.`);
      }
      if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        throw badRequest(`${key}의 날짜는 YYYY-MM-DD 형식이어야 합니다.`);
      }
      return [weekNum, date];
    }),
  );
}

export interface FilePayload {
  /** 파일 내용(data URL) 또는 이미 올라가 있는 파일 경로·URL. */
  dataUrl: string;
  name: string;
  size: string | null;
}

/** 첨부 종류별로 받을 수 있는 data URL 머리. */
const DATA_URL_PREFIXES: Readonly<Record<'photo' | 'pdf', string>> = {
  photo: 'data:image/',
  pdf: 'data:application/pdf',
};
/** 이미 올라가 있는 파일의 경로(예: images/study/a.jpg). 스킴(javascript: 등)이 붙은 값은 받지 않는다. */
const RELATIVE_FILE_PATH = /^[\w\-./]+$/;

function isAllowedFileUrl(kind: 'photo' | 'pdf', value: string): boolean {
  if (value.startsWith(DATA_URL_PREFIXES[kind])) return true;
  if (/^https?:\/\//.test(value)) return true;
  return RELATIVE_FILE_PATH.test(value);
}

/**
 * 첨부 파일 본문. 키가 없으면 undefined(변경 없음), null이면 첨부 삭제다.
 * 실제 백엔드는 multipart로 받겠지만, 임시 API는 JSON으로 받기 위해 data URL을 쓴다.
 * 사진은 이미지 data URL, PDF는 PDF data URL이나 http(s) 주소·상대 경로만 받는다.
 */
export function filePayload(body: Body, key: 'photo' | 'pdf'): FilePayload | null | undefined {
  const value = body[key];
  if (value === undefined) return undefined;
  if (value === null) return null;
  const file = readBody(value);
  const dataUrl = requiredString(file, 'dataUrl');
  if (!isAllowedFileUrl(key, dataUrl)) {
    throw badRequest(`${key} 파일 형식이 올바르지 않습니다.`);
  }
  return {
    dataUrl,
    name: requiredString(file, 'name'),
    size: optionalString(file, 'size') ?? null,
  };
}
