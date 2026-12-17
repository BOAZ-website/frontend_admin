import { useEffect, useRef } from 'react';
import { Star, X } from 'lucide-react';

import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { Tooltip } from '@/shared/ui/Tooltip';
import { toggleLeader, toggleMember, type MemberSelection } from '@/entities/user/model/lib';

interface SelectedStudyMembersProps {
  value: MemberSelection;
  onChange: (next: MemberSelection) => void;
  /** '전체 취소' 버튼을 보일지. 이미 저장된 팀에서는 숨긴다(누르면 전원이 빠진다). */
  canClearAll?: boolean;
  canClearLeader?: boolean;
  leaderLabel?: string;
  showLeader?: boolean;
}

const FOCUS_RING =
  'focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-600';

/** 고른 스터디원 목록. 별로 스터디장 1명을 정하거나 해제하고, ×로 스터디원을 뺀다. */
export function SelectedStudyMembers({
  value,
  onChange,
  canClearAll = true,
  canClearLeader = true,
  leaderLabel = '스터디장',
  showLeader = true,
}: SelectedStudyMembersProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const prevCountRef = useRef(value.members.length);

  // 사람이 늘면 목록을 맨 아래로 내려, 방금 추가한 사람이 보이게 한다(뺄 때는 그대로 둔다).
  useEffect(() => {
    const count = value.members.length;
    if (count > prevCountRef.current && listRef.current) {
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      listRef.current.scrollTo({
        top: listRef.current.scrollHeight,
        behavior: reduceMotion ? 'auto' : 'smooth',
      });
    }
    prevCountRef.current = count;
  }, [value.members.length]);

  // 고른 사람이 없으면 목록 자리를 통째로 숨긴다.
  if (value.members.length === 0) return null;

  return (
    <div className="flex flex-col lg:min-h-0 lg:grow lg:basis-0">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-sm font-semibold text-slate-500">
          {showLeader ? `${leaderLabel} 지정` : '선택한 회원'}{' '}
          <span className="font-normal">({value.members.length}명)</span>
        </span>
        {canClearAll && (
          <button
            type="button"
            onClick={() => onChange({ members: [], leaderId: null })}
            className={`cursor-pointer rounded-sm px-1 text-xs text-slate-400 transition-colors hover:text-slate-700 ${FOCUS_RING}`}
          >
            전체 취소
          </button>
        )}
      </div>
      {
        // 두 칸으로 놓아 같은 높이에 더 많은 사람이 보이게 한다. 별은 이름 앞, 스터디장 글자는 정한 사람에게만 붙인다.
        <ul
          ref={listRef}
          className="grid max-h-64 grid-cols-2 content-start gap-x-4 overflow-y-auto text-xs lg:h-0 lg:max-h-none lg:min-h-0 lg:grow lg:basis-0"
        >
          {value.members.map((member) => {
            const isLeader = value.leaderId === member.id;
            const leaderAction = isLeader ? '해제' : value.leaderId ? '변경' : '지정';
            return (
              <li
                key={member.id}
                className="flex min-w-0 items-center gap-1.5 border-b border-slate-100 py-1.5"
              >
                {!showLeader ? null : isLeader && !canClearLeader ? (
                  <span className="shrink-0 p-0.5 text-amber-400" aria-hidden="true">
                    <Star size={13} className="fill-amber-400" />
                  </span>
                ) : (
                  <Tooltip label={`${leaderLabel} ${leaderAction}`} align="start" closesOnLeave>
                    <button
                      type="button"
                      aria-pressed={isLeader}
                      onClick={() => onChange(toggleLeader(value, member))}
                      aria-label={`${member.name} ${leaderLabel} ${leaderAction}`}
                      className={`shrink-0 cursor-pointer rounded-sm p-0.5 transition-colors ${FOCUS_RING} ${
                        isLeader ? 'text-amber-400' : 'text-slate-300 hover:text-slate-500'
                      }`}
                    >
                      <Star
                        size={13}
                        aria-hidden="true"
                        className={isLeader ? 'fill-amber-400' : ''}
                      />
                    </button>
                  </Tooltip>
                )}
                <span className="min-w-0 font-bold text-slate-800">
                  <FadeOverflowText text={member.name} />
                </span>
                <span className="shrink-0 text-slate-500">{member.term}기</span>
                {showLeader && isLeader && (
                  <span className="shrink-0 text-slate-400">{leaderLabel}</span>
                )}
                <button
                  type="button"
                  onClick={() => onChange(toggleMember(value, member))}
                  aria-label={`${member.name} 빼기`}
                  className={`ml-auto shrink-0 cursor-pointer rounded-sm p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 ${FOCUS_RING}`}
                >
                  <X size={12} />
                </button>
              </li>
            );
          })}
        </ul>
      }
    </div>
  );
}
