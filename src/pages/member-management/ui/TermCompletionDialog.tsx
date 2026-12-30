import { useEffect, useState, type ReactNode } from 'react';
import { Check } from 'lucide-react';

import { completeTerm, fetchClubMemberRows } from '@/entities/club-member/api/memberApi';
import { displayNameOf } from '@/entities/club-member/model/nameSuffix';
import type { ClubMember } from '@/entities/club-member/model/types';
import { getTrackLabel } from '@/entities/track/model/track';
import { isApiError } from '@/shared/api/apiError';
import { alertApiError } from '@/shared/lib/alertApiError';
import { Dialog } from '@/shared/ui/dialog/Dialog';
import { SelectDropdown } from '@/shared/ui/SelectDropdown';
import { EDIT_SELECT_BUTTON, PILL_BTN, PILL_OUTLINE } from '@/shared/ui/systemStyles';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';
import { TABLE_BOX } from '@/shared/ui/table/tableStyles';

interface TermCompletionDialogProps {
  onClose: () => void;
  /** 수료 처리를 마친 뒤 부른다. 목록을 다시 읽는다. */
  onCompleted: () => void;
}

/** 단계 상태. 끝남, 지금 할 일, 막힘(운영진 계정), 아직 차례가 아님. */
type StepState = 'done' | 'current' | 'blocked' | 'upcoming';

const STEPS = ['기수 고르기', '운영진 계정 정리', '활동 상태 정리', '추가'] as const;

/** 단계 앞 동그라미. 체크박스(accent-slate-500)와 같은 회색 계열로 맞춘다. */
const STEP_MARK: Record<StepState, string> = {
  done: 'border-slate-500 bg-slate-500 text-white',
  current: 'border-slate-500 bg-white text-slate-700',
  blocked: 'border-slate-500 bg-white text-slate-700',
  upcoming: 'border-slate-300 bg-white text-slate-500',
};

interface StepProps {
  index: number;
  state: StepState;
  /** 차례가 된 단계(upcoming이 아님)에서만 보이는 내용. 그 단계에서 할 일과 안내를 둔다. */
  children?: ReactNode;
}

/**
 * 단계 한 칸. 제목 앞 동그라미는 끝나면 체크, 그 밖에는 번호다. 막힌 단계도 번호로 두고 이유는 안내 문장이 알린다.
 * 단계 사이는 얇은 구분선으로만 나눈다.
 */
function Step({ index, state, children }: StepProps) {
  const isUpcoming = state === 'upcoming';
  return (
    <li
      className="border-t border-slate-100 py-3 first:border-t-0 first:pt-0"
      aria-current={state === 'current' || state === 'blocked' ? 'step' : undefined}
    >
      <p
        className={`flex items-center gap-2 text-sm font-semibold ${
          isUpcoming ? 'text-slate-500' : 'text-slate-900'
        }`}
      >
        <span
          className={`flex size-5 shrink-0 items-center justify-center rounded-full border text-[11px] tabular-nums ${STEP_MARK[state]}`}
        >
          {state === 'done' ? (
            <>
              <Check size={12} strokeWidth={3} aria-hidden="true" />
              <span className="sr-only">끝남</span>
            </>
          ) : (
            index + 1
          )}
        </span>
        {STEPS[index]}
      </p>
      {!isUpcoming && children && (
        <div className="mt-2 space-y-2 pl-7 text-xs leading-5 text-slate-600">{children}</div>
      )}
    </li>
  );
}

/** 창 안의 작은 표. 화면 표(TH_CLASS, TD_CLASS)보다 글자와 줄 높이를 줄였다. */
const COMPACT_TH =
  'bg-slate-100 px-2 py-2 text-center text-xs font-semibold text-[#4b4d52] truncate';
const COMPACT_TD = 'px-2 text-center text-xs text-[#4b4d52] truncate';

/** 운영진 계정이 있는 회원을 먼저, 그 안에서는 받은 순서(부문 → 이름)대로 둔다. */
const operatorsFirst = (members: readonly ClubMember[]) =>
  [...members].sort((a, b) => Number(Boolean(b.operatorTeam)) - Number(Boolean(a.operatorTeam)));

/**
 * 기수 일괄 수료 창(MEM-08). 창 크기는 고정이고, 기수를 고르면 그 기수의 활동 회원이 오른쪽 작은 표에 바로 나온다(MEM-01).
 * 왼쪽 단계는 차례가 된 단계만 펼쳐, 그 단계에서 할 일과 안내를 그 자리에서 보여 준다.
 *   1. 기수 고르기
 *   2. 운영진 계정 정리: 계정이 있으면 서버가 전체를 거부하므로(409) 표 사유 칸에 표시하고 처리 버튼을 막는다
 *   3. 활동 상태 정리: 미수료, 탈동, 제명은 동아리원 정보 창에서 먼저 바꿨다고 확인받는다
 *   4. 추가(수료 처리)
 * 처리한 인원이 미리 본 인원과 다르면 그 사이에 명단이 바뀌었다고 알린다.
 */
export function TermCompletionDialog({ onClose, onCompleted }: TermCompletionDialogProps) {
  const [activeMembers, setActiveMembers] = useState<ClubMember[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [loadVersion, setLoadVersion] = useState(0);
  /** 마지막으로 다 읽은 읽기 번호. loadVersion과 다르면 다시 읽는 중이라 추가를 막는다. */
  const [loadedVersion, setLoadedVersion] = useState<number | null>(null);
  const [term, setTerm] = useState('');
  const [isCleanedUp, setIsCleanedUp] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let isCancelled = false;
    fetchClubMemberRows(['ACTIVE'])
      .then((rows) => {
        if (!isCancelled) {
          setActiveMembers(rows);
          setLoadError(false);
          setLoadedVersion(loadVersion);
        }
      })
      .catch(() => {
        if (!isCancelled) {
          setLoadError(true);
          setLoadedVersion(loadVersion);
        }
      });
    return () => {
      isCancelled = true;
    };
  }, [loadVersion]);

  const terms = [...new Set((activeMembers ?? []).map((member) => member.term))].sort(
    (a, b) => b - a,
  );
  const targets = operatorsFirst(
    (activeMembers ?? []).filter((member) => String(member.term) === term),
  );
  const operatorCount = targets.filter((member) => member.operatorTeam).length;

  const hasTerm = term !== '' && targets.length > 0;
  const isOperatorClear = hasTerm && operatorCount === 0;
  const isReady = isOperatorClear && isCleanedUp;
  const isRefreshing = loadedVersion !== loadVersion;
  // 다시 읽는 중이거나 읽지 못했으면 표가 지금 명단과 다를 수 있어 추가를 막는다.
  const canComplete = isReady && !isSaving && !isRefreshing && !loadError;
  const stepStates: StepState[] = [
    hasTerm ? 'done' : 'current',
    isOperatorClear ? 'done' : hasTerm ? 'blocked' : 'upcoming',
    isReady ? 'done' : isOperatorClear ? 'current' : 'upcoming',
    isReady ? 'current' : 'upcoming',
  ];

  const chooseTerm = (value: string) => {
    setTerm(value);
    // 기수를 바꾸면 그 기수의 정리 여부를 다시 확인받는다.
    setIsCleanedUp(false);
    // MEM-08 흐름대로 기수를 고를 때마다 활동 회원을 다시 읽어, 창을 연 뒤 지운 운영진 계정도 반영한다.
    setLoadVersion((version) => version + 1);
  };

  const requestClose = () => {
    if (!isSaving) onClose();
  };

  const complete = async () => {
    if (!canComplete) return;
    if (!window.confirm(`${term}기 활동 회원 ${targets.length}명을 수료로 바꿀까요?`)) return;
    setIsSaving(true);
    try {
      const count = await completeTerm(Number(term));
      const changed =
        count === targets.length
          ? ''
          : `\n미리 본 인원(${targets.length}명)과 다릅니다. 그 사이 ${term}기 명단이 바뀌었으니 수료기수 목록에서 확인해 주세요.`;
      window.alert(`${term}기 ${count}명을 수료로 바꿨습니다.${changed}`);
      onCompleted();
    } catch (error) {
      alertApiError(error);
      // 미리 본 뒤에 명단이나 운영진 계정이 바뀐 경우라 다시 읽어 지금 상태를 보여 준다.
      if (
        isApiError(error, { code: 'MEMBER_NO_ACTIVE_IN_TERM' }) ||
        isApiError(error, { code: 'MEMBER_HAS_OPERATOR_ADMIN' })
      ) {
        setLoadVersion((value) => value + 1);
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog
      title="수료기수 추가"
      onClose={requestClose}
      width="3xl"
      footer={
        <>
          <button
            type="button"
            onClick={requestClose}
            disabled={isSaving}
            className={`${PILL_BTN} text-slate-600 hover:bg-slate-100 hover:text-slate-900`}
          >
            취소
          </button>
          <button
            type="button"
            onClick={() => void complete()}
            disabled={!canComplete}
            className={PILL_OUTLINE}
          >
            {isSaving ? '추가 중…' : '추가'}
          </button>
        </>
      }
    >
      {/* 창 크기를 고정하고 왼쪽 단계와 오른쪽 표만 바뀐다. 표가 길면 표 안에서 넘긴다. */}
      <div className="grid h-[26rem] grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-5">
        <ol aria-label="수료 처리 순서" className="overflow-y-auto pr-1">
          <Step index={0} state={stepStates[0]}>
            <SelectDropdown<string>
              ariaLabel="수료할 기수"
              placeholder={activeMembers === null ? '불러오는 중…' : '기수 선택'}
              value={term}
              options={terms.map((value) => ({ value: String(value), label: `${value}기` }))}
              onChange={chooseTerm}
              disabled={activeMembers === null || isSaving || loadError}
              buttonClassName={`${EDIT_SELECT_BUTTON} ${term ? 'text-slate-900!' : 'text-slate-500!'}`}
            />
            {!hasTerm && <p>활동을 마친 기수를 고르면 수료로 바뀔 회원이 오른쪽 표에 나옵니다.</p>}
          </Step>

          <Step index={1} state={stepStates[1]}>
            {operatorCount > 0 ? (
              <>
                <p role="alert" className="text-red-600">
                  운영진 계정 <span className="font-semibold">{operatorCount}명</span>을 먼저 삭제해
                  주세요.
                </p>
              </>
            ) : (
              <p>운영진 계정이 있는 회원이 없습니다.</p>
            )}
          </Step>

          <Step index={2} state={stepStates[2]}>
            <p>미수료, 탈동, 제명은 동아리원 정보에서 바꿔 주세요.</p>
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-900">
              <input
                type="checkbox"
                checked={isCleanedUp}
                onChange={(event) => setIsCleanedUp(event.target.checked)}
                disabled={isSaving}
                className="size-4 cursor-pointer accent-slate-500"
              />
              정리를 마쳤습니다
            </label>
          </Step>

          <Step index={3} state={stepStates[3]}>
            <p>명단을 마지막으로 확인하고 추가를 눌러 주세요.</p>
          </Step>
        </ol>

        <div className={`${TABLE_BOX} flex min-h-0 flex-col`}>
          {loadError ? (
            <p role="alert" className="m-auto px-6 text-center text-xs text-red-600">
              활동 회원 목록을 불러오지 못했습니다. 창을 닫았다가 다시 열어 주세요.
            </p>
          ) : hasTerm ? (
            <ScrollTableBox className="h-full">
              <table className="w-full table-fixed border-collapse text-xs">
                <colgroup>
                  <col className="w-9" />
                  <col />
                  <col className="w-12" />
                  <col className="w-16" />
                  <col className="w-28" />
                </colgroup>
                <thead className="bg-slate-100">
                  <tr className="divide-x divide-slate-200">
                    <th className={COMPACT_TH}>#</th>
                    <th className={COMPACT_TH}>이름</th>
                    <th className={COMPACT_TH}>기수</th>
                    <th className={COMPACT_TH}>부문</th>
                    <th className={COMPACT_TH}>사유</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {targets.map((member, index) => (
                    <tr key={member.id} className="h-9 divide-x divide-slate-200">
                      <td className={`${COMPACT_TD} tabular-nums text-slate-500`}>{index + 1}</td>
                      <td className={`${COMPACT_TD} font-semibold text-slate-900`}>
                        {displayNameOf(member.name, member.nameSuffix)}
                      </td>
                      <td className={COMPACT_TD}>{member.term}기</td>
                      <td className={COMPACT_TD}>{getTrackLabel(member.track, member.term)}</td>
                      <td className={COMPACT_TD}>
                        {member.operatorTeam ? (
                          <span title={`${member.operatorTeam} 운영진 계정`}>계정 정리 필요</span>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollTableBox>
          ) : (
            <p className="m-auto px-6 text-center text-xs text-slate-500">
              {/* 고른 기수를 다시 읽었더니 활동 회원이 없으면(그 사이 수료 처리 등) 고르라는 안내 대신 이렇게 알린다. */}
              {term !== '' && !isRefreshing
                ? `${term}기 활동 회원이 없습니다. 다른 기수를 골라 주세요.`
                : activeMembers !== null && terms.length === 0
                  ? '활동 중인 회원이 없어 수료로 바꿀 기수가 없습니다.'
                  : '기수를 고르면 여기에 회원이 나옵니다.'}
            </p>
          )}
        </div>
      </div>
    </Dialog>
  );
}
