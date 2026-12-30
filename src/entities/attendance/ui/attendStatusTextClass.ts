/** 출결 상태 → 글자 클래스(색과 굵기). BASE·ADV·스터디 표가 모두 이 표를 쓴다. */
import type { AttendanceStatus } from '@/entities/attendance/model/types';
import { TEXT_BODY } from '@/shared/ui/table/tableStyles';

type StatusTextClass = Readonly<Record<AttendanceStatus, string>>;

/** 표 안 출결 상태 글자. 굵기도 여기서 정하므로 쓰는 칸에는 굵기 클래스를 함께 두지 않는다. */
export const ATTEND_STATUS_TEXT: StatusTextClass = {
  present: 'text-emerald-700 font-semibold',
  late: 'text-amber-700 font-semibold',
  earlyLeave: 'text-amber-700 font-semibold',
  absent: 'text-rose-600 font-semibold',
  excusedAbsent: 'text-blue-700 font-semibold',
  remote: 'text-indigo-700 font-semibold',
  unexcusedLate: 'text-orange-700 font-semibold',
  unexcusedAbsent: 'text-red-700 font-semibold',
  unmarked: 'text-slate-500 font-normal',
};

const EXPORT_CODE = `${TEXT_BODY} font-normal`;

/** CSV 미리보기의 숫자 코드(상태 이름이 아님): 기록이 없는 칸만 흐리다. */
export const EXPORT_STATUS_TEXT: StatusTextClass = {
  present: EXPORT_CODE,
  late: EXPORT_CODE,
  earlyLeave: EXPORT_CODE,
  absent: EXPORT_CODE,
  excusedAbsent: EXPORT_CODE,
  remote: EXPORT_CODE,
  unexcusedLate: EXPORT_CODE,
  unexcusedAbsent: EXPORT_CODE,
  unmarked: 'text-slate-500 font-normal',
};
