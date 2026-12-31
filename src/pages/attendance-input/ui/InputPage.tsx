import { useEffect, useMemo, useState } from 'react';
import { EmptyState } from '@/shared/ui/empty/EmptyState';

import { sessionKey } from '@/entities/attendance/model/lib';
import { EditToggleButton } from '@/entities/attendance/ui/EditToggleButton';
import { defaultWeekNum, weekStatusOf, type WeekInfo } from '@/entities/attendance/model/week';
import type {
  AttendanceState,
  AttendanceStatus,
  SessionRecord,
} from '@/entities/attendance/model/types';
import { studyDisplayName } from '@/entities/study-team/model/db';
import type { Member, StudyTeamInfo } from '@/entities/study-team/model/types';
import type { UserRole } from '@/entities/user/model/types';
import { uploadFile } from '@/shared/lib/file';
import { alertApiError } from '@/shared/lib/alertApiError';
import { registerLeaveGuard } from '@/shared/lib/leaveGuard';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import {
  BODY_CELL,
  HEAD_ROW,
  NAME_CELL,
  ROW_CLASS,
  TEXT_BODY,
} from '@/shared/ui/table/tableStyles';
import { useColumnResize } from '@/shared/ui/table/useColumnResize';
import { getTrackLabel, TRACKS, trackLabelOf } from '@/entities/track/model/track';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';

import { PhotoLightbox, PhotoSlot } from './EvidenceSlots';
import {
  CancelEditButton,
  HostListHeader,
  InputPageHeader,
  InputSplitLayout,
  MemberTh,
  NumberTabBar,
  PanelHeader,
  StatusButtons,
  StatusText,
  SubmissionLabel,
  SubmitIconButton,
  TeamCard,
} from './InputPageParts';

/** 팀원 표의 열 id. */
type MemberColumnId = 'name' | 'year' | 'track' | 'status' | 'memo';
/** 팀원 표를 처음 그릴 때의 열 너비(px). 출결 버튼·비고 입력칸이 깨지지 않는 폭이다. 비고는 최소 폭이다. */
const DEFAULT_MEMBER_COL_WIDTHS: Record<MemberColumnId, number> = {
  name: 110,
  year: 75,
  track: 85,
  status: 150,
  memo: 280,
};
const MEMBER_COLUMN_IDS: readonly MemberColumnId[] = ['name', 'year', 'track', 'status', 'memo'];

// ─── Page: ADV Term 출결 입력 (HOST 팀장 전용 페이지) ───────────────────────────
// 스터디 출결 입력은 StudyInputPage가 맡는다.

// 출결 입력은 출석/결석만 고른다(미정 버튼 없음).
const STATUS_OPTIONS: { value: AttendanceStatus; label: string; tone: AttendanceStatus }[] = [
  { value: 'present', label: '출석', tone: 'present' },
  { value: 'absent', label: '결석', tone: 'absent' },
];

const padDatePart = (value: string | number) => String(value).padStart(2, '0');

function toLocalDateTimeValue(date: Date) {
  return `${date.getFullYear()}-${padDatePart(date.getMonth() + 1)}-${padDatePart(date.getDate())} ${padDatePart(date.getHours())}:${padDatePart(date.getMinutes())}`;
}

function formatSubmittedAt(value: string) {
  const match = value.match(
    /^\d{4}[-.]\s*(\d{1,2})[-.]\s*(\d{1,2})[.\sT]+(?:(오전|오후)\s*)?(\d{1,2})(?::|시\s*)(\d{1,2})?/,
  );

  if (!match) return value;

  const [, month, day, meridiem, rawHour, minute = '00'] = match;
  let hour = Number(rawHour);

  if (meridiem === '오전' && hour === 12) hour = 0;
  if (meridiem === '오후' && hour < 12) hour += 12;

  return `${padDatePart(month)}-${padDatePart(day)} ${padDatePart(hour)}:${padDatePart(minute)}`;
}

/** 마감된 주차의 출결 수정 버튼에 마우스를 올리면 보이는 이유. */
const CLOSED_WEEK_REASON =
  '마감된 출결은 수정할 수 없습니다. 수정이 필요하면 운영지원팀에 문의해 주세요.';

interface PhotoDraft {
  url: string | null;
  name: string | null;
  size: string | null;
}

export function InputPage({
  attendance,
  setAttendance,
  currentHostTeam,
  advTeams = [],
  membersMap,
  currentRole,
  onSubmitWeek,
  pageTitle,
  weeks,
  currentWeekNum = null,
  currentPeriod = null,
  advLeaderEntryFromWeek = null,
}: {
  attendance: AttendanceState;
  setAttendance: React.Dispatch<React.SetStateAction<AttendanceState>>;
  currentHostTeam: string;
  advTeams?: StudyTeamInfo[];
  membersMap: Record<string, Member[]>;
  /** 주차 출결(출결·비고·사진)을 제출 API로 보낸다. 실패하면 오류를 던진다. */
  onSubmitWeek: (teamId: string, weekNum: number, record: SessionRecord) => Promise<void>;
  currentRole: UserRole;
  pageTitle?: string;
  /** 주차와 활성 상태(DB의 weeks). 진행 예정 주차는 입력할 수 없고, 진행 중 주차만 입력할 수 있다. */
  weeks: WeekInfo[];
  /** 현재 반기의 지금 주차(반기 API). 반기 시작 전이면 null. */
  currentWeekNum?: number | null;
  /** 현재 반기의 지금 기간(반기 API). 처음 여는 탭에 쓴다. */
  currentPeriod?: '방학' | '학기' | null;
  /** ADV 팀장 입력 시작 주차(반기 설정). 그 앞 주차는 ADV 출결 관리 탭에서 입력한다. null이면 팀장 입력을 열지 않는다. */
  advLeaderEntryFromWeek?: number | null;
}) {
  const [termPeriod, setTermPeriod] = useState<'방학' | '학기'>(currentPeriod ?? '방학');

  const isHost = currentRole === 'HOST';

  // 팀장 입력 시작 주차(반기 설정) 전 주차는 ADV 출결 관리 탭에서 입력·제출하므로 이 탭에서는 그 주차에 접근할 수 없다.
  const isBlockedWeek = (targetWeek: number) =>
    advLeaderEntryFromWeek === null || targetWeek < advLeaderEntryFromWeek;

  // 선택한 팀의 id
  const [selectedTeam, setSelectedTeam] = useState<string>(() => {
    if (currentRole === 'HOST' && currentHostTeam) return currentHostTeam;
    return advTeams[0]?.id ?? '';
  });

  // 볼 수 있는 팀은 서버가 거른다(HOST는 본인이 팀장인 진행 중 그룹만).
  useEffect(() => {
    // 선택한 팀이 이 탭의 목록에 없으면(탭 전환, 진행 중이 아닌 그룹) HOST는 맡은 팀, 그 밖에는 목록의 첫 팀을 고른다.
    // HOST가 그룹을 여럿 맡았으면 목록에서 다른 팀을 고를 수 있다.
    if (!advTeams.some((t) => t.id === selectedTeam)) {
      const hostTeam = isHost ? advTeams.find((t) => t.id === currentHostTeam) : undefined;
      setSelectedTeam((hostTeam ?? advTeams[0])?.id ?? '');
    }
  }, [advTeams, isHost, currentHostTeam, selectedTeam]);

  const handlePeriodChange = (period: '방학' | '학기') => {
    setTermPeriod(period);
    // ADV는 방학 1~8주차, 학기 9~16주차. 접근할 수 있는 주차 중 기본 주차(진행 중 → 마지막 종료 → 첫 주차)로 옮긴다.
    setWeekNum(
      defaultWeekNum(
        weeks.filter(
          (w) => (period === '학기' ? w.weekNum >= 9 : w.weekNum <= 8) && !isBlockedWeek(w.weekNum),
        ),
      ),
    );
  };

  // 화면에 보이는 주차 표: 학기는 9~16주차, 방학은 1~8주차
  const visibleWeeks = useMemo(
    () => weeks.filter((w) => (termPeriod === '학기' ? w.weekNum >= 9 : w.weekNum <= 8)),
    [weeks, termPeriod],
  );
  const accessibleWeeks = useMemo(
    () =>
      visibleWeeks.filter(
        (w) => advLeaderEntryFromWeek !== null && w.weekNum >= advLeaderEntryFromWeek,
      ),
    [visibleWeeks, advLeaderEntryFromWeek],
  );
  // 처음 여는 주차: 반기 API의 지금 주차. 이 탭에서 다룰 수 없는 주차면 보이는 주차 중 기본 주차.
  const [weekNum, setWeekNum] = useState(() =>
    currentWeekNum !== null && accessibleWeeks.some((w) => w.weekNum === currentWeekNum)
      ? currentWeekNum
      : defaultWeekNum(accessibleWeeks),
  );
  const weekStatus = weekStatusOf(weeks, weekNum);
  const isPastWeek = weekStatus === 'CLOSED';
  const isFutureWeek = weekStatus === 'UPCOMING';
  const isOpenWeek = weekStatus === 'OPEN';
  // 아직 오지 않은(진행 예정) 주차도 미리 입력할 수 있다. 제출은 세션이 열린 뒤에 한다.
  const isInputWeek = isOpenWeek || isFutureWeek;
  const [isEditing, setIsEditing] = useState(false);

  // 방학/학기 변경 시 주차 동기화
  useEffect(() => {
    if (!accessibleWeeks.some((w) => w.weekNum === weekNum)) {
      setWeekNum(defaultWeekNum(accessibleWeeks));
    }
  }, [accessibleWeeks, weekNum]);

  // 미래 주차(진행 예정)로 옮기기 전에 브라우저 확인 창으로 한 번 묻는다.
  const confirmFutureWeek = (targetWeek: number) =>
    window.confirm(
      `${targetWeek}주차는 아직 진행 전입니다. 미리 입력할 수 있고, 제출은 세션이 열린 뒤에 할 수 있습니다.\n이동할까요?`,
    );

  const handleSelectWeek = (targetWeek: number) => {
    if (targetWeek === weekNum || isBlockedWeek(targetWeek)) return;
    if (weekStatusOf(weeks, targetWeek) === 'UPCOMING') {
      if (!confirmFutureWeek(targetWeek)) return;
    }
    setWeekNum(targetWeek);
  };

  const [memos, setMemos] = useState<Record<string, string>>({});
  const [extStatuses, setExtStatuses] = useState<Record<string, Record<string, AttendanceStatus>>>(
    {},
  );

  /** 고른 사진의 초안(팀·주차별). 지운 사진은 url이 null이고, 건드리지 않았으면 항목이 없다. */
  const [photoDrafts, setPhotoDrafts] = useState<Record<string, PhotoDraft>>({});
  /** 제출 요청을 보내는 중. 응답이 올 때까지 입력과 제출을 막는다. */
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 초안은 팀·주차마다 따로 남으므로, 이 화면을 떠날 때만 묻는다(R12-14).
  const hasDraft = [extStatuses, memos, photoDrafts].some(
    (drafts) => Object.keys(drafts).length > 0,
  );
  useEffect(() => {
    if (!hasDraft) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    const unregister = registerLeaveGuard(() =>
      window.confirm('제출하지 않은 ADV 출결을 버리고 이동할까요?'),
    );
    return () => {
      window.removeEventListener('beforeunload', warn);
      unregister();
    };
  }, [hasDraft]);

  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState<boolean>(false);

  const weekId = `w${weekNum}`;
  const key = sessionKey(weekId, 'study', selectedTeam);
  // 제출 전 입력(출결·비고)은 화면 초안에만 두고, 제출(또는 수정 저장)할 때 DB에 반영한다. 그때까지 DB는 미정이다.
  const draftKey = key || weekId;
  const submittingReason = isSubmitting ? '제출하는 중입니다' : null;
  const rec: SessionRecord = attendance?.[key]
    ? attendance[key]
    : {
        statuses: {},
        memos: {},
        photo: null,
        photoUrl: null,
        submitted: false,
        submittedAt: null,
      };

  const isSubmitted = Boolean(rec?.submitted);
  // 열려있는 주차에서는 미제출 상태이거나, 사용자가 [수정] 버튼을 눌렀을 때만 수정 가능
  // 볼 수 있는 주차가 없으면(시작 주차가 그 기간 뒤) 기본 주차가 막힌 주차일 수 있어 입력을 잠근다.
  const canEdit =
    isInputWeek && !isBlockedWeek(weekNum) && (!isSubmitted || isEditing) && !isSubmitting;
  // 활동 사진은 출결과 같은 규칙이다: 제출 전이거나, 제출 후에는 수정 모드(연필 버튼)에서만 바꾼다.
  const canEditPhoto = canEdit && !isFutureWeek;

  // 팀이나 주차 변경 시 수정 모드 자동 해제
  useEffect(() => {
    setIsEditing(false);
  }, [selectedTeam, weekNum]);

  const members = membersMap[selectedTeam] ?? [];

  const memberResize = useColumnResize({
    columnIds: MEMBER_COLUMN_IDS,
    storageKey: 'boaz_table_columns:attendance-input-members',
  });
  /** 끌기 전 열 너비. 끈 뒤에는 useColumnResize의 너비를 쓴다. */
  const memberColWidth = (id: MemberColumnId) =>
    memberResize.widthOf(id) ?? DEFAULT_MEMBER_COL_WIDTHS[id];

  const currentStudy = advTeams.find((s) => s.id === selectedTeam);
  const selectedTeamName = currentStudy?.teamName ?? '';

  const photo: PhotoDraft = photoDrafts[draftKey] ?? {
    url: rec.photoUrl ?? null,
    name: rec.photoName || rec.photo || null,
    size: rec.photoSize ?? null,
  };

  function getStatus(memberId: string): AttendanceStatus {
    // DB에 없는 값은 미정으로 보인다.
    const fallbackStatus: AttendanceStatus = 'unmarked';
    const rawStatus =
      extStatuses[draftKey]?.[memberId] ?? rec?.statuses?.[memberId] ?? fallbackStatus;
    // 출석/결석/미정만 사용한다. 그 외 상태는 결석으로 본다.
    if (rawStatus !== 'present' && rawStatus !== 'absent' && rawStatus !== 'unmarked') {
      return 'absent';
    }
    // 세션이 열린 주차는 고르지 않은 값(DB의 미정 포함)을 출석에서 시작하고, 결석인 사람만 바꿔 제출한다.
    if (isOpenWeek && rawStatus === 'unmarked') {
      return 'present';
    }
    return rawStatus;
  }

  function setStatus(memberId: string, val: AttendanceStatus) {
    // 세션 오픈 전에는 버튼만 보이고 선택할 수 없다.
    if (!canEdit || isFutureWeek) {
      return;
    }
    setExtStatuses((prev) => ({
      ...prev,
      [draftKey]: { ...(prev[draftKey] ?? {}), [memberId]: val },
    }));
  }

  function getMemo(memberId: string): string {
    const memoKey = `${draftKey}-${memberId}`;
    return memos[memoKey] ?? rec?.memos?.[memberId] ?? '';
  }

  function setMemo(memberId: string, val: string) {
    if (!canEdit) {
      return;
    }
    const memoKey = `${draftKey}-${memberId}`;
    setMemos((prev) => ({ ...prev, [memoKey]: val }));
  }

  async function handlePhotoSelect(file: File) {
    if (!canEditPhoto) {
      return;
    }
    let url: string;
    try {
      ({ url } = await uploadFile(file));
    } catch {
      window.alert('사진을 읽지 못했습니다. 다시 선택해 주세요.');
      return;
    }
    const sizeStr =
      file.size > 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.round(file.size / 1024)} KB`;

    setPhotoDrafts((prev) => ({ ...prev, [draftKey]: { url, name: file.name, size: sizeStr } }));
  }

  function handleRemovePhoto() {
    if (!canEditPhoto) {
      return;
    }
    setPhotoDrafts((prev) => ({ ...prev, [draftKey]: { url: null, name: null, size: null } }));
  }

  /** 고른 팀·주차의 출결·비고·사진 초안을 버린다. 제출된 값이 보인다. */
  function clearDraft() {
    setExtStatuses((prev) => {
      const next = { ...prev };
      delete next[draftKey];
      return next;
    });
    setMemos((prev) =>
      Object.fromEntries(
        Object.entries(prev).filter(([memoKey]) => !memoKey.startsWith(`${draftKey}-`)),
      ),
    );
    setPhotoDrafts((prev) => {
      const next = { ...prev };
      delete next[draftKey];
      return next;
    });
  }

  function handleCancelEdit() {
    clearDraft();
    setIsEditing(false);
  }

  async function submit() {
    // 아직 오지 않은 주차는 미리 입력만 해 둘 수 있고 제출은 세션이 열린 뒤에 한다.
    if (!key || !canEdit || isFutureWeek) {
      return;
    }

    if (!photo.url) {
      const confirmNoPhoto = window.confirm(
        '출석 인증 사진이 없습니다. 운영지원팀이 출석을 확인하려면 사진이 필요합니다.\n사진 없이 제출할까요?',
      );
      if (!confirmNoPhoto) {
        return;
      }
    }

    const currentStatuses: Record<string, AttendanceStatus> = {};
    const currentMemos: Record<string, string> = {};
    members.forEach((m) => {
      currentStatuses[m.id] = getStatus(m.id);
      const memo = getMemo(m.id);
      if (memo) {
        currentMemos[m.id] = memo;
      }
    });

    const nextRecord: SessionRecord = {
      statuses: currentStatuses,
      memos: currentMemos,
      submitted: true,
      photo: photo.name || `스터디_${selectedTeamName}_${weekNum}주차.jpg`,
      photoUrl: photo.url,
      photoName: photo.name || `스터디_${selectedTeamName}_${weekNum}주차.jpg`,
      photoSize: photo.size || '2.1 MB',
      pdfUrl: null,
      pdfName: null,
      pdfSize: null,
      submittedAt: toLocalDateTimeValue(new Date()),
    };
    setIsSubmitting(true);
    try {
      await onSubmitWeek(selectedTeam, weekNum, nextRecord);
      setAttendance((prev) => ({ ...prev, [key]: nextRecord }));
      clearDraft();
      setIsEditing(false);
    } catch (error) {
      // 입력한 값은 그대로 둔다(R10-4).
      alertApiError(error);
    } finally {
      setIsSubmitting(false);
    }
  }

  // 끌기 전에는 기본 너비 합을 최소 폭으로 두고(비고 열이 남는 폭을 채움), 끈 뒤에는 열 너비 합으로 고정한다.
  const memberTableStyle = memberResize.tableStyle ?? {
    minWidth: MEMBER_COLUMN_IDS.reduce((sum, id) => sum + DEFAULT_MEMBER_COL_WIDTHS[id], 0),
  };

  // 확장하면 제목 줄을 숨기고 주차 줄은 패널 안에 둔다(출결 관리와 같음). 팀이 없으면 축소 버튼도 없어 분할로 둔다.
  const isExpanded = isFullScreen && advTeams.length > 0;
  const weekBar = (
    <NumberTabBar
      unit="주차"
      resetKey={termPeriod}
      activeId={weekNum}
      onSelect={handleSelectWeek}
      items={visibleWeeks.map((w) => {
        const isBlocked = isBlockedWeek(w.weekNum);
        const isFuture = w.status === 'UPCOMING';
        return {
          id: w.weekNum,
          label: w.label,
          isBlocked,
          isFuture,
          title: isBlocked
            ? `${w.weekNum}주차는 ADV 출결 관리 탭에서 입력합니다`
            : isFuture
              ? `${w.weekNum}주차 (진행 예정)`
              : `${w.weekNum}주차`,
        };
      })}
    />
  );

  return (
    <div className="flex flex-col flex-1 h-full min-h-0 space-y-3 w-full">
      {!isExpanded && (
        <InputPageHeader
          title={pageTitle || 'ADV Term 출결 입력'}
          period={termPeriod}
          onPeriodChange={handlePeriodChange}
        />
      )}

      {!isExpanded && weekBar}

      <InputSplitLayout
        isFullScreen={isExpanded}
        isPanelBoxed={advTeams.length > 0}
        list={
          <>
            {isHost && <HostListHeader />}

            {advTeams.length === 0 ? (
              <EmptyState variant="group" title="등록된 팀이 없습니다." />
            ) : (
              <div className="space-y-4">
                {TRACKS.map((track) => {
                  const trackTeams = advTeams.filter((t) => t.track === track);
                  if (trackTeams.length === 0) return null;

                  return (
                    <div key={track} className="space-y-2">
                      <div className="px-1 pt-1">
                        <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                          {getTrackLabel(track, trackTeams[0].cohort)}
                        </span>
                      </div>

                      <div className="space-y-2">
                        {trackTeams.map((team) => (
                          <TeamCard
                            key={team.id || team.teamName}
                            isCompact
                            title={studyDisplayName(team)}
                            subtitle={team.leaderName ? `팀장: ${team.leaderName}` : undefined}
                            isSelected={selectedTeam === team.id}
                            onSelect={() => setSelectedTeam(team.id)}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        }
      >
        {advTeams.length === 0 ? (
          <EmptyState
            variant="first"
            title="등록된 팀이 없습니다."
            description={
              isHost
                ? '배정된 담당 팀이 없습니다. 운영지원팀에 문의하세요.'
                : 'ADV 출결 관리에서 팀을 개설하면 출결 입력을 시작할 수 있습니다.'
            }
          />
        ) : (
          <>
            <PanelHeader
              title={currentStudy ? studyDisplayName(currentStudy) : selectedTeamName}
              isHost={isHost}
              isFullScreen={isExpanded}
              onToggleFullScreen={() => setIsFullScreen(!isFullScreen)}
            >
              {isPastWeek && !isSubmitted ? (
                <SubmissionLabel label="미제출" />
              ) : isSubmitted ? (
                isEditing && !isSubmitting ? (
                  <CancelEditButton onClick={handleCancelEdit} />
                ) : (
                  <SubmissionLabel
                    label="제출 완료"
                    time={rec?.submittedAt ? formatSubmittedAt(rec.submittedAt) : null}
                  />
                )
              ) : (
                // 아직 열리지 않은 주차는 쓸 수 없고, 마우스를 올리면 금지 표시와 이유가 뜬다.
                <SubmitIconButton
                  blockedReason={
                    isFutureWeek ? '세션이 열린 뒤에 제출할 수 있습니다' : submittingReason
                  }
                  onClick={() => void submit()}
                />
              )}
            </PanelHeader>
            {isExpanded && weekBar}

            {/* contents: 패널의 줄 간격(space-y)이 사진 칸 아래에 붙지 않게 해 표 위치를 전과 같게 둔다. */}
            <div className="contents">
              <PhotoSlot
                url={photo.url}
                alt={`${selectedTeamName} ${termPeriod} ${weekNum}주차 인증 사진`}
                isEditMode={canEdit}
                canChange={canEditPhoto}
                emptyMessage={
                  isFutureWeek
                    ? '세션 오픈 후 사진을 등록할 수 있습니다'
                    : isPastWeek
                      ? '등록된 사진이 없습니다 (마감)'
                      : isSubmitted && !isEditing
                        ? '등록된 사진이 없습니다'
                        : '사진을 등록해 주세요'
                }
                onSelect={(file) => void handlePhotoSelect(file)}
                onRemove={handleRemovePhoto}
                onZoom={() => setLightboxOpen(true)}
              />
            </div>

            {members.length === 0 ? (
              <EmptyState
                variant="first"
                title="등록된 팀원이 없습니다."
                description="팀 개설 시 등록된 팀원 명단이 표시됩니다."
              />
            ) : (
              <div className="w-full rounded-md border border-slate-200 bg-white overflow-hidden shadow-2xs">
                <ScrollTableBox className="select-none relative">
                  <table
                    className="w-full text-sm table-fixed border-collapse"
                    style={memberTableStyle}
                  >
                    <thead className="bg-slate-100 select-none">
                      <tr className={HEAD_ROW}>
                        <MemberTh
                          id="name"
                          label="이름"
                          resize={memberResize}
                          width={memberColWidth('name')}
                        />
                        <MemberTh
                          id="year"
                          label="기수"
                          resize={memberResize}
                          width={memberColWidth('year')}
                        />
                        <MemberTh
                          id="track"
                          label="부문"
                          resize={memberResize}
                          width={memberColWidth('track')}
                        />
                        <MemberTh
                          id="status"
                          label="출결"
                          resize={memberResize}
                          width={memberColWidth('status')}
                        />
                        {/* 끌기 전에는 비고가 남는 폭을 채운다(너비를 정하지 않음). */}
                        <MemberTh
                          id="memo"
                          label="비고"
                          isWide
                          resize={memberResize}
                          width={memberResize.widthOf('memo')}
                          minWidth={DEFAULT_MEMBER_COL_WIDTHS.memo}
                        >
                          {/* 연필로 수정을 시작하고, 수정 중에는 같은 자리의 체크로 저장한다. */}
                          {(isEditing || (isSubmitted && isInputWeek)) && (
                            <EditToggleButton
                              isInHeadCell
                              isEditing={isEditing}
                              doneLabel="저장"
                              blockedReason={submittingReason}
                              onClick={() => (isEditing ? void submit() : setIsEditing(true))}
                            />
                          )}
                          {/* 마감된 주차: 수정할 수 없으므로 연필을 흐리게 두고, 마우스를 올리면 금지 표시와 이유가 뜬다. */}
                          {isPastWeek && (
                            <EditToggleButton
                              isInHeadCell
                              isEditing={false}
                              doneLabel="저장"
                              blockedReason={CLOSED_WEEK_REASON}
                            />
                          )}
                        </MemberTh>
                      </tr>
                    </thead>
                    {members.map((m) => {
                      const s = getStatus(m.id);
                      const currentMemo = getMemo(m.id);
                      return (
                        <tbody
                          key={m.id}
                          className="border-b border-slate-200 last:border-b-0 font-mono [&>tr+tr]:border-t [&>tr+tr]:border-slate-200"
                        >
                          <tr className={ROW_CLASS}>
                            <td className={NAME_CELL}>
                              <FadeOverflowText text={m.name} />
                            </td>
                            <td className={`${BODY_CELL} whitespace-nowrap`}>
                              {m.year ? `${m.year}기` : '—'}
                            </td>
                            <td className={`${BODY_CELL} font-sans whitespace-nowrap`}>
                              {trackLabelOf(m.track, Number(m.year)) ?? '-'}
                            </td>
                            <td className="relative px-2 py-1.5 text-center">
                              {canEdit ? (
                                <StatusButtons
                                  value={s}
                                  options={STATUS_OPTIONS}
                                  disabled={isFutureWeek}
                                  onSelect={(value) => setStatus(m.id, value)}
                                />
                              ) : (
                                <StatusText status={s} />
                              )}
                            </td>
                            <td className="relative border-l border-slate-200 px-3 py-2 text-center">
                              {canEdit ? (
                                <div className="h-8 flex items-center justify-center">
                                  <input
                                    type="text"
                                    value={currentMemo}
                                    onChange={(e) => setMemo(m.id, e.target.value)}
                                    placeholder="—"
                                    aria-label={`${m.name} 비고`}
                                    className="w-full h-8 text-center px-3 text-xs font-sans text-slate-700 placeholder:text-slate-500 placeholder:font-mono rounded-sm bg-white border border-slate-200 hover:border-slate-300 outline-none transition-all shadow-2xs"
                                  />
                                </div>
                              ) : (
                                <div
                                  className={`h-8 leading-8 text-center font-sans text-sm font-normal ${TEXT_BODY} px-2`}
                                >
                                  {currentMemo ? (
                                    <FadeOverflowText text={currentMemo} />
                                  ) : (
                                    <span className="text-slate-500 font-mono">—</span>
                                  )}
                                </div>
                              )}
                            </td>
                          </tr>
                        </tbody>
                      );
                    })}
                  </table>
                </ScrollTableBox>
              </div>
            )}
          </>
        )}
      </InputSplitLayout>

      {lightboxOpen && photo.url && (
        <PhotoLightbox
          url={photo.url}
          caption={`${selectedTeamName} · ${weekNum}주차 출석 인증 사진 (${photo.name})`}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </div>
  );
}
