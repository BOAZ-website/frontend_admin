/**
 * 행사 명단 CSV/붙여넣기 텍스트를 참가자 목록으로 바꾼다.
 * 전화번호 형식이 틀린 행은 가져오지 않고 행 번호와 이유를 함께 돌려준다.
 */

import type { AttendanceEvent, AttendStatus } from '@/entities/event/model/types';
import { BLANK_CELL, unguardCsvText } from '@/shared/lib/csv';
import { validatePhone } from '@/shared/lib/inputFormat';

import { MEMO_LABELS } from './eventFormat';
import type { MemberCheck, MemberMatch } from './memberLookup';
import { isPhoneLabel, normalizeAnswer, ownPhoneLabelOf } from './phoneColumn';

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
  /** 이 행부터 파일 끝까지 읽지 못했다. */
  skipsRest?: true;
}

/** 칸의 첫 글자에서 열린 따옴표 칸. 구분자를 정할 때 그 안의 글자를 빼는 데 쓴다. */
const QUOTED_FIELD = /(^|[,\t]) *"(?:[^"]|"")*"/gm;

/**
 * 텍스트를 줄(레코드)과 칸으로 나눈다(RFC 4180). 구분자는 따옴표 밖의 첫 줄에 탭이 있으면 탭, 없으면 쉼표다.
 * 따옴표로 감싼 칸의 구분자와 줄바꿈은 나누지 않고 `""`는 따옴표 하나로 읽으며, 빈 줄은 뺀다.
 * 따옴표가 닫히지 않았거나, 여러 줄에 걸친 칸이 닫힌 뒤에 글자가 이어지면 그 줄부터 읽지 않고 `brokenLine`에 알린다.
 * `line`, `brokenLine`은 파일에서 1부터 센 줄 번호다.
 * `blanks`는 빈 값 표시 `-`가 적힌 칸의 순번이다. 사용자가 적은 글자 `-`는 `'-`로 나가므로 `'`를 지우기 전에 가린다.
 */
function readRosterRecords(text: string) {
  const source = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  // 따옴표 칸은 `"`로 줄인다. 다 지우면 모든 칸이 따옴표인 줄이 탭만 남아 빈 줄로 보인다.
  const firstLine = source
    .replace(QUOTED_FIELD, '$1"')
    .split('\n')
    .find((line) => line.trim());
  const delimiter = firstLine?.includes('\t') ? '\t' : ',';

  const records: { line: number; tokens: string[]; blanks: Set<number> }[] = [];
  let tokens: string[] = [];
  let blanks = new Set<number>();
  let field = '';
  let inQuotes = false;
  let line = 1;
  let recordLine = 1;
  let quoteLine = 1;
  const endField = () => {
    if (field.trim() === BLANK_CELL.plain) blanks.add(tokens.length);
    tokens.push(unguardCsvText(field).trim());
    field = '';
  };
  const endRecord = () => {
    endField();
    if (tokens.some(Boolean)) records.push({ line: recordLine, tokens, blanks });
    tokens = [];
    blanks = new Set();
  };

  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '\n') line += 1;
    if (inQuotes) {
      if (ch !== '"') {
        field += ch;
      } else if (source[i + 1] === '"') {
        field += '"';
        i += 1;
      } else {
        inQuotes = false;
        let next = i + 1;
        while (source[next] === ' ') next += 1;
        if (quoteLine !== line && ![delimiter, '\n', undefined].includes(source[next])) {
          return { records, brokenLine: recordLine };
        }
      }
    } else if (ch === '"' && field.trim() === '') {
      inQuotes = true;
      quoteLine = line;
      field = '';
    } else if (ch === delimiter) {
      endField();
    } else if (ch === '\n') {
      endRecord();
      recordLine = line;
    } else {
      field += ch;
    }
  }
  if (inQuotes) return { records, brokenLine: recordLine };
  endRecord();
  return { records, brokenLine: undefined };
}

/** 텍스트의 줄과 첫 줄(머리글 후보), 그리고 첫 줄이 머리글인지를 읽는다. */
export function readRosterHeader(text: string) {
  const { records, brokenLine } = readRosterRecords(text);
  const rawHeaderTokens = records[0]?.tokens ?? [];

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
  return { records, brokenLine, rawHeaderTokens, hasHeader };
}

/** CSV/붙여넣기 텍스트를 그 행사 기준의 참가자 목록으로 바꾼다. */
export function parseRosterText(
  text: string,
  event: Pick<AttendanceEvent, 'customFields' | 'allowExternal'>,
): { rows: ParsedRosterItem[]; errors: RosterRowError[] } {
  const rows: ParsedRosterItem[] = [];
  const errors: RosterRowError[] = [];
  const { records, brokenLine, rawHeaderTokens, hasHeader } = readRosterHeader(text);

  const headerMap: Record<number, string> = {};
  if (hasHeader) {
    rawHeaderTokens.forEach((t, i) => {
      headerMap[i] = t;
    });
  }

  const headerLabels = new Set(Object.values(headerMap).map((label) => label.toLowerCase()));
  const eventCols = event.customFields || [];
  // 본인 번호 열은 하나만 고른다. "비상연락처" 같은 다른 번호 열은 본인 번호로 읽지 않는다.
  const ownPhoneLabel = ownPhoneLabelOf(Object.values(headerMap));

  for (const { line, tokens, blanks } of records.slice(hasHeader ? 1 : 0)) {
    if (!tokens[0]) {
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
      // 하이픈만 있는 전화번호는 아래에서 오류로 알리므로 빈 값으로 넘기지 않는다.
      if (blanks.has(idx) && !isPhoneLabel(colHeader) && colHeader !== '이름') {
        return;
      }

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
      // 비슷한 이름으로 잇는 것은 파일에 제 열이 없는 필드만이고, 순번 열('번호')은 잇지 않는다("전화번호"에 순번이 들어간다).
      const matchedField =
        eventCols.find((f) => f.label.toLowerCase() === colHeader.toLowerCase()) ??
        (isPhoneColumn || colHeader === '번호'
          ? undefined
          : eventCols.find(
              (f) =>
                !headerLabels.has(f.label.toLowerCase()) &&
                (colHeader.includes(f.label) || f.label.includes(colHeader)),
            ));
      if (matchedField) {
        customAnswers[matchedField.id] = answer;
        customAnswers[matchedField.label] = answer;
      }

      // '이름' 열이 있으면 "팀 이름" 같은 다른 열은 이름으로 읽지 않는다.
      if (
        colHeader === '이름' ||
        (!headerLabels.has('이름') &&
          (colHeader.includes('이름') ||
            colHeader.includes('성명') ||
            colHeader.toLowerCase().includes('name')))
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
        if (!ownPhoneLabel || colHeader === ownPhoneLabel) phone = answer;
      } else if (colHeader.includes('구분') || colHeader.includes('타입')) {
        isExt = val.includes('외') || val.toLowerCase().includes('ext');
      }
    });

    // 비어 있으면 통과한다(필수 여부는 부르는 쪽이 정한다).
    if (phoneError) {
      errors.push({ row: line, reason: phoneError });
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
  if (brokenLine !== undefined) {
    errors.push({
      row: brokenLine,
      reason: '따옴표가 닫히지 않았거나 잘못 놓였습니다. 이 줄부터는 가져오지 않았습니다.',
      skipsRest: true,
    });
  }

  return { rows, errors };
}
