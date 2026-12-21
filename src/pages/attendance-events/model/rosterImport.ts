/**
 * 행사 명단 CSV/붙여넣기 텍스트를 참가자 목록으로 바꾼다.
 * 전화번호 형식이 틀린 행은 가져오지 않고 행 번호와 이유를 함께 돌려준다.
 */

import type { AttendanceEvent, AttendStatus } from '@/entities/event/model/types';
import { validatePhone } from '@/shared/lib/inputFormat';

import { MEMO_LABELS } from './eventFormat';
import type { MemberCheck, MemberMatch } from './memberLookup';
import { isPhoneLabel, normalizeAnswer } from './phoneColumn';

export interface ParsedRosterItem {
  isExternal: boolean;
  name: string;
  affiliation: string;
  email: string;
  phone: string;
  term?: number;
  memo?: string;
  /** 일반 행사형 파일의 행사 열에서 읽은 출결. */
  sessionStatuses?: Record<string, AttendStatus>;
  /** 신입 특칙형·컨퍼런스 파일의 출결 열에서 읽은 출결(컨퍼런스는 1차). */
  status?: AttendStatus;
  /** 컨퍼런스 파일의 2차 출석 확인에서 읽은 출결. */
  secondStatus?: AttendStatus;
  /** 올릴 때 회원 DB에서 찾은 회원(이름·기수가 같은 사람). 있으면 이름·기수·부문을 고칠 수 없다. */
  member?: MemberMatch;
  /** 올릴 때 회원 DB 확인 결과(현재 기수인데 없는 사람을 알리는 데 쓴다). */
  memberCheck?: MemberCheck;
  customAnswers: Record<string, string>;
}

/** 가져오지 않은 행. `row`는 올린 파일에서의 1부터 센 줄 번호(머리글·빈 줄 포함)다. */
export interface RosterRowError {
  row: number;
  reason: string;
}

/**
 * 한 줄을 칸으로 나눈다. 탭이 있으면 탭으로, 없으면 쉼표로 나눈다.
 * 따옴표로 감싼 칸 안의 구분자는 나누지 않고, 칸 안의 `""`는 따옴표 하나로 읽는다(RFC 4180).
 * ponytail: 줄 단위로만 읽는다. 따옴표 칸 안의 줄바꿈은 지원하지 않으며, 필요하면 텍스트 전체를 읽는 파서로 바꾼다.
 */
function splitRosterLine(line: string): string[] {
  const delimiter = line.includes('\t') ? '\t' : ',';
  const tokens: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch !== '"') {
        field += ch;
      } else if (line[i + 1] === '"') {
        field += '"';
        i += 1;
      } else {
        inQuotes = false;
      }
    } else if (ch === '"' && field.trim() === '') {
      inQuotes = true;
      field = '';
    } else if (ch === delimiter) {
      tokens.push(field.trim());
      field = '';
    } else {
      field += ch;
    }
  }
  tokens.push(field.trim());
  return tokens;
}

/** 텍스트의 줄과 첫 줄(머리글 후보), 그리고 첫 줄이 머리글인지를 읽는다. */
export function readRosterHeader(text: string) {
  const lines = text.trim().split(/\r?\n/);
  const rawHeaderTokens = splitRosterLine(lines[0]);

  const hasHeader = rawHeaderTokens.some(
    (t) =>
      t.includes('이름') ||
      t.includes('성명') ||
      t.toLowerCase().includes('name') ||
      t.includes('소속') ||
      isPhoneLabel(t) ||
      t.includes('팀') ||
      t.includes('구분') ||
      t.includes('메일'),
  );
  return { lines, rawHeaderTokens, hasHeader };
}

/** CSV/붙여넣기 텍스트를 그 행사 기준의 참가자 목록으로 바꾼다. */
export function parseRosterText(
  text: string,
  event: Pick<AttendanceEvent, 'customFields' | 'allowExternal'>,
): { rows: ParsedRosterItem[]; errors: RosterRowError[] } {
  const rows: ParsedRosterItem[] = [];
  const errors: RosterRowError[] = [];
  if (!text.trim()) {
    return { rows, errors };
  }

  const { lines, rawHeaderTokens, hasHeader } = readRosterHeader(text);

  const headerMap: Record<number, string> = {};
  if (hasHeader) {
    rawHeaderTokens.forEach((t, i) => {
      headerMap[i] = t;
    });
  }

  // 머리글 후보를 읽을 때 앞쪽 빈 줄을 잘라내므로, 그 줄 수만큼 행 번호를 밀어 원본 파일 기준으로 맞춘다.
  const leadingBlankLines =
    text.slice(0, text.length - text.trimStart().length).split('\n').length - 1;
  const firstDataIndex = hasHeader ? 1 : 0;
  const eventCols = event.customFields || [];

  for (let lineIndex = firstDataIndex; lineIndex < lines.length; lineIndex += 1) {
    const rawLine = lines[lineIndex];
    if (!rawLine.trim()) {
      continue;
    }
    const tokens = splitRosterLine(rawLine);

    if (tokens.length === 0 || !tokens[0]) {
      continue;
    }

    let name = '';
    // 소속을 모르면 비워 둔다(지어낸 값을 넣지 않는다).
    let affiliation = '';
    let email = '';
    let phone = '';
    // 전화번호 열이 여러 개면 첫 번째로 틀린 열의 문구를 담는다. 오류 문구에는 올린 그대로의 값을 보여 준다.
    let phoneError = '';
    let isExt = false;
    let term: number | undefined;
    const memoParts: string[] = [];
    const customAnswers: Record<string, string> = {};

    tokens.forEach((val, idx) => {
      if (!val) {
        return;
      }
      const colHeader = headerMap[idx] || (eventCols[idx] ? eventCols[idx].label : `col_${idx}`);

      if (MEMO_LABELS.includes(colHeader)) {
        memoParts.push(val);
        return;
      }
      // 외부 명단은 하이픈이 든 번호가 많다. 저장은 숫자만 하므로 전화번호 열만 하이픈을 지워서 받는다.
      const isPhoneColumn = isPhoneLabel(colHeader);
      const answer = normalizeAnswer(colHeader, val);
      // 값이 있는데 형식이 틀리거나 하이픈만 남아 비면 그 행은 가져오지 않는다(열마다 검사한다).
      if (isPhoneColumn && !phoneError && (!answer || validatePhone(answer))) {
        phoneError = `전화번호 형식이 올바르지 않습니다 (${colHeader}: ${val})`;
      }
      customAnswers[colHeader] = answer;

      // 전화번호 열은 이름이 정확히 같은 칸에만 쓴다("연락처"가 "연락처 수신 동의"를 덮어쓰지 않게).
      const matchedField = eventCols.find((f) =>
        isPhoneColumn
          ? f.label.toLowerCase() === colHeader.toLowerCase()
          : f.label.toLowerCase() === colHeader.toLowerCase() ||
            colHeader.includes(f.label) ||
            f.label.includes(colHeader),
      );
      if (matchedField) {
        customAnswers[matchedField.id] = answer;
        customAnswers[matchedField.label] = answer;
      }

      if (
        colHeader === '이름' ||
        colHeader.includes('이름') ||
        colHeader.includes('성명') ||
        colHeader.toLowerCase().includes('name')
      ) {
        name = val;
      } else if (colHeader === '기수' || colHeader.includes('기수')) {
        // '27기', '27' 모두 받는다.
        const parsedTerm = Number.parseInt(val.replace(/[^0-9]/g, ''), 10);
        term = Number.isNaN(parsedTerm) ? undefined : parsedTerm;
      } else if (
        colHeader.includes('소속') ||
        colHeader.includes('대학') ||
        colHeader.includes('회사') ||
        colHeader.includes('트랙')
      ) {
        affiliation = val;
      } else if (colHeader.includes('메일') || colHeader.toLowerCase().includes('email')) {
        email = val;
      } else if (isPhoneColumn) {
        phone = answer;
      } else if (colHeader.includes('구분') || colHeader.includes('타입')) {
        isExt = val.includes('외') || val.toLowerCase().includes('ext');
      }
    });

    // 비어 있으면 통과한다(필수 여부는 부르는 쪽이 정한다).
    if (phoneError) {
      errors.push({ row: lineIndex + 1 + leadingBlankLines, reason: phoneError });
      continue;
    }

    if (!name && tokens[0]) {
      name = tokens[0];
    }

    if (name) {
      if (!isExt && event.allowExternal) {
        isExt =
          affiliation.includes('외') ||
          affiliation.includes('카카오') ||
          affiliation.includes('네이버') ||
          affiliation.includes('기업') ||
          !affiliation.includes('기');
      }
      rows.push({
        name,
        affiliation,
        email,
        phone,
        isExternal: isExt,
        term,
        ...(memoParts.length > 0 ? { memo: memoParts.join(' / ') } : {}),
        customAnswers,
      });
    }
  }

  return { rows, errors };
}
