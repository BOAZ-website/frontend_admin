import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { withFade } from '@/shared/ui/table/withFade';
import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';

import { compareTeamNames, TEAMS_WITHOUT_LEAD } from '@/entities/admin-account/model/teams';
import { fetchMemberOptions } from '@/entities/club-member/api/memberApi';
import type { MemberOptionItem } from '@/entities/club-member/model/memberDto';
import { PASSWORD_HINT, validatePassword } from '@/shared/lib/inputFormat';
import { useDialogKeyboard } from '@/shared/lib/useDialogKeyboard';
import { FIELD_HINT, FieldError } from '@/shared/ui/field/FieldError';
import { SelectDropdown } from '@/shared/ui/SelectDropdown';
import { MODAL_SURFACE } from '@/shared/ui/modalStyles';
import {
  FIELD_INPUT,
  FIELD_LABEL,
  MODAL_BACKDROP,
  MODAL_CANCEL_BTN,
  MODAL_CLOSE_BTN,
  MODAL_CONFIRM_BTN,
} from '@/shared/ui/systemStyles';
import { getTrackLabel } from '@/entities/track/model/track';
import { toLoadFailure } from '@/shared/lib/formatApiError';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';
import { DISCARD_INPUT_MESSAGE } from '@/shared/lib/leaveGuard';

import { matchesFilter, parseTerm } from '../model/credentialCandidates';

/** 새 운영진 계정의 로그인 아이디·초기 비밀번호. HOST 계정이 있는 회원은 null(기존 아이디·비밀번호를 그대로 쓴다). */
export interface IssueCredentials {
  username: string;
  password: string;
}

interface CredentialIssueModalProps {
  /** 운영진 팀 선택지(권한 카탈로그의 팀 목록). */
  teamNames: readonly string[];
  onClose: () => void;
  /**
   * 고른 회원에게 teamName 팀의 운영진 계정을 만든다(ADMIN-02). 성공하면 true.
   * 실패하면 창을 그대로 둔다. 전달문·완료 알림은 부르는 쪽이 띄운다.
   */
  onSubmit: (
    member: MemberOptionItem,
    credentials: IssueCredentials | null,
    teamName: string,
    isLeader: boolean,
  ) => Promise<boolean>;
}

/** 팀을 아직 고르지 않은 값. */
const NO_TEAM = '';

/**
 * 드롭다운 버튼을 옆 입력칸(FIELD_INPUT)과 같은 모양으로 맞춘다: 왼쪽 정렬, 14px 보통 굵기, 같은 안쪽 여백.
 * 공용 드롭다운은 가운데 정렬·굵은 글씨가 기본이라 이 창에서만 덮어쓴다.
 */
const FIELD_SELECT = 'h-10 w-full text-left pl-3! text-sm! font-normal! text-slate-900!';
/** 검색 결과 목록. 창 안에서 높이를 고정하고 넘치면 세로로 스크롤한다. */
const RESULT_LIST = 'h-56 overflow-y-auto rounded-md border border-slate-200 bg-white';
const RESULT_NOTICE =
  'flex h-full items-center justify-center px-3 text-center text-xs whitespace-pre-line text-slate-500';
/**
 * 검색 결과의 머리 줄·한 줄: 이름 | 기수 | 부문 | 계정 네 칸을 세로선으로 나눈다.
 * 이름·부문(가장 긴 값 '엔지니어링')·계정은 같은 너비, 기수('27기')는 그 절반이다.
 */
const CANDIDATE_GRID =
  'grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,2fr)_minmax(0,2fr)] divide-x divide-slate-100';
const CANDIDATE_CELL = 'px-3 py-2 text-center';
/**
 * 고른 줄은 바탕을 한 단계 진한 회색으로 칠하고 글자를 모두 진하게, 이름만 굵게 한다.
 * 고르지 않은 줄은 보통 굵기이고, 마우스를 올리면 연한 회색으로 바뀐다.
 */
const CANDIDATE_SELECTED = 'bg-slate-100 text-slate-900';
const CANDIDATE_IDLE = 'hover:bg-slate-50';
/** 고르지 않은 줄의 칸 글자. 이름만 진한 색으로 둔다. */
const CANDIDATE_NAME_IDLE = 'text-slate-900';
const CANDIDATE_TEXT_IDLE = 'text-slate-600';
/** 계정 열: HOST 계정이 있으면 HOST, 없으면 '-'. */
const HOST_ACCOUNT_CELL = 'HOST';
const NO_ACCOUNT_CELL = '-';
/** 발급할 사람의 이름 | 기수 | 부문 입력 줄. 아래 목록 표와 같은 2:1:2 비율로 칸을 맞춘다. */
const PERSON_ROW = 'grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,2fr)] gap-2';

/**
 * 운영진 계정을 만들 수 있는 회원(MEM-05)을 창을 열 때 한 번 읽는다.
 * 읽지 못하면 목록 자리에 불러오기 실패 안내와 다시 시도 버튼을 보인다(R10-5).
 */
function useMemberOptions() {
  const [options, setOptions] = useState<MemberOptionItem[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let isCancelled = false;
    fetchMemberOptions()
      .then((loaded) => {
        if (!isCancelled) setOptions(loaded);
      })
      .catch((loadError: unknown) => {
        if (!isCancelled) setError(loadError);
      });
    return () => {
      isCancelled = true;
    };
  }, [attempt]);
  const retry = () => {
    setError(null);
    setAttempt((value) => value + 1);
  };
  return { options, error, retry };
}

/**
 * 운영진 계정 발급 창("+ 계정"). 맨 위에서 운영진 팀을 고르고, 계정을 만들 수 있는 활동 회원(MEM-05)을
 * 이름·기수·부문으로 찾아 고른다. 이미 운영진인 회원은 목록에 없다(팀 변경은 권한 창에서 한다).
 * - 계정이 없는 회원: 아이디·초기 비밀번호를 입력한다.
 * - HOST 계정이 있는 회원: 아이디·비밀번호 없이 그 HOST 계정을 운영진 계정으로 바꾼다.
 * 아이디 형식·중복과 비밀번호 규칙 검사는 서버가 한다.
 */
export function CredentialIssueModal({ teamNames, onClose, onSubmit }: CredentialIssueModalProps) {
  const { options: candidates, error: membersError, retry: retryMembers } = useMemberOptions();
  const sortedTeamNames = useMemo(() => [...teamNames].sort(compareTeamNames), [teamNames]);
  /** 이름·기수·부문 칸에 쓴 글자. 아래 목록을 거르기만 한다. */
  const [nameInput, setNameInput] = useState('');
  const [termInput, setTermInput] = useState('');
  const [trackInput, setTrackInput] = useState('');
  /** 목록에서 고른 사람. 세 칸 중 하나라도 직접 고치면 풀린다. */
  const [pickedId, setPickedId] = useState<number | null>(null);
  /**
   * 목록에서 고르기 직전 세 칸에 쓰여 있던 글자. 고르면 세 칸이 그 사람 값으로 채워지는데, 그 값으로 목록을
   * 다시 거르면 한 줄만 남으므로, 고른 동안에는 이 글자로 거른 목록을 그대로 두고 고른 줄만 표시한다.
   * 고른 뒤 한 칸을 고치면 나머지 두 칸은 이 글자로 되돌린다(자동으로 채운 값은 거르기 조건으로 남기지 않는다).
   */
  const [inputsAtPick, setInputsAtPick] = useState({ name: '', term: '', track: '' });
  const [teamName, setTeamName] = useState(NO_TEAM);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string>();
  const [isTeamLeadChoice, setIsTeamLeadChoice] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const typedName = nameInput.trim();
  const typedTerm = parseTerm(termInput);
  const typedTrack = trackInput.trim();
  const isTermInvalid = Number.isNaN(typedTerm);
  /** 세 칸으로 거른 목록. 목록은 창을 열 때 한 번 읽고, 거르기는 화면에서 한다. */
  const filteredCandidates = isTermInvalid
    ? []
    : (candidates ?? []).filter((member) =>
        matchesFilter(member, { name: typedName, term: typedTerm, track: typedTrack }),
      );
  /** 목록에 보일 사람. 목록에서 고른 동안에는 고르기 전 조건으로 거른 목록이다. */
  const pickTerm = parseTerm(inputsAtPick.term);
  const visibleCandidates =
    pickedId !== null
      ? (candidates ?? []).filter((member) =>
          matchesFilter(member, {
            name: inputsAtPick.name.trim(),
            term: Number.isNaN(pickTerm) ? null : pickTerm,
            track: inputsAtPick.track.trim(),
          }),
        )
      : filteredCandidates;
  // 이름·기수·부문 칸은 목록을 거르기만 한다. 계정 주인은 목록에서 골라야 정해진다(MEM-05).
  const selected = candidates?.find((member) => member.member_id === pickedId) ?? null;
  /** 고른 회원에게 HOST 계정이 있으면 아이디·비밀번호 없이 그 계정을 운영진 계정으로 바꾼다. */
  const hasHostAccount = selected?.admin_id != null;
  /** 목록이 비는 까닭. 이름 칸이 비었거나, 사람을 골랐거나, 거른 목록에 사람이 있으면 null. */
  const nameProblem = (() => {
    if (isTermInvalid) return '기수는 숫자로 입력해 주세요.';
    if (!typedName || selected || candidates === null || filteredCandidates.length > 0) {
      return null;
    }
    if (candidates.some((member) => member.name === typedName)) {
      return '입력한 기수·부문에 맞는 동아리원이 없습니다.';
    }
    // 목록은 계정을 만들 수 있는 사람(활동 중이고 운영진 계정이 없음)만 담는다.
    return '계정을 만들 수 있는 활동 회원이 아닙니다. 이미 운영진이거나 활동 중이 아닌지 확인해 주세요.';
  })();

  const teamOptions = [
    { value: NO_TEAM, label: '선택' },
    ...sortedTeamNames.map((name) => ({ value: name, label: name })),
  ];

  /** 사람이 바뀌면 이전 사람 기준으로 입력한 아이디·비밀번호를 지운다. */
  const resetPasswordChoice = () => {
    setUsername('');
    setPassword('');
    setPasswordError(undefined);
  };

  /**
   * 세 칸 중 하나를 고친다. 목록에서 고른 상태였으면 선택을 풀고, 고치지 않은 두 칸은 고르기 전 글자로 되돌린다.
   * 그래서 고른 사람의 기수·부문이 조건으로 남지 않고, 고친 칸 기준으로 목록을 다시 거른다.
   */
  const changeInput = (field: 'name' | 'term' | 'track', value: string) => {
    const next =
      pickedId === null ? { name: nameInput, term: termInput, track: trackInput } : inputsAtPick;
    const updated = { ...next, [field]: value };
    setNameInput(updated.name);
    setTermInput(updated.term);
    setTrackInput(updated.track);
    setPickedId(null);
    resetPasswordChoice();
  };

  /** 목록에서 고르면 세 칸을 그 사람 값으로 채운다. */
  const pickMember = (member: MemberOptionItem) => {
    // 이미 고른 상태에서 다른 줄을 고르면 처음 고르기 전 조건을 그대로 쓴다.
    if (pickedId === null) {
      setInputsAtPick({ name: nameInput, term: termInput, track: trackInput });
    }
    setPickedId(member.member_id);
    setNameInput(member.name);
    setTermInput(`${member.term}기`);
    setTrackInput(getTrackLabel(member.track, member.term));
    if (member.member_id !== selected?.member_id) resetPasswordChoice();
  };

  const trimmedUsername = username.trim();
  // 대표진·차기대표진은 화면에서 팀장을 고르지 않는다. 서버는 팀장 수를 막지 않는다(ADMIN-02).
  const canHaveLead = teamName !== NO_TEAM && !TEAMS_WITHOUT_LEAD.includes(teamName);
  const isTeamLead = canHaveLead && isTeamLeadChoice;
  const canSave =
    !isSaving &&
    selected !== null &&
    teamName !== NO_TEAM &&
    (hasHostAccount || (Boolean(trimmedUsername) && Boolean(password)));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSave || !selected) return;
    // 앞뒤 공백도 비밀번호의 일부로 그대로 검사한다.
    const invalidPassword = hasHostAccount ? null : validatePassword(password);
    if (invalidPassword) {
      setPasswordError(invalidPassword);
      document.getElementById('issue-password')?.focus();
      return;
    }
    setIsSaving(true);
    let isDone: boolean;
    try {
      isDone = await onSubmit(
        selected,
        hasHostAccount ? null : { username: trimmedUsername, password },
        teamName,
        isTeamLead,
      );
    } finally {
      setIsSaving(false);
    }
    if (isDone) onClose();
  };
  // 요청 중에는 닫지 않는다. 닫으면 결과를 알 수 없고 같은 요청을 다시 보낼 수 있다.
  const isDirty = Boolean(nameInput || termInput || trackInput || password || pickedId);
  const handleClose = () => {
    if (isSaving) return;
    if (isDirty && !window.confirm(DISCARD_INPUT_MESSAGE)) return;
    onClose();
  };
  const panelRef = useRef<HTMLFormElement>(null);
  useDialogKeyboard(panelRef, handleClose);

  return (
    <div
      className={MODAL_BACKDROP}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) handleClose();
      }}
    >
      <form
        ref={panelRef}
        noValidate
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="credential-issue-title"
        className={`w-full max-w-lg space-y-4 rounded-lg p-6 animate-in fade-in duration-150 ${MODAL_SURFACE}`}
      >
        <div className="flex items-center justify-between">
          <h3 id="credential-issue-title" className="text-base font-bold text-slate-900">
            운영진 계정 발급
          </h3>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSaving}
            className={MODAL_CLOSE_BTN}
            aria-label="창 닫기"
          >
            <X size={18} />
          </button>
        </div>

        {candidates !== null && candidates.length === 0 ? (
          <p className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            운영진 계정을 만들 수 있는 활동 회원이 없습니다.
          </p>
        ) : (
          <div className="space-y-5 text-xs">
            {/* 운영진 팀을 먼저 고른다. */}
            <div>
              <span className={FIELD_LABEL}>운영진</span>
              <SelectDropdown
                ariaLabel="운영진"
                value={teamName}
                options={teamOptions}
                onChange={setTeamName}
                buttonClassName={FIELD_SELECT}
              />
              {canHaveLead && (
                <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={isTeamLead}
                    onChange={(event) => setIsTeamLeadChoice(event.target.checked)}
                    className="size-4 cursor-pointer accent-slate-700"
                  />
                  이 팀의 팀장으로 지정
                </label>
              )}
            </div>

            <div>
              {/* 이름·기수·부문을 직접 쓰거나 아래 목록에서 고른다. 고르면 세 칸이 채워진다. */}
              <div className={PERSON_ROW}>
                <div className="min-w-0">
                  <label htmlFor="issue-name" className={FIELD_LABEL}>
                    이름
                  </label>
                  <input
                    id="issue-name"
                    value={nameInput}
                    onChange={(event) => changeInput('name', event.target.value)}
                    placeholder="입력"
                    autoComplete="off"
                    aria-invalid={nameProblem !== null}
                    aria-describedby={
                      nameProblem && visibleCandidates.length === 0 ? 'issue-name-help' : undefined
                    }
                    className={`${FIELD_INPUT} ${nameProblem !== null ? 'border-red-600!' : ''}`}
                  />
                </div>
                {/* 기수·부문도 직접 써서 목록을 거른다. 목록에서 고르면 그 사람의 값이 채워진다. */}
                <div className="min-w-0">
                  <label htmlFor="issue-term" className={FIELD_LABEL}>
                    기수
                  </label>
                  <input
                    id="issue-term"
                    value={termInput}
                    onChange={(event) => changeInput('term', event.target.value)}
                    placeholder="입력"
                    inputMode="numeric"
                    autoComplete="off"
                    aria-invalid={isTermInvalid}
                    className={`${FIELD_INPUT} tabular-nums ${isTermInvalid ? 'border-red-600!' : ''}`}
                  />
                </div>
                <div className="min-w-0">
                  <label htmlFor="issue-track" className={FIELD_LABEL}>
                    부문
                  </label>
                  <input
                    id="issue-track"
                    value={trackInput}
                    onChange={(event) => changeInput('track', event.target.value)}
                    placeholder="입력"
                    autoComplete="off"
                    className={FIELD_INPUT}
                  />
                </div>
              </div>
              {/* 동아리원 목록은 처음부터 펼쳐 둔다. 위 세 칸에 쓴 글자로 화면에서 거른다.
                  칸과 목록 사이에 안내 줄을 끼우지 않아 목록 위치가 바뀌지 않는다. */}
              <div id="issue-candidates" className={`mt-4 ${RESULT_LIST}`}>
                {candidates === null && membersError ? (
                  <LoadFailureNotice
                    failure={toLoadFailure(membersError)}
                    onRetry={retryMembers}
                    title="동아리원 명단을 불러오지 못했습니다."
                  />
                ) : candidates === null ? (
                  <p className={RESULT_NOTICE}>동아리원 명단을 불러오는 중입니다.</p>
                ) : visibleCandidates.length === 0 ? (
                  // 맞는 사람이 없으면 그 까닭(명단에 없음, 활동기수 아님 등)을 목록 자리 가운데에 알린다.
                  <p id="issue-name-help" role="status" className={RESULT_NOTICE}>
                    {nameProblem ?? '맞는 동아리원이 없습니다.'}
                  </p>
                ) : (
                  <>
                    {/* 표처럼 이름·기수·부문·계정을 칸으로 나눈다. 머리 줄은 목록을 내려도 위에 남는다. */}
                    <div
                      aria-hidden="true"
                      className={`sticky top-0 z-10 border-b border-slate-200 bg-slate-100/90 text-xs font-bold text-slate-700 ${CANDIDATE_GRID}`}
                    >
                      <span className={CANDIDATE_CELL}>이름</span>
                      <span className={CANDIDATE_CELL}>기수</span>
                      <span className={CANDIDATE_CELL}>부문</span>
                      <span className={CANDIDATE_CELL}>계정</span>
                    </div>
                    <ul className="divide-y divide-slate-100">
                      {visibleCandidates.map((member) => {
                        const isSelected = member.member_id === selected?.member_id;
                        // 고른 줄은 글자색을 줄 전체 스타일에 맡긴다.
                        const nameText = isSelected ? 'font-semibold' : CANDIDATE_NAME_IDLE;
                        const cellText = isSelected ? '' : CANDIDATE_TEXT_IDLE;
                        return (
                          <li key={member.member_id}>
                            <button
                              type="button"
                              aria-pressed={isSelected}
                              aria-label={`${member.display_name} ${member.term}기 ${getTrackLabel(member.track, member.term)}${
                                member.admin_id !== null ? ' HOST 계정 있음' : ''
                              }`}
                              onClick={() => pickMember(member)}
                              className={`w-full cursor-pointer text-xs transition-colors ${CANDIDATE_GRID} ${
                                isSelected ? CANDIDATE_SELECTED : CANDIDATE_IDLE
                              }`}
                            >
                              <span className={`${CANDIDATE_CELL} ${nameText}`}>
                                <FadeOverflowText text={member.display_name} />
                              </span>
                              <span className={`${CANDIDATE_CELL} tabular-nums ${cellText}`}>
                                {member.term}기
                              </span>
                              <span className={`${CANDIDATE_CELL} ${cellText}`}>
                                {getTrackLabel(member.track, member.term)}
                              </span>
                              <span className={`${CANDIDATE_CELL} ${cellText}`}>
                                {withFade(
                                  member.admin_id !== null ? HOST_ACCOUNT_CELL : NO_ACCOUNT_CELL,
                                )}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
              </div>
            </div>

            {/* 계정이 없는 회원은 아이디·초기 비밀번호를 새로 입력한다.
                HOST 계정이 있는 회원은 그 아이디·비밀번호를 그대로 쓰므로 칸 대신 안내를 보인다. */}
            {hasHostAccount ? (
              <p
                role="status"
                className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600"
              >
                기존 HOST 아이디 그대로 운영진 계정으로 바뀝니다.
              </p>
            ) : (
              <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="issue-username" className={FIELD_LABEL}>
                    아이디
                  </label>
                  <input
                    id="issue-username"
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    placeholder="입력"
                    autoComplete="off"
                    spellCheck={false}
                    className={`${FIELD_INPUT} font-mono`}
                  />
                </div>
                <div>
                  <label htmlFor="issue-password" className={FIELD_LABEL}>
                    초기 비밀번호
                  </label>
                  {/* 본인에게 전달해야 하므로 글자를 그대로 보인다. */}
                  <input
                    id="issue-password"
                    type="text"
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      setPasswordError(undefined);
                    }}
                    placeholder="입력"
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={Boolean(passwordError)}
                    aria-describedby="issue-password-hint issue-password-error"
                    className={`${FIELD_INPUT} font-mono ${passwordError ? 'border-red-600!' : ''}`}
                  />
                  <p id="issue-password-hint" className={FIELD_HINT}>
                    {PASSWORD_HINT}
                  </p>
                  <FieldError id="issue-password-error" error={passwordError} />
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={handleClose}
            disabled={isSaving}
            className={MODAL_CANCEL_BTN}
          >
            취소
          </button>
          <button type="submit" disabled={!canSave} className={MODAL_CONFIRM_BTN}>
            발급
          </button>
        </div>
      </form>
    </div>
  );
}
