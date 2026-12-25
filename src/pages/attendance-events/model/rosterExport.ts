import type { AttendanceEvent, AttendeeRecord, AttendStatus } from '@/entities/event/model/types';
import { BLANK_CELL, buildCsv, type CsvCell } from '@/shared/lib/csv';
import { formatPhone } from '@/shared/lib/inputFormat';

import { isBaseColumnHidden } from './baseColumns';
import { statusCodeOf, statusLabelOf, usesFreeformColumns } from './eventFormat';
import { isTrackLabel, trackFieldText } from './eventTrack';
import { isPhoneLabel } from './phoneColumn';

/**
 * 내보내는 전화번호. 01x 휴대폰은 하이픈 형식이고, 02·0xx 지역번호도 하이픈을 넣어
 * 스프레드시트가 숫자로 읽어 앞자리 0을 지우지 않게 한다(화면 표시 형식은 바꾸지 않는다).
 */
export function exportPhone(raw: string): string {
  const shown = formatPhone(raw);
  const area = /^(02|0\d{2})(\d{3,4})(\d{4})$/.exec(shown);
  return area ? `${area[1]}-${area[2]}-${area[3]}` : shown;
}

/** 행사 출석부 CSV 한 파일의 내용. 화면의 숨긴 열·출결 방식을 그대로 따른다. */
export function buildEventRosterCsv(
  evt: AttendanceEvent,
  evtAttendees: readonly AttendeeRecord[],
): string {
  const extraHeaders = (evt.customFields || [])
    .filter(
      (f) =>
        f.label !== '이름' &&
        f.label !== '비고' &&
        f.label !== '출석 상태' &&
        f.label !== '출석상태',
    )
    .map((f) => f.label);
  // 출결은 운영지원팀 명단 파일과 같은 코드로 적는다. 컨퍼런스는 1차·2차를 따로 적는다.
  const format = evt.attendanceFormat;
  const isConference = format === 'CONFERENCE';
  // 일반 행사형에서 여러 행사를 함께 관리하면 행사마다 출결 코드 열을 하나씩 적는다(기록 없음은 빈칸).
  const sessions = evt.sessionLabels ?? [];
  const isFreeform = usesFreeformColumns(format);
  // 기타 방식에서 백엔드가 출결 값을 보냈으면 출결 열 하나에 고른 값의 이름을 적는다.
  const customOptions = isFreeform ? (evt.statusOptions ?? []) : [];
  // 컬럼 설정에서 지운 출결·비고 열은 내보내지 않는다.
  const isStatusHidden = isBaseColumnHidden(evt, 'STATUS');
  const isMemoColumnHidden = isBaseColumnHidden(evt, 'MEMO');
  const statusHeaders = isStatusHidden
    ? []
    : isFreeform
      ? customOptions.length > 0
        ? ['출결']
        : []
      : isConference
        ? ['1차 출석 확인', '2차 출석 확인']
        : sessions.length > 0
          ? sessions
          : ['출석 코드', '출석 상태'];
  // 미정·해당 없는 상태의 코드 `-`는 시스템 값이라 수식 방지 대상이 아니다.
  const codeOf = (status: AttendStatus): CsvCell => {
    const code = statusCodeOf(format, status);
    return code === '-' ? BLANK_CELL : code;
  };
  const statusValues = (a: AttendeeRecord): CsvCell[] =>
    isStatusHidden
      ? []
      : isFreeform
        ? customOptions.length > 0
          ? [customOptions.find((option) => option.code === a.customStatus)?.label ?? '미정']
          : []
        : isConference
          ? [codeOf(a.status), a.secondStatus ? codeOf(a.secondStatus) : BLANK_CELL]
          : sessions.length > 0
            ? sessions.map((session) => {
                const status = a.sessionStatuses?.[session];
                return status ? codeOf(status) : '';
              })
            : [codeOf(a.status), statusLabelOf(format, a.status)];
  const headers = [
    '번호',
    '이름',
    ...extraHeaders,
    ...statusHeaders,
    ...(isMemoColumnHidden ? [] : ['비고']),
  ];
  const rows = evtAttendees.map((a, idx): CsvCell[] => {
    // 전화번호 열은 응답 값이 있어도 표시 형식(하이픈)으로 적고, 번호가 없으면 빈칸이다.
    // 열 응답이 있으면(빈 문자열 포함) 그 값만 쓰고, 응답 키가 없을 때만 공용 번호를 쓴다.
    const extraVals = extraHeaders.map((h): CsvCell => {
      const answer = a.customAnswers?.[h];
      if (answer && isTrackLabel(h)) return trackFieldText(answer, a.term);
      if (answer) return isPhoneLabel(h) ? exportPhone(answer) : answer;
      // 응답이 비면 열 이름으로 대체값을 고른다(소속 -> 구분 -> 전화번호 -> 메일 순서).
      // 전화번호 열은 응답이 명시적으로 비어 있으면(빈 문자열) 공용 번호로 채우지 않고 빈칸이다.
      if (h.includes('소속')) return a.affiliation || BLANK_CELL;
      if (h.includes('구분')) return a.isExternal ? '외부인' : '부원';
      if (isPhoneLabel(h)) return answer === undefined ? exportPhone(a.phone) : '';
      if (h.includes('메일')) return a.email || BLANK_CELL;
      return BLANK_CELL;
    });
    return [
      idx + 1,
      a.name,
      ...extraVals,
      ...statusValues(a),
      ...(isMemoColumnHidden ? [] : [a.memo || BLANK_CELL]),
    ];
  });

  return buildCsv([headers, ...rows]);
}
