import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, KeyRound, X } from 'lucide-react';

import type { LeaderAccount } from '@/entities/host-account/model/types';
import { studyDisplayName } from '@/entities/study-team/model/db';
import type { StudyTeamInfo } from '@/entities/study-team/model/types';
import { passwordResetBlockReasonOf } from '@/entities/admin-account/model/passwordResetBlock';
import { useHostsPageData } from '@/pages/attendance-hosts/model/useHostsPageData';
import { buildAccountDelivery } from '@/features/account-delivery/model/accountDeliveryMessages';
import { alertApiError } from '@/shared/lib/alertApiError';
import { PASSWORD_HINT, validatePassword } from '@/shared/lib/inputFormat';
import { FieldError } from '@/shared/ui/field/FieldError';
import { EmptyState } from '@/shared/ui/empty/EmptyState';
import { Dialog } from '@/shared/ui/dialog/Dialog';
import {
  EDIT_FIELD_LABEL,
  FIELD_INPUT,
  FIELD_READONLY,
  LIST_SECTION_TITLE,
  PILL_BTN,
  PILL_OUTLINE,
} from '@/shared/ui/systemStyles';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { SplitListItem, SplitView } from '@/shared/ui/SplitView';
import { Tooltip } from '@/shared/ui/Tooltip';
import { CreateButton } from '@/shared/ui/CreateButton';
import { toLoadFailure } from '@/shared/lib/formatApiError';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';
import { PageLoadingBody } from '@/shared/ui/status/PageLoadingState';
import { ResizableTh } from '@/shared/ui/table/ResizableTh';
import { INDEX_WIDTH } from '@/shared/ui/table/columnWidths';
import { useColumnResize } from '@/shared/ui/table/useColumnResize';
import { trackLabelOf } from '@/entities/track/model/track';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';
import { BODY_CELL } from '@/shared/ui/table/tableStyles';

export type HostCategory = 'ADV' | 'STUDY';

/** 표 위·아래 영역 높이(px, ScrollTableBox): 1440×900에서 잰 제목 줄과 패널 아래 여백. */
const HOST_TABLE_RESERVED_PX = 280;
/** 스터디 계정 발급을 막은 이유. */
const ROSTER_BLOCK_REASON = '반기 명단을 불러오지 못해 발급할 수 없습니다.';
/** 아이디 입력칸의 글자 수 상한(ERD admin.username 칸 길이). 아이디 형식은 서버가 검사해 400으로 알린다. */
const USERNAME_MAX_LENGTH = 255;
type IssueField = 'team' | 'username' | 'password';
type IssueErrors = Partial<Record<IssueField, string>>;

/** 표의 한 행: 진행 중인 그룹 하나와 그 현재 팀장, 팀장의 계정. */
interface LeaderRow {
  teamId: string;
  teamTitle: string;
  /** 화면에 보이는 팀 부문 이름(그 팀 기수의 이름). */
  trackLabel: string;
  studyKind: StudyTeamInfo['studyKind'];
  name: string;
  generation: string;
  memberTrack: string;
  /** 없으면 "발급 필요". 운영진이 팀장이면 운영진 계정이다. */
  account: LeaderAccount | null;
}

/**
 * 표의 비밀번호 재설정 버튼. 권한이 없거나 본인 계정이면 흐리게 두고 이유를 말풍선으로 보인다(R11-2).
 * 권한 관리 화면의 관리 칸 버튼과 같은 방식이다.
 */
function PasswordResetButton({
  name,
  blockReason,
  onClick,
}: {
  name: string;
  blockReason: string | null;
  onClick: () => void;
}) {
  const isBlocked = blockReason !== null;
  return (
    <Tooltip label={blockReason ?? '비밀번호 재설정'} isBlocked={isBlocked} closesOnLeave>
      {/* 막힌 버튼은 포커스를 못 받으므로, 막혔을 때만 감싼 칸이 포커스를 받아 이유(말풍선)를 키보드로도 읽게 한다. */}
      <span
        tabIndex={isBlocked ? 0 : undefined}
        role={isBlocked ? 'group' : undefined}
        aria-label={isBlocked ? `${name} 비밀번호 재설정: ${blockReason}` : undefined}
        className="inline-flex rounded-sm"
      >
        <button
          type="button"
          onClick={onClick}
          disabled={isBlocked}
          aria-label={
            isBlocked ? `${name} 비밀번호 재설정: ${blockReason}` : `${name} 비밀번호 재설정`
          }
          className="inline-flex size-8 cursor-pointer items-center justify-center rounded-sm text-slate-500 transition-colors enabled:hover:bg-slate-100 enabled:hover:text-slate-800 disabled:cursor-not-allowed disabled:text-slate-300"
        >
          <KeyRound size={14} aria-hidden="true" />
        </button>
      </span>
    </Tooltip>
  );
}

/** 스터디 유형 표시: 멘멘 스터디인지 일반 스터디인지. */
const studyKindLabel = (kind: StudyTeamInfo['studyKind']): string =>
  kind === 'MENTORING' ? '멘멘 스터디' : '일반 스터디';

/**
 * 그룹 계정 관리. 진행 중인 그룹마다 현재 팀장과 그 계정을 보여 주고, 계정이 없는 팀장에게 HOST 계정을 발급한다.
 * 계정은 사람(회원)에 묶여 있어 계정이 있는 팀장은 지정되는 순간 권한이 생긴다. 그래서 권한 추가 단계가 없고,
 * 계정 삭제도 없다(팀장 변경·팀 삭제·반기 전환 때 서버가 정리한다). 백엔드 HOST 계정·그룹 리더 설계문서 2026-11-06판 9.1·9.2.
 */
export function HostsPage({
  onDataChanged,
}: {
  /** 계정을 발급하거나 비밀번호를 바꾼 뒤 다른 화면(팀 데이터)도 다시 읽게 한다. */
  onDataChanged?: () => void;
}) {
  const {
    status: dataStatus,
    error: dataError,
    retry: retryData,
    me,
    leaders,
    advTeams,
    studyTeams,
    users,
    rosterError,
    issueAccount,
    resetPassword,
  } = useHostsPageData(onDataChanged);
  const [activeCategory, setActiveCategory] = useState<HostCategory>('ADV');
  /** 계정 발급·비밀번호 재설정 요청이 끝날 때까지 버튼을 막는다(R7-8). */
  const [isSaving, setIsSaving] = useState(false);

  const [passwordResetTarget, setPasswordResetTarget] = useState<LeaderRow | null>(null);
  const [newPassword, setNewPassword] = useState('');

  // 계정 발급 창
  const [showIssueCard, setShowIssueCard] = useState(false);
  const [formTeamId, setFormTeamId] = useState('');
  const [isTeamMenuOpen, setIsTeamMenuOpen] = useState(false);
  const [activeIssueTeamIndex, setActiveIssueTeamIndex] = useState(-1);
  const [formUsername, setFormUsername] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [issueErrors, setIssueErrors] = useState<IssueErrors>({});
  /** 한 칸을 고치면 그 칸의 오류만 지운다. */
  const clearIssueError = (field: IssueField) =>
    setIssueErrors((prev) => ({ ...prev, [field]: undefined }));
  const [newPasswordError, setNewPasswordError] = useState<string>();
  const issueTeamRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (showIssueCard) issueTeamRef.current?.focus();
  }, [showIssueCard]);

  const [deliveryModal, setDeliveryModal] = useState<{ title: string; text: string } | null>(null);
  const deliveryTextRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (deliveryModal) deliveryTextRef.current?.focus();
  }, [deliveryModal]);

  // 계정 API가 준 행(진행 중인 그룹의 현재 팀장)에 팀 이름·유형과 팀장의 기수·부문을 붙인다.
  const rowsByCategory = useMemo(() => {
    const adv = new Map(advTeams.map((team) => [team.id, team]));
    const teams = new Map([...advTeams, ...studyTeams].map((team) => [team.id, team]));
    const people = new Map(users.map((user) => [user.id, user]));
    const toRow = (leader: (typeof leaders)[number]): LeaderRow => {
      const team = teams.get(leader.teamId);
      const advTeam = adv.get(leader.teamId);
      const person = people.get(leader.leaderUserId);
      return {
        teamId: leader.teamId,
        teamTitle: team ? studyDisplayName(team) : leader.teamId,
        trackLabel: trackLabelOf(advTeam?.track, advTeam?.cohort) ?? '-',
        studyKind: team?.studyKind,
        name: person?.name ?? team?.leaderName ?? '-',
        generation: person ? `${person.term}기` : '-',
        memberTrack: (person && trackLabelOf(person.track, person.term)) ?? '-',
        account: leader.account,
      };
    };
    return {
      ADV: leaders.filter((leader) => leader.groupType === 'ADV').map(toRow),
      STUDY: leaders.filter((leader) => leader.groupType === 'STUDY').map(toRow),
    };
  }, [leaders, advTeams, studyTeams, users]);

  const visibleRows = rowsByCategory[activeCategory];
  /** 스터디 이름·유형은 반기 명단에만 있다. 명단을 못 읽으면 스터디 표와 발급을 막고 안내한다. */
  const isStudyBlocked = activeCategory === 'STUDY' && Boolean(rosterError);
  // 발급 창의 팀 목록: 표에서 "발급 필요"인 팀만(설계 9.2).
  const issuableRows = rowsByCategory[activeCategory].filter((row) => row.account === null);
  const selectedIssueRow = issuableRows.find((row) => row.teamId === formTeamId) ?? null;
  const activeIssueTeam = isTeamMenuOpen ? issuableRows[activeIssueTeamIndex] : undefined;

  useEffect(() => {
    if (activeIssueTeam) {
      document
        .getElementById(`host-team-option-${activeIssueTeam.teamId}`)
        ?.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIssueTeam]);

  const selectIssueTeam = (teamId: string) => {
    setFormTeamId(teamId);
    clearIssueError('team');
    issueTeamRef.current?.focus();
    setIsTeamMenuOpen(false);
  };

  const categoryLabel = activeCategory === 'ADV' ? 'ADV' : '스터디';

  const openNewIssueForm = () => {
    setFormTeamId('');
    setFormUsername('');
    setFormPassword('');
    setIssueErrors({});
    setIsTeamMenuOpen(false);
    setShowIssueCard(true);
  };

  const handleIssueAccount = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSaving) return;
    const username = formUsername.trim();
    // 비밀번호는 앞뒤 공백도 비밀번호의 일부라 지우지 않고 검사·전송한다.
    const password = formPassword;
    const found: IssueErrors = {};
    if (!selectedIssueRow) found.team = '팀을 선택해 주세요.';
    if (!username) found.username = '아이디를 입력해 주세요.';
    if (!password) found.password = '비밀번호를 입력해 주세요.';
    else {
      const passwordError = validatePassword(password);
      if (passwordError) found.password = passwordError;
    }
    setIssueErrors(found);
    const firstInvalid = (['team', 'username', 'password'] as const).find((f) => found[f]);
    if (firstInvalid || !selectedIssueRow) {
      const ids = {
        team: 'host-account-team',
        username: 'host-username',
        password: 'host-password',
      };
      if (firstInvalid) document.getElementById(ids[firstInvalid])?.focus();
      return;
    }
    setIsSaving(true);
    try {
      await issueAccount({ teamId: selectedIssueRow.teamId, username, password });
    } catch (error) {
      alertApiError(error);
      return;
    } finally {
      setIsSaving(false);
    }
    // 비밀번호는 서버 응답에 없으므로 운영지원팀이 입력한 값으로 전달문을 만든다(설계 3.5).
    setDeliveryModal(
      buildAccountDelivery('hostIssue', {
        name: selectedIssueRow.name,
        generation: selectedIssueRow.generation,
        track: selectedIssueRow.memberTrack,
        groupType: categoryLabel,
        teamName: selectedIssueRow.teamTitle,
        username,
        password,
      }),
    );
    setShowIssueCard(false);
  };

  const openPasswordReset = (row: LeaderRow) => {
    setPasswordResetTarget(row);
    setNewPassword('');
    setNewPasswordError(undefined);
  };

  const handleResetPassword = async (event: React.FormEvent) => {
    event.preventDefault();
    const account = passwordResetTarget?.account;
    if (!passwordResetTarget || !account || isSaving) return;
    const passwordError = newPassword
      ? validatePassword(newPassword)
      : '새 비밀번호를 입력해 주세요.';
    if (passwordError) {
      setNewPasswordError(passwordError);
      document.getElementById('new-host-password')?.focus();
      return;
    }
    if (
      !window.confirm(
        `${passwordResetTarget.name}님 계정의 비밀번호를 재설정할까요?\n기존 로그인이 모두 해제되고, 계정·권한은 그대로 남습니다.`,
      )
    ) {
      return;
    }
    setIsSaving(true);
    try {
      // 운영진 계정이면 "타 계정 정보 수정" 권한이 없는 한 서버가 403으로 거절하고, 그 사유를 알린다(설계 9.1).
      await resetPassword(account.id, newPassword);
    } catch (error) {
      alertApiError(error);
      return;
    } finally {
      setIsSaving(false);
    }
    setDeliveryModal(
      buildAccountDelivery('hostPasswordReset', {
        name: passwordResetTarget.name,
        username: account.username,
        password: newPassword,
      }),
    );
    setPasswordResetTarget(null);
    setNewPassword('');
  };

  const resize = useColumnResize({
    columnIds: [
      'index',
      'team',
      ...(activeCategory === 'STUDY' ? ['studyKind'] : []),
      ...['name', 'generation', 'track', 'username', 'passwordReset'],
    ],
    storageKey: 'boaz_table_columns:host-accounts',
  });

  return (
    <div className="space-y-6">
      {/* 1. 상단 타이틀 영역 */}
      <div className="flex items-center justify-between gap-4 pb-2 border-b border-slate-200/80 shrink-0">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            <FadeOverflowText text="그룹 계정 관리" />
          </h1>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <Tooltip label={ROSTER_BLOCK_REASON} align="end" isBlocked isDisabled={!isStudyBlocked}>
            {/* 막힌 버튼은 포커스를 못 받으므로, 막혔을 때만 감싼 칸이 포커스를 받아 이유를 읽게 한다. */}
            <span
              tabIndex={isStudyBlocked ? 0 : undefined}
              role={isStudyBlocked ? 'group' : undefined}
              aria-label={isStudyBlocked ? `계정 발급: ${ROSTER_BLOCK_REASON}` : undefined}
              className="inline-flex rounded-full"
            >
              <CreateButton
                label="계정"
                aria-label="계정 발급"
                disabled={isStudyBlocked}
                onClick={openNewIssueForm}
              />
            </span>
          </Tooltip>
        </div>
      </div>

      {/* 읽는 동안에는 제목 줄은 두고 본문 자리에 화면 높이의 빈 틀과 안내만 둔다(읽은 뒤 화면이 튀지 않게). */}
      {dataStatus !== 'ready' && (
        <PageLoadingBody
          failure={dataStatus === 'error' ? toLoadFailure(dataError) : null}
          onRetry={retryData}
          loadingMessage="그룹 계정 정보를 불러오는 중입니다."
          errorMessage="그룹 계정 정보를 불러오지 못했습니다."
        />
      )}
      {dataStatus === 'ready' && (
        <SplitView
          listLabel="그룹 유형 목록"
          list={
            <section className="space-y-2" aria-labelledby="host-category-heading">
              <h2 id="host-category-heading" className={LIST_SECTION_TITLE}>
                그룹 유형
              </h2>
              {(['ADV', 'STUDY'] as const).map((category) => (
                <SplitListItem
                  key={category}
                  label={category === 'ADV' ? 'ADV' : '스터디'}
                  isSelected={activeCategory === category}
                  onSelect={() => {
                    setActiveCategory(category);
                    setShowIssueCard(false);
                  }}
                />
              ))}
            </section>
          }
          isOpen
          panelTitle={activeCategory === 'ADV' ? 'ADV 그룹 계정 관리' : '스터디 그룹계정 관리'}
        >
          {/* 표: 번호, 팀 이름, (스터디 유형), 이름, 기수, 부문, 아이디, 비밀번호 재설정 */}
          {isStudyBlocked ? (
            <LoadFailureNotice
              failure={toLoadFailure(rosterError)}
              onRetry={retryData}
              title="반기 명단을 불러오지 못해 스터디 그룹 계정을 표시할 수 없습니다."
            />
          ) : visibleRows.length === 0 ? (
            <EmptyState variant="table" title={`표시할 ${categoryLabel} 그룹리더가 없습니다.`} />
          ) : (
            <div className="w-full rounded-md border border-slate-200 bg-white overflow-hidden shadow-2xs">
              <ScrollTableBox reservedPx={HOST_TABLE_RESERVED_PX} className="select-none relative">
                <table
                  className={`w-full table-fixed border-collapse text-sm [&_tr]:after:hidden! ${resize.tableStyle ? '' : activeCategory === 'STUDY' ? 'min-w-[880px]' : 'min-w-[796px]'}`}
                  style={resize.tableStyle}
                >
                  <thead className="bg-slate-100 select-none">
                    <tr className="border-b border-slate-200 divide-x divide-slate-200 text-[#4b4d52] font-semibold text-sm whitespace-nowrap">
                      <ResizableTh
                        resize={resize}
                        columnId="index"
                        label="#"
                        style={{ width: INDEX_WIDTH }}
                        className="text-center px-2 py-4 text-sm text-[#4b4d52] font-semibold bg-slate-100"
                      />
                      {/* 끌기 전에는 팀 이름이 남는 폭을 채운다(너비를 정하지 않음). */}
                      <ResizableTh
                        resize={resize}
                        columnId="team"
                        label="팀 이름"
                        className="text-center px-4 py-4 text-sm text-[#4b4d52] font-semibold bg-slate-100"
                      />
                      {activeCategory === 'STUDY' && (
                        <ResizableTh
                          resize={resize}
                          columnId="studyKind"
                          label="스터디 유형"
                          style={{ width: '16.3%' }}
                          className="text-center px-4 py-4 text-sm text-[#4b4d52] font-semibold bg-slate-100 min-w-[110px]"
                        />
                      )}
                      <ResizableTh
                        resize={resize}
                        columnId="name"
                        label="이름"
                        style={{ width: activeCategory === 'ADV' ? '11%' : '10.4%' }}
                        className="text-center px-4 py-4 text-sm text-[#4b4d52] font-semibold bg-slate-100 w-[140px]"
                      />
                      <ResizableTh
                        resize={resize}
                        columnId="generation"
                        label="기수"
                        style={{ width: activeCategory === 'ADV' ? '8%' : '7.6%' }}
                        className="text-center px-4 py-4 text-sm text-[#4b4d52] font-semibold bg-slate-100 w-[100px]"
                      />
                      <ResizableTh
                        resize={resize}
                        columnId="track"
                        label="부문"
                        style={{ width: activeCategory === 'ADV' ? '12%' : '11.5%' }}
                        className="text-center px-4 py-4 text-sm text-[#4b4d52] font-semibold bg-slate-100 w-[110px]"
                      />
                      <ResizableTh
                        resize={resize}
                        columnId="username"
                        label="아이디"
                        style={{ width: activeCategory === 'ADV' ? '18%' : '17.8%' }}
                        className="text-center px-4 py-4 text-sm text-[#4b4d52] font-semibold bg-slate-100 min-w-[170px]"
                      />
                      <ResizableTh
                        resize={resize}
                        columnId="passwordReset"
                        label="비밀번호 재설정"
                        style={{ width: activeCategory === 'ADV' ? '20%' : '13.8%' }}
                        className="text-center px-2 py-4 text-sm text-[#4b4d52] font-semibold bg-slate-100 min-w-[96px]"
                      />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-sans">
                    {visibleRows.map((row, index) => (
                      <tr
                        key={row.teamId}
                        className="transition-colors divide-x divide-slate-200 h-12 hover:bg-slate-50/70"
                      >
                        <td className={BODY_CELL}>{index + 1}</td>
                        <td className="px-4 py-4 text-center text-[#4b4d52] font-normal text-sm whitespace-nowrap">
                          <FadeOverflowText text={row.teamTitle} />
                        </td>
                        {activeCategory === 'STUDY' && (
                          <td className="px-4 py-4 text-center text-[#4b4d52] font-normal text-sm whitespace-nowrap">
                            <FadeOverflowText text={studyKindLabel(row.studyKind)} />
                          </td>
                        )}
                        <td className="px-4 py-4 text-center whitespace-nowrap font-semibold text-slate-900 text-sm">
                          <FadeOverflowText text={row.name} />
                        </td>
                        <td className="px-4 py-4 text-center text-[#4b4d52] font-normal text-sm whitespace-nowrap">
                          <FadeOverflowText text={row.generation} />
                        </td>
                        <td className="px-4 py-4 text-center text-[#4b4d52] font-normal text-sm whitespace-nowrap">
                          <FadeOverflowText text={row.memberTrack} />
                        </td>
                        {row.account ? (
                          <>
                            <td className="px-4 py-4 text-center font-mono">
                              <div className="flex items-center justify-center gap-1.5">
                                <code className="min-w-0 px-2 py-0.5 rounded-sm bg-slate-100 text-slate-800 text-xs border border-slate-200/80">
                                  <FadeOverflowText text={row.account.username} />
                                </code>
                              </div>
                            </td>
                            <td className="px-2 py-4 text-center whitespace-nowrap">
                              <PasswordResetButton
                                name={row.name}
                                blockReason={passwordResetBlockReasonOf(me, {
                                  admin_id: row.account.id,
                                  role: row.account.role,
                                })}
                                onClick={() => openPasswordReset(row)}
                              />
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="px-4 py-4 text-center">
                              <span className="text-sm text-slate-500">발급 필요</span>
                            </td>
                            <td className="px-2 py-4" />
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollTableBox>
            </div>
          )}
        </SplitView>
      )}

      {/* 계정 발급 창 */}
      {showIssueCard && !isStudyBlocked && (
        <Dialog
          title={`${categoryLabel} 계정 발급`}
          closeLabel="계정 발급 창 닫기"
          onClose={() => setShowIssueCard(false)}
          width="lg"
          footer={
            <>
              <button
                type="button"
                onClick={() => setShowIssueCard(false)}
                className={`${PILL_BTN} text-slate-600 hover:bg-slate-100 hover:text-slate-900`}
              >
                취소
              </button>
              <button
                type="submit"
                form="host-issue-form"
                disabled={issuableRows.length === 0 || isSaving}
                className={PILL_OUTLINE}
              >
                발급
              </button>
            </>
          }
        >
          <form id="host-issue-form" noValidate onSubmit={handleIssueAccount} className="space-y-4">
            {/* 1. 팀: 계정이 없는 팀장의 팀만 */}
            <div>
              <label htmlFor="host-account-team" className={EDIT_FIELD_LABEL}>
                팀
              </label>
              <div
                className="relative"
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) {
                    setIsTeamMenuOpen(false);
                  }
                }}
              >
                <button
                  ref={issueTeamRef}
                  id="host-account-team"
                  type="button"
                  disabled={issuableRows.length === 0}
                  role="combobox"
                  aria-controls={isTeamMenuOpen ? 'host-issue-team-options' : undefined}
                  aria-activedescendant={
                    activeIssueTeam ? `host-team-option-${activeIssueTeam.teamId}` : undefined
                  }
                  aria-haspopup="listbox"
                  aria-expanded={isTeamMenuOpen}
                  aria-invalid={Boolean(issueErrors.team)}
                  aria-describedby="host-team-error"
                  onClick={() => {
                    setActiveIssueTeamIndex(
                      issuableRows.findIndex((row) => row.teamId === formTeamId),
                    );
                    setIsTeamMenuOpen(!isTeamMenuOpen);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape' && isTeamMenuOpen) {
                      event.preventDefault();
                      setIsTeamMenuOpen(false);
                    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                      event.preventDefault();
                      const down = event.key === 'ArrowDown';
                      const last = issuableRows.length - 1;
                      if (!isTeamMenuOpen) {
                        const selected = issuableRows.findIndex((row) => row.teamId === formTeamId);
                        setActiveIssueTeamIndex(selected >= 0 ? selected : down ? 0 : last);
                        setIsTeamMenuOpen(true);
                      } else {
                        setActiveIssueTeamIndex((index) =>
                          index < 0
                            ? down
                              ? 0
                              : last
                            : Math.max(0, Math.min(last, index + (down ? 1 : -1))),
                        );
                      }
                    } else if ((event.key === 'Enter' || event.key === ' ') && activeIssueTeam) {
                      event.preventDefault();
                      selectIssueTeam(activeIssueTeam.teamId);
                    }
                  }}
                  className={`h-10 w-full rounded-sm border bg-white px-3 pr-9 text-left text-sm text-slate-900 outline-none transition-colors hover:border-slate-300 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400 ${issueErrors.team ? 'border-red-600!' : 'border-slate-200'}`}
                >
                  {issuableRows.length === 0
                    ? `계정을 발급할 수 있는 ${categoryLabel} 팀이 없습니다`
                    : (selectedIssueRow?.teamTitle ?? '팀을 선택해 주세요')}
                </button>
                <ChevronDown
                  size={14}
                  aria-hidden="true"
                  className={`pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 transition-transform duration-200 ${isTeamMenuOpen ? 'rotate-180' : ''}`}
                />
                {isTeamMenuOpen && (
                  <div
                    id="host-issue-team-options"
                    role="listbox"
                    aria-label="팀 이름"
                    className="absolute inset-x-0 top-full z-20 mt-1.5 max-h-56 overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-[0_12px_32px_-14px_rgba(15,23,42,0.28)] animate-in fade-in slide-in-from-top-1 duration-150"
                  >
                    {issuableRows.map((row) => (
                      <button
                        key={row.teamId}
                        type="button"
                        role="option"
                        id={`host-team-option-${row.teamId}`}
                        tabIndex={-1}
                        aria-selected={row.teamId === formTeamId}
                        onClick={() => selectIssueTeam(row.teamId)}
                        className={`flex w-full items-center justify-between gap-3 border-b border-slate-100 px-4 py-2.5 text-left text-xs transition-colors duration-150 last:border-b-0 hover:bg-slate-50 focus:bg-slate-50 ${
                          row.teamId === (activeIssueTeam?.teamId ?? formTeamId)
                            ? 'bg-slate-100 font-semibold text-slate-950'
                            : 'text-slate-700'
                        }`}
                      >
                        <span className="min-w-0">
                          <FadeOverflowText text={row.teamTitle} />
                        </span>
                        <span className="shrink-0 text-xs font-normal text-slate-500">
                          {activeCategory === 'STUDY'
                            ? studyKindLabel(row.studyKind)
                            : row.trackLabel}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <FieldError id="host-team-error" error={issueErrors.team} />
            </div>

            {/* 2. 팀장과 그 기수·부문: 고른 팀의 현재 팀장(바꾸려면 출결 관리에서 팀장을 바꾼다) */}
            <div className="grid grid-cols-3 gap-3">
              {(
                [
                  ['팀장', selectedIssueRow?.name],
                  ['기수', selectedIssueRow?.generation],
                  ['부문', selectedIssueRow?.memberTrack],
                ] as const
              ).map(([label, value]) => (
                <div key={label}>
                  <span className={EDIT_FIELD_LABEL}>{label}</span>
                  <div className={FIELD_READONLY}>
                    {value ?? <span className="text-slate-400">-</span>}
                  </div>
                </div>
              ))}
            </div>

            {/* 3. 아이디·초기 비밀번호 */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_3fr]">
              <div>
                <label htmlFor="host-username" className={EDIT_FIELD_LABEL}>
                  아이디
                </label>
                <input
                  id="host-username"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={USERNAME_MAX_LENGTH}
                  placeholder="아이디 입력"
                  value={formUsername}
                  onChange={(e) => {
                    setFormUsername(e.target.value);
                    clearIssueError('username');
                  }}
                  aria-invalid={Boolean(issueErrors.username)}
                  aria-describedby="host-username-error"
                  className={`${FIELD_INPUT} ${issueErrors.username ? 'border-red-600!' : 'border-slate-200'}`}
                />
                <FieldError id="host-username-error" error={issueErrors.username} />
              </div>
              <div>
                <label htmlFor="host-password" className={EDIT_FIELD_LABEL}>
                  초기 비밀번호
                </label>
                <input
                  id="host-password"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="비밀번호 입력"
                  value={formPassword}
                  onChange={(e) => {
                    setFormPassword(e.target.value);
                    clearIssueError('password');
                  }}
                  aria-invalid={Boolean(issueErrors.password)}
                  aria-describedby="host-password-error"
                  className={`${FIELD_INPUT} ${issueErrors.password ? 'border-red-600!' : 'border-slate-200'}`}
                />
                <FieldError
                  id="host-password-error"
                  hint={PASSWORD_HINT}
                  error={issueErrors.password}
                />
              </div>
            </div>
          </form>
        </Dialog>
      )}

      {passwordResetTarget && (
        <Dialog
          title="비밀번호 재설정"
          onClose={() => setPasswordResetTarget(null)}
          closeLabel="비밀번호 재설정 창 닫기"
          footer={
            <>
              <button
                type="button"
                onClick={() => setPasswordResetTarget(null)}
                className={`${PILL_BTN} text-slate-600 hover:bg-slate-100 hover:text-slate-900`}
              >
                취소
              </button>
              <button
                type="submit"
                form="host-password-reset-form"
                disabled={isSaving}
                className={PILL_OUTLINE}
              >
                재설정
              </button>
            </>
          }
        >
          <form id="host-password-reset-form" noValidate onSubmit={handleResetPassword}>
            <label htmlFor="new-host-password" className={EDIT_FIELD_LABEL}>
              새 비밀번호
            </label>
            <input
              id="new-host-password"
              type="text"
              autoComplete="off"
              spellCheck={false}
              placeholder="새 비밀번호 직접 입력"
              value={newPassword}
              onChange={(event) => {
                setNewPassword(event.target.value);
                setNewPasswordError(undefined);
              }}
              aria-invalid={Boolean(newPasswordError)}
              aria-describedby="new-host-password-error"
              className={`${FIELD_INPUT} focus:border-slate-400 ${newPasswordError ? 'border-red-600!' : ''}`}
            />
            <FieldError
              id="new-host-password-error"
              hint={PASSWORD_HINT}
              error={newPasswordError}
            />
          </form>
        </Dialog>
      )}

      {/* 계정 전달문 창(카카오톡·슬랙 전달용) */}
      {deliveryModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="host-delivery-title"
          onKeyDown={(event) => {
            if (event.key === 'Escape') setDeliveryModal(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-xs animate-in fade-in duration-150"
        >
          <div className="w-full max-w-lg overflow-hidden rounded-lg border border-slate-200 bg-white shadow-[0_24px_60px_-18px_rgba(15,23,42,0.38)]">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3
                id="host-delivery-title"
                className="min-w-0 text-sm font-bold text-slate-900 text-wrap-balance"
              >
                {deliveryModal.title} 계정 전달문
              </h3>
              <button
                type="button"
                onClick={() => setDeliveryModal(null)}
                aria-label="전달문 닫기"
                className="flex size-10 shrink-0 items-center justify-center rounded-sm text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3 px-6 py-5">
              <textarea
                ref={deliveryTextRef}
                rows={11}
                aria-label="계정 전달문 내용"
                value={deliveryModal.text}
                onChange={(e) => setDeliveryModal({ ...deliveryModal, text: e.target.value })}
                className="w-full resize-none rounded-sm border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-6 text-slate-700 outline-none transition-[background-color,border-color,box-shadow] focus:bg-white"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setDeliveryModal(null)}
                  className={PILL_OUTLINE}
                >
                  완료
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
