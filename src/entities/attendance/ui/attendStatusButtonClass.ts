import type { AttendanceStatus } from '@/entities/attendance/model/types';

/** 출결 상태 버튼의 색: 고른 버튼(active)과 고르지 않은 버튼(inactive). 출결 관리·입력·행사 화면이 함께 쓴다. */
export const ATTEND_STATUS_STYLES: Readonly<
  Record<AttendanceStatus, { active: string; inactive: string }>
> = {
  present: {
    active: 'bg-[#def2e6] text-[#0f5132] font-bold border border-[#b6e3c9] shadow-2xs',
    inactive:
      'text-slate-500 hover:text-[#0f5132] hover:bg-white/60 border border-transparent font-normal',
  },
  late: {
    active: 'bg-[#fceed2] text-[#7c4a03] font-bold border border-[#f5d5a4] shadow-2xs',
    inactive:
      'text-slate-500 hover:text-[#7c4a03] hover:bg-white/60 border border-transparent font-normal',
  },
  earlyLeave: {
    active: 'bg-[#fef3c7] text-[#7c4a03] font-bold border border-[#fde68a] shadow-2xs',
    inactive:
      'text-slate-500 hover:text-[#7c4a03] hover:bg-white/60 border border-transparent font-normal',
  },
  absent: {
    active: 'bg-[#fce4e6] text-[#8a1c32] font-bold border border-[#f8b4bc] shadow-2xs',
    inactive:
      'text-slate-500 hover:text-[#8a1c32] hover:bg-white/60 border border-transparent font-normal',
  },
  excusedAbsent: {
    active: 'bg-[#eff6ff] text-[#1e40af] font-bold border border-[#bfdbfe] shadow-2xs',
    inactive:
      'text-slate-500 hover:text-[#1e40af] hover:bg-white/60 border border-transparent font-normal',
  },
  remote: {
    active: 'bg-[#eef2ff] text-[#4338ca] font-bold border border-[#c7d2fe] shadow-2xs',
    inactive:
      'text-slate-500 hover:text-[#4338ca] hover:bg-white/60 border border-transparent font-normal',
  },
  unexcusedLate: {
    active: 'bg-[#fff7ed] text-[#c2410c] font-bold border border-[#fed7aa] shadow-2xs',
    inactive:
      'text-slate-500 hover:text-[#c2410c] hover:bg-white/60 border border-transparent font-normal',
  },
  unexcusedAbsent: {
    active: 'bg-[#fee2e2] text-[#991b1b] font-bold border border-[#fca5a5] shadow-2xs',
    inactive:
      'text-slate-500 hover:text-[#991b1b] hover:bg-white/60 border border-transparent font-normal',
  },
  unmarked: {
    active: 'bg-[#e9eef4] text-slate-800 font-bold border border-slate-300 shadow-2xs',
    inactive:
      'text-slate-500 hover:text-slate-700 hover:bg-white/60 border border-transparent font-normal',
  },
};
