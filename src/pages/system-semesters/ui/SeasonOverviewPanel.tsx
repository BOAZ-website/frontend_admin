import { useState } from 'react';
import { createPortal, flushSync } from 'react-dom';

import { MAX_VOID_WEEKS } from '@/entities/cohort/model/schedule';
import type { Season, SeasonWeek } from '@/entities/cohort/model/season';
import { useScoreRuleSets } from '@/entities/cohort/model/useScoreRuleSets';
import { getTrackLabel, TRACKS } from '@/entities/track/model/track';
import { toLoadFailure } from '@/shared/lib/formatApiError';
import { SelectDropdown } from '@/shared/ui/SelectDropdown';
import { InlineLoadFailure } from '@/shared/ui/status/InlineLoadFailure';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';
import { Toast } from '@/shared/ui/Toast';
import { UnderlineTabs } from '@/shared/ui/tabs/UnderlineTabs';
import { PILL_BTN, PILL_DANGER, PILL_OUTLINE } from '@/shared/ui/systemStyles';
import { Tooltip } from '@/shared/ui/Tooltip';

import { loadSemesterTab, saveSemesterTab } from '../model/viewMemory';
import type { SemesterActivity } from '@/entities/cohort/model/dto';
import {
  commonWeeksOfForm,
  errorIdOf,
  periodTextKey,
  type ScheduleField,
  scheduleFieldId,
  WEEKDAY_OPTIONS,
  withStart,
  ACTIVITIES,
  ADV_NOTICE_ID,
  advStartNotice,
} from '../model/scheduleForm';
import { useExistingSemester } from '../model/useExistingSemester';
import { activityRowsOf, type CalendarFocus, calendarMarksOf } from '../model/calendarMarks';
import { RosterPicker } from './RosterPicker';
import { SemesterNameTitle } from './SemesterNameTitle';
import { RosterSection } from './RosterSection';
import { SeasonActivityList } from './SeasonActivityList';
import { blurOutside } from './blurOutside';
import { DateField } from './DateField';
import { SchedulePreviewCalendar } from './SchedulePreviewCalendar';
import { VoidWeekGrid } from './VoidWeekGrid';
import { ScoreRuleDetail } from '@/entities/score-rule/ui/ScoreRuleDetail';
import { fetchScoreRules } from '@/entities/score-rule/api/scoreRuleApi';
import { useLoaded } from '@/shared/lib/useLoaded';
import { SemesterCalendar } from './SemesterCalendar';
import { GroupList, GroupRow } from './SectionBox';

/** ADV 출결 제출(팀이 올리는 출결) 시작 주차를 비우는 선택지. 그때는 제출을 열지 않는다. */
const ENTRY_CLOSED = 'closed';

const TABS = ['settings', 'schedule', 'roster', 'roster-add', 'score-rule'] as const;
type Tab = (typeof TABS)[number];
const isTab = (value: string | null): value is Tab => TABS.some((tab) => tab === value);

interface SeasonOverviewPanelProps {
  season: Season;
  onChanged: () => void;
  onActivate?: () => void;
  isActivating?: boolean;
  /** 진행 예정 반기를 지운다. 있으면 탭 줄 오른쪽에 삭제 버튼을 둔다. */
  onRemove?: () => void;
  /** 패널 제목 자리(SplitView titleSlotRef). 진행 예정 반기는 여기에 이름을 고치는 제목을 그린다. */
  titleSlot?: HTMLElement | null;
  /** 반기 설정 권한(SEASON_CONFIG_WRITE). 없으면 일정, 휴강을 보기만 한다. */
  canConfig: boolean;
  /** 명단 권한(ATTENDANCE_ROSTER_WRITE). 없으면 명단 편집, 명단 추가를 숨긴다. */
  canWriteRoster: boolean;
}

/** 페이지가 포커스를 가질 때(확인 창을 닫은 뒤 되찾은 때 포함) 다음 차례에 풀린다. */
const pageFocused = (): Promise<void> =>
  new Promise((resolve) => {
    const resolveLater = () => window.setTimeout(resolve, 0);
    if (document.hasFocus()) resolveLater();
    else window.addEventListener('focus', resolveLater, { once: true });
  });

/** useLoaded는 load가 바뀌면 다시 읽으므로 모듈 최상위에 둔다. */
const loadScoreRules = () => fetchScoreRules();

/**
 * 반기 한 개. 탭: 설정(진행 예정만, 맨 앞), 일정(달력), 명단. 점수 규칙·활성화는 탭 줄 오른쪽에 둔다.
 * 상태·기수는 따로 보이지 않는다: 상태는 왼쪽 목록 묶음이, 기수는 주차 표 줄 이름이 이미 보여 준다.
 * 처리는 useExistingSemester가 맡는다.
 */
export function SeasonOverviewPanel(props: SeasonOverviewPanelProps) {
  const { season, onActivate, isActivating = false } = props;
  const view = useExistingSemester(props);
  // 새로고침해도 그 반기에서 보던 탭에 머문다(viewMemory). 처음 여는 반기는 진행 예정이면 설정, 아니면 일정 탭부터 연다.
  // 이 반기에 없는 탭이면 아래에서 일정 탭으로 돌린다.
  const [pickedTab, setPickedTab] = useState<Tab>(() => {
    const saved = loadSemesterTab(season.id);
    if (isTab(saved)) return saved;
    return season.status === 'DRAFT' ? 'settings' : 'schedule';
  });
  const applyTab = (next: Tab) => {
    setPickedTab(next);
    saveSemesterTab(season.id, next);
  };
  // 다른 탭에서 제목을 눌러 설정 탭으로 옮기기로 하면 옮긴다. 탭 막대가 설정 탭까지 미끄러진다(index.css).
  // 화면 전환을 모르는 브라우저나 움직임 줄이기를 켠 사용자는 바로 옮긴다.
  const slideToSettings = () => {
    const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!document.startViewTransition || isReduced) {
      applyTab('settings');
      return;
    }
    document.startViewTransition(() => flushSync(() => applyTab('settings')));
  };
  // 수정은 고친 탭에서 저장한다. 설정 탭(휴강 포함)이나 일정 탭(휴강만)에서 고친 채 다른 탭으로 옮기면
  // 저장할지 묻고, 확인하면 저장한 뒤 옮기고 취소하면 머문다. 진행 반기는 일정 탭에서만 휴강을 고친다.
  const setTab = (next: Tab) => {
    if (view.isScheduleDirty && !view.confirmSaveSettings(() => applyTab(next))) return;
    applyTab(next);
  };
  const canEditRoster = view.canStartRosterEdit || !view.isRosterReadOnly;
  const isRosterDirty = view.excludedIds.size > 0 || view.rowDrafts.size > 0;
  // 일정 탭에서 골라 보는 활동. 없으면 공통 주차로 본다.
  const [addActionSlot, setAddActionSlot] = useState<HTMLElement | null>(null);
  const [focusActivity, setFocusActivity] = useState<CalendarFocus | null>(null);
  // 마지막으로 누른 휴강 주. 달력이 그 주가 든 달로 옮겨 바뀐 일정을 보인다. 휴강 상자를 닫으면 지운다.
  const [lastVoidWeek, setLastVoidWeek] = useState<SeasonWeek | null>(null);
  const terms = { BASE: season.baseTerm, ADV: season.advTerm };
  const isDraft = season.status === 'DRAFT';
  const { info, weeks } = view;
  const tabs = [
    ...(isDraft ? [{ id: 'settings' as const, label: '설정' }] : []),
    { id: 'schedule' as const, label: '일정' },
    { id: 'roster' as const, label: '명단' },
    // 명단을 고칠 수 있는 반기에서만 사람을 더한다. 고른 사람은 바로 저장한다(ATT-19).
    ...(canEditRoster ? [{ id: 'roster-add' as const, label: '명단 추가' }] : []),
    { id: 'score-rule' as const, label: '점수 규칙' },
  ];
  const tab: Tab = tabs.some((item) => item.id === pickedTab) ? pickedTab : 'schedule';
  // 삭제·활성화는 설정 탭에만 둔다. 다른 탭은 진행 반기와 같이 탭마다의 버튼(명단 편집, 명단 추가)만 둔다.
  const isSettingsTab = tab === 'settings';
  // 설정이나 휴강을 고쳤으면(저장하는 동안 포함) 설정 탭은 활성화 자리에, 일정 탭은 같은 자리에 취소·저장을 둔다.
  const isSaveShown =
    (isSettingsTab || tab === 'schedule') && (view.isScheduleDirty || view.pending === 'schedule');
  // 규칙 목록만 읽는다. 「적용 중 규칙」 API는 진행 반기가 없으면(종료 뒤 다음 반기 활성화 전) 409라 함께 읽지 않는다.
  // 탭을 열 때만 읽는다.
  const scoreRules = useLoaded(tab === 'score-rule' ? 'score-rules' : null, loadScoreRules);
  // shortcut: 반기 상세는 규칙을 rowid로, 규칙 API는 문자열 id로 가리켜 이름으로 찾는다. 백엔드 규칙 id가 하나로 정해지면 id로 바꾼다.
  const appliedRuleDetail =
    scoreRules.data?.find((rule) => rule.name === view.appliedRule?.name) ?? null;

  const scheduleFailure = toLoadFailure(view.scheduleError);
  const scoreRulesFailure = toLoadFailure(scoreRules.error);
  const rosterFailure = toLoadFailure(view.rosterError);
  // 명단을 아직 받지 못한 자리(명단·명단 추가 탭).
  const rosterUnloaded = rosterFailure ? (
    <LoadFailureNotice
      failure={rosterFailure}
      title="명단을 불러오지 못했습니다."
      isRetrying={view.isRosterLoading}
      onRetry={view.reloadRoster}
    />
  ) : (
    <p role="status" className="appear-late text-xs text-slate-500">
      명단을 불러오는 중입니다.
    </p>
  );
  const titleEditor =
    isDraft &&
    props.titleSlot &&
    createPortal(
      <SemesterNameTitle
        // 저장하지 않은 새 이름이 있으면 그 이름을 보인다.
        name={view.basics?.name ?? season.name}
        isChanged={(view.basics?.name ?? season.name) !== (view.info?.name ?? season.name)}
        isDisabled={view.pending !== null || view.scheduleError !== null}
        onChange={view.handleRename}
        // 이름은 설정이라 설정 탭에서 고친다. 다른 탭에서 제목을 누르면 설정 탭으로 옮길지 묻고, 확인하면 옮겨서 고친다.
        // 확인 창을 닫으면 브라우저가 페이지 포커스를 되돌리며 그사이 연 칸의 포커스를 빼앗아 칸이 닫힌다.
        // 그래서 페이지가 포커스를 되찾은 뒤에 칸을 연다. 탭 막대가 미끄러지는 것은 기다리지 않는다.
        // 일정 탭에서 고친 휴강이 있으면 탭을 옮길 때처럼 먼저 저장할지 묻는다(취소하면 머물고 칸을 열지 않는다).
        onStartEdit={() => {
          if (isSettingsTab) return true;
          if (!window.confirm('반기 이름은 설정 탭에서 고칩니다. 설정 탭으로 옮길까요?'))
            return false;
          return new Promise<boolean>((resolve) => {
            const moveAndEdit = () => {
              slideToSettings();
              void pageFocused().then(() => resolve(true));
            };
            if (!view.isScheduleDirty || view.confirmSaveSettings(moveAndEdit)) moveAndEdit();
          });
        }}
      />,
      props.titleSlot,
    );
  // 처음부터 읽지 못했으면 보일 일정이 없어 탭 대신 안내를 둔다. 다시 읽다 실패했으면 아래에서 이전 일정 위에 알린다.
  if (scheduleFailure && !info) {
    return (
      <>
        {titleEditor}
        <LoadFailureNotice
          failure={scheduleFailure}
          title="반기 일정을 불러오지 못했습니다."
          isRetrying={view.isScheduleLoading}
          onRetry={view.reloadSchedule}
        />
      </>
    );
  }

  return (
    // 패널 남은 높이를 채운다. 일정 탭의 달력이 이 높이에 맞춰 줄 높이를 나눈다.
    <div className="flex min-h-0 flex-1 flex-col gap-5">
      {titleEditor}
      <Toast toast={view.saveToast} onClose={view.closeSaveToast} />
      {scheduleFailure && (
        <InlineLoadFailure
          failure={scheduleFailure}
          title="최신 일정을 불러오지 못했습니다. 아래 일정은 이전 값일 수 있습니다."
          onRetry={view.reloadSchedule}
        />
      )}

      <UnderlineTabs
        label="반기 보기"
        items={tabs}
        value={tab}
        onChange={setTab}
        indicatorTransitionName="semester-tab-indicator"
        trailing={
          // 편집 버튼(h-9)이 있는 명단 탭과 없는 탭의 탭 줄 높이를 같게 둔다. 탭을 옮길 때 아래 내용이 밀리지 않는다.
          <div className="flex min-h-[calc(--spacing(9)+--spacing(1.5))] items-center gap-4 pb-1.5 text-sm">
            {tab === 'score-rule' && view.appliedRule && (
              // 반기에 적용한 버전. 누르면 출결 규정 관리 화면에서 그 버전을 연다(주소 해시로 화면을 바꾼다).
              <p className="flex items-baseline gap-2 text-slate-700">
                적용 버전
                {appliedRuleDetail?.id ? (
                  <a
                    href={`#att-rules/${encodeURIComponent(appliedRuleDetail.id)}`}
                    className="font-semibold text-slate-900 underline underline-offset-2 hover:text-slate-700"
                  >
                    {view.appliedRule.name}
                  </a>
                ) : (
                  // 규칙을 읽기 전이거나 못 찾으면 열 버전을 몰라 링크를 걸지 않는다.
                  <span className="font-semibold text-slate-900">{view.appliedRule.name}</span>
                )}
              </p>
            )}
            {/* 설정을 고친 동안에는 활성화 자리에 취소·저장을 두므로 삭제는 숨긴다. */}
            {/* 삭제는 편집 창 아래 줄(EditDialogFooter)처럼 빨간 글자로 두고, 활성화와 세로 선으로 나눈다. */}
            {isSettingsTab && props.onRemove && !isSaveShown && (
              <>
                <Tooltip label={`${season.name} 반기 삭제`}>
                  <button
                    type="button"
                    className={PILL_DANGER}
                    disabled={isActivating || view.pending !== null}
                    onClick={props.onRemove}
                  >
                    삭제
                  </button>
                </Tooltip>
                <span className="h-4 w-px bg-slate-200" aria-hidden="true" />
              </>
            )}
            {/* 설정을 고쳤으면(저장하는 동안 포함) 활성화 자리에 취소·저장을 둔다. 저장하거나 취소하면 다시 활성화가 나온다. */}
            {isSaveShown ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  className={`${PILL_BTN} text-slate-600 hover:bg-slate-100 hover:text-slate-900`}
                  disabled={view.pending !== null}
                  onClick={view.handleCancelSchedule}
                >
                  취소
                </button>
                <button
                  type="button"
                  className={PILL_OUTLINE}
                  disabled={view.pending !== null || !view.isEditable}
                  onClick={view.handleSaveSchedule}
                >
                  {view.pending === 'schedule' ? '저장 중' : '저장'}
                </button>
              </div>
            ) : (
              isSettingsTab &&
              onActivate && (
                // 저장하지 않은 명단이 있으면 먼저 저장하게 한다. 저장된 명단이 비었으면 끈다(409 ROSTER_EMPTY).
                <button
                  type="button"
                  className={PILL_OUTLINE}
                  disabled={
                    isActivating ||
                    view.isDirty ||
                    view.pending !== null ||
                    !view.savedMembers?.length
                  }
                  onClick={onActivate}
                >
                  {isActivating ? '활성화하는 중' : '활성화'}
                </button>
              )
            )}
            {/* 명단 편집·취소는 탭 줄 오른쪽 끝에 둔다(콘텐츠 관리의 편집 버튼과 같은 자리). */}
            {/* 명단 추가 탭의 추가 버튼은 명단 탭 편집 버튼 자리에 둔다(RosterPicker가 이 자리에 그린다). */}
            {tab === 'roster-add' && <span ref={setAddActionSlot} className="contents" />}
            {tab === 'roster' &&
              view.savedMembers &&
              (view.canStartRosterEdit ? (
                <button
                  type="button"
                  className={PILL_OUTLINE}
                  // 다시 읽지 못한 낡은 명단에서는 편집을 시작하지 않는다.
                  disabled={view.pending !== null || view.rosterError !== null}
                  onClick={view.handleStartRosterEdit}
                >
                  편집
                </button>
              ) : view.isRosterEditing ? (
                // 편집을 눌러 고치고, 콘텐츠 관리 편집과 같이 취소·저장을 탭 줄 오른쪽에 둔다.
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    className={`${PILL_BTN} text-slate-500 hover:bg-slate-100 hover:text-slate-900`}
                    disabled={view.pending === 'roster'}
                    onClick={view.handleCancelRosterEdit}
                  >
                    취소
                  </button>
                  <button
                    type="button"
                    className={PILL_OUTLINE}
                    disabled={!isRosterDirty || view.pending === 'roster'}
                    onClick={view.handleSaveRoster}
                  >
                    {view.pending === 'roster' ? '저장 중…' : '저장'}
                  </button>
                </div>
              ) : undefined)}
          </div>
        }
      />

      {/* 탭 아래 내용만 스크롤한다. 패널 제목과 탭 줄은 위에 남는다. */}
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain">
        {tab === 'schedule' &&
          (!info || !weeks || !view.form ? (
            !view.scheduleError && (
              <p role="status" className="appear-late text-xs text-slate-500">
                일정을 불러오는 중입니다.
              </p>
            )
          ) : (
            // 패널이 넓으면 활동 목록을 달력 오른쪽에 두고 목록(22%, 13~20rem)과 달력(나머지)을 나눈다.
            // 패널이 48rem보다 좁으면 달력이 눌려 날짜가 겹치므로 목록을 달력 아래로 내린다(창이 아닌 패널 폭 기준).
            <div className="@container flex min-h-0 flex-1 flex-col">
              <div className="flex min-h-0 flex-1 flex-col gap-6 @3xl:flex-row">
                <SemesterCalendar
                  form={view.form}
                  previewWeek={lastVoidWeek}
                  baseWeekdays={info.baseWeekdays}
                  isFluid
                  terms={terms}
                  focusActivity={focusActivity}
                  hasLegend={false}
                  // 고르는 중인 휴강을 얹어 저장 전 모습을 보인다.
                  weeks={weeks.map((week) => ({
                    ...week,
                    isVoid: view.voidDates.includes(week.startDate),
                  }))}
                />
                <div className="w-full shrink-0 @3xl:w-[clamp(13rem,22%,20rem)] @3xl:pt-10">
                  <SeasonActivityList
                    rows={activityRowsOf(calendarMarksOf(view.form, info.baseWeekdays))}
                    terms={terms}
                    weeks={weeks}
                    selected={focusActivity}
                    onSelect={(focus) => {
                      setFocusActivity(focus);
                      if (focus !== 'VOID') setLastVoidWeek(null);
                    }}
                    voidDates={view.voidDates}
                    // 종료 반기는 휴강을 고칠 수 없다(409 SEASON_ARCHIVED).
                    onChangeVoid={
                      view.isEditable
                        ? (dates, week) => {
                            view.handleChangeVoidDates(dates);
                            setLastVoidWeek(week);
                          }
                        : undefined
                    }
                    isVoidBusy={view.pending !== null}
                  />
                </div>
              </div>
            </div>
          ))}

        {tab === 'settings' && view.form && view.basics && (
          <SettingsForm view={view} season={season} />
        )}

        {tab === 'score-rule' &&
          (appliedRuleDetail ? (
            <div className="space-y-4">
              {scoreRulesFailure && (
                <InlineLoadFailure
                  failure={scoreRulesFailure}
                  title="점수 규칙을 다시 불러오지 못했습니다."
                  onRetry={scoreRules.reload}
                />
              )}
              <ScoreRuleDetail rule={appliedRuleDetail} />
            </div>
          ) : scoreRules.error && !(info && !view.appliedRule) ? (
            <LoadFailureNotice
              failure={scoreRulesFailure}
              title="점수 규칙을 불러오지 못했습니다."
              isRetrying={scoreRules.isLoading}
              onRetry={scoreRules.reload}
            />
          ) : (
            <p role="status" className="appear-late text-xs text-slate-500">
              {!info || (view.appliedRule && !scoreRules.data)
                ? '점수 규칙을 불러오는 중입니다.'
                : '적용한 점수 규칙이 없습니다.'}
            </p>
          ))}

        {(tab === 'roster' || (tab === 'roster-add' && canEditRoster)) &&
          view.savedMembers &&
          rosterFailure && (
            // 아래 명단 구역의 첫 자식 자리를 지키려고 구역 밖에 둔다.
            <InlineLoadFailure
              failure={rosterFailure}
              title="명단을 다시 불러오지 못했습니다. 화면이 최신이 아닐 수 있습니다."
              onRetry={view.reloadRoster}
            />
          )}
        {tab === 'roster-add' &&
          canEditRoster &&
          (view.savedMembers ? (
            <RosterPicker
              inRosterIds={new Set(view.savedMembers.map((m) => m.userId))}
              isSaving={view.pending === 'roster'}
              onAdd={view.handleAddMembers}
              actionSlot={addActionSlot}
            />
          ) : (
            rosterUnloaded
          ))}
        {tab === 'roster' && (
          // 구역을 감싸 첫 자식으로 만들어 탭 밑줄과 겹치는 구역 위 선을 없앤다. 제목은 탭 이름과 같아 뺀다.
          <div className="space-y-4">
            {!view.savedMembers ? (
              rosterUnloaded
            ) : (
              <RosterSection
                title=""
                isTall
                saved={view.savedMembers}
                excludedIds={view.excludedIds}
                isReadOnly={view.isRosterReadOnly}
                isSaving={view.pending === 'roster'}
                onToggleExcluded={view.handleToggleExcluded}
                rowDrafts={view.rowDrafts}
                onChangeRow={view.handleChangeRow}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

interface SettingsFormProps {
  view: ReturnType<typeof useExistingSemester>;
  season: Season;
}

/** 기간 줄. */
const PERIOD_ROWS = [
  { field: 'vacation', label: '방학' },
  { field: 'term', label: '학기' },
] as const;

/** 지금 고치고 있는 날짜 칸. 미리보기 달력이 그 날짜의 달로 넘어간다. */
type FocusedField = SemesterActivity | 'vacation' | 'term';

/**
 * 진행 예정 반기 설정(ATT-04). 설정 앱처럼 묶은 목록(기간, 부문 요일, 1주차 시작일, 운영)을 왼쪽에,
 * 보기 전용 작은 달력을 오른쪽에 둔다. 반기 이름은 패널 제목에서 고친다(SemesterNameTitle).
 */
function SettingsForm({ view, season }: SettingsFormProps) {
  const ruleSets = useScoreRuleSets();
  const ruleSetsFailure = toLoadFailure(ruleSets.error);
  const basics = view.basics!;
  const form = view.form!;
  const errors = view.scheduleErrors;
  const [focusedField, setFocusedField] = useState<FocusedField | null>(null);
  // 마지막으로 누른 휴강 주의 월요일. 달력이 그 달로 넘어간다.
  const [voidJumpDate, setVoidJumpDate] = useState<string | undefined>(undefined);
  // 기간 줄에서 종료일 칸에 포커스했는지. 그러면 달력이 종료일을 보인다.
  const [isEndFocused, setIsEndFocused] = useState(false);
  const focusDate =
    focusedField === null
      ? undefined
      : focusedField === 'vacation' || focusedField === 'term'
        ? form[focusedField][isEndFocused ? 'endDate' : 'startDate']
        : form.starts[focusedField];
  const errorIdFor = (field: ScheduleField) =>
    errors[field] ? errorIdOf(scheduleFieldId(field)) : undefined;
  const onBlurOf = (field: ScheduleField) => blurOutside(() => view.handleBlurScheduleField(field));

  return (
    // 넓으면 목록 오른쪽에 달력을 둔다. 화면 폭이 아니라 패널 폭으로 나눈다.
    // 목록은 36rem까지만 넓혀 이름과 입력칸이 멀어지지 않게 하고, 달력을 목록 바로 옆에 붙인다.
    // 패널이 좁아지면 달력이 먼저 줄고(17rem: 날짜 칸에 활동 점 세 개가 들어가는 폭), 그다음 목록이 줄어 부문 요일·운영 줄이 쌓인다.
    // 넓을 때는 목록만 스크롤하고 달력은 탭 줄처럼 제자리에 둔다. 좁으면 한 줄로 쌓아 탭 내용 전체가 스크롤된다.
    <div className="@container flex min-h-0 flex-1 flex-col">
      <div className="grid min-h-0 flex-1 gap-6 @3xl:grid-cols-[minmax(0,36rem)_minmax(17rem,1fr)] @3xl:grid-rows-[minmax(0,1fr)]">
        <div className="min-w-0 space-y-6 overscroll-contain @3xl:overflow-y-auto @3xl:pr-2">
          <GroupList title="기간">
            {PERIOD_ROWS.map(({ field, label }) => {
              return (
                <GroupRow
                  key={field}
                  label={label}
                  // 방학·학기는 두 글자라 이름 열을 좁혀 날짜칸을 이름 가까이 둔다.
                  labelWidth="w-12"
                  error={errors[field]}
                  errorId={errorIdFor(field)}
                >
                  {/* 시작일·종료일을 한 묶음으로 둔다. 묶음 밖으로 포커스가 나갈 때만 검사한다. */}
                  <div
                    id={scheduleFieldId(field)}
                    className="grid grid-cols-[9rem_auto_9rem] items-center gap-2"
                    onFocus={(event) => {
                      setFocusedField(field);
                      // 묶음의 마지막 칸이 종료일이다.
                      setIsEndFocused(
                        event.currentTarget.lastElementChild?.contains(event.target) ?? false,
                      );
                    }}
                    onBlur={onBlurOf(field)}
                  >
                    <DateField
                      value={form[field].startDate}
                      onChange={(startDate) =>
                        view.handleChangeSchedule({
                          ...form,
                          [field]: { ...form[field], startDate },
                        })
                      }
                      ariaLabel={`${label} 시작일`}
                      isReadOnly={view.isScheduleReadOnly}
                      isDisabled={view.pending !== null}
                      max={form[field].endDate || undefined}
                      errorId={errorIdFor(field)}
                      onValidityChange={(_isValid, error) =>
                        view.handleDateTextError(periodTextKey(field, 'startDate'), error)
                      }
                    />
                    <span aria-hidden="true" className="text-sm text-slate-500">
                      ~
                    </span>
                    <DateField
                      value={form[field].endDate}
                      onChange={(endDate) =>
                        view.handleChangeSchedule({
                          ...form,
                          [field]: { ...form[field], endDate },
                        })
                      }
                      ariaLabel={`${label} 종료일`}
                      isReadOnly={view.isScheduleReadOnly}
                      isDisabled={view.pending !== null}
                      min={form[field].startDate || undefined}
                      errorId={errorIdFor(field)}
                      onValidityChange={(_isValid, error) =>
                        view.handleDateTextError(periodTextKey(field, 'endDate'), error)
                      }
                    />
                  </div>
                </GroupRow>
              );
            })}
          </GroupList>

          {/* BASE·ADV 진행일을 이 요일로 정한다(ATT-04, 진행 예정 반기만 고침). */}
          {/* 값이 요일 한 글자씩이라 세 부문을 한 줄에 둔다. 좁으면 다음 줄로 넘긴다. */}
          <GroupList title="부문 요일">
            {/* 넓으면 세 부문을 왼쪽부터 내용 폭대로 늘어놓고 세로 선으로 나눈다. 한 줄에 다 들어가지 않으면 운영 줄처럼
                위아래로 쌓는다. 한 줄에 놓으면 약 27.6rem이라 28rem부터 한 줄로 둔다(마지막 칸은 오른쪽 여백 없음). */}
            <div className="@container">
              <div className="flex flex-col gap-y-2 py-1 @[28rem]:min-h-12 @[28rem]:flex-row @[28rem]:items-center @[28rem]:divide-x @[28rem]:divide-slate-200">
                {/* 서버가 주는 순서와 상관없이 부문 순서(AI, 시각화, 엔지니어링)로 둔다. */}
                {[...basics.baseWeekdays]
                  .sort((a, b) => TRACKS.indexOf(a.track) - TRACKS.indexOf(b.track))
                  .map(({ track, dayOfWeek }) => {
                    const trackLabel = getTrackLabel(track, season.baseTerm);
                    return (
                      <span
                        key={track}
                        className="flex items-center gap-2 px-1 @[28rem]:px-6 @[28rem]:first:pl-1 @[28rem]:last:pr-0"
                      >
                        <span className="w-24 shrink-0 whitespace-nowrap text-sm text-slate-600 @[28rem]:w-auto">
                          {trackLabel}
                        </span>
                        <SelectDropdown
                          ariaLabel={`${trackLabel} 활동 요일`}
                          disabled={view.isScheduleReadOnly}
                          value={dayOfWeek}
                          options={WEEKDAY_OPTIONS}
                          buttonClassName="h-10 w-16 text-left"
                          isFieldText
                          onChange={(day) =>
                            view.handleChangeBasics({
                              baseWeekdays: basics.baseWeekdays.map((w) =>
                                w.track === track ? { ...w, dayOfWeek: day } : w,
                              ),
                            })
                          }
                        />
                      </span>
                    );
                  })}
              </div>
            </div>
          </GroupList>

          <GroupList title="1주차 시작일">
            {ACTIVITIES.map(({ value, label }) => (
              <GroupRow
                key={value}
                label={label}
                error={errors[value]}
                errorId={errorIdFor(value)}
                notice={value === 'ADV' ? advStartNotice(form) : undefined}
                noticeId={ADV_NOTICE_ID}
              >
                <div
                  id={scheduleFieldId(value)}
                  className="w-40"
                  onFocus={() => setFocusedField(value)}
                  onBlur={onBlurOf(value)}
                >
                  <DateField
                    value={form.starts[value]}
                    onChange={(start) =>
                      view.handleChangeSchedule({
                        ...form,
                        starts: withStart(form.starts, value, start),
                      })
                    }
                    ariaLabel={`${label} 1주차 시작일`}
                    isReadOnly={view.isScheduleReadOnly}
                    isDisabled={view.pending !== null}
                    // 1주차 시작일은 반기 기간(방학 시작 ~ 학기 종료) 안이어야 한다(서버도 400).
                    min={form.vacation.startDate || undefined}
                    max={form.term.endDate || undefined}
                    errorId={errorIdFor(value)}
                    noticeId={
                      value === 'ADV' && !errors.ADV && advStartNotice(form)
                        ? ADV_NOTICE_ID
                        : undefined
                    }
                    onValidityChange={(_isValid, error) => view.handleDateTextError(value, error)}
                  />
                </div>
              </GroupRow>
            ))}
          </GroupList>

          {/* 휴강도 설정이라 이 탭의 저장 버튼으로 다른 설정과 함께 저장한다. 일정 탭에서도 휴강만 따로 고친다. */}
          <GroupList
            title={
              <>
                휴강
                <span className="ml-2 font-normal tabular-nums text-slate-500">
                  {view.voidDates.length}/{MAX_VOID_WEEKS}주
                </span>
              </>
            }
          >
            <div className="px-1 pt-1">
              <VoidWeekGrid
                weeks={commonWeeksOfForm(form)}
                voidDates={view.voidDates}
                rows={activityRowsOf(calendarMarksOf(form, basics.baseWeekdays))}
                // 설정 권한이 없으면 휴강 칸을 끈다(누를 수 없게 보인다).
                onChange={
                  view.isScheduleReadOnly
                    ? undefined
                    : (dates, week) => {
                        view.handleChangeVoidDates(dates);
                        // 날짜 칸에서 휴강 칸으로 옮겨 왔으면 날짜 표시를 지우고 누른 주의 달을 보인다.
                        setFocusedField(null);
                        setVoidJumpDate(week.startDate);
                      }
                }
                isBusy={view.pending !== null}
                listClassName="grid-cols-[repeat(auto-fill,2.5rem)] gap-1"
                chipClassName="h-8 text-sm"
              />
            </div>
          </GroupList>

          <GroupList title="운영">
            {/* 넓으면 부문 요일 줄처럼 두 항목을 한 줄에 두고 세로 선으로 나눈다. 두 항목이 한 줄에 다 들어가지 않으면
                이름이 두 줄로 깨지지 않게 위아래로 쌓고, 이름 열 폭을 맞춰 드롭다운을 세로로 가지런히 둔다.
                두 항목을 한 줄에 놓으면 약 33.7rem(글자·드롭다운·여백이 모두 rem이라 화면 폭과 상관없음)이라 34rem부터 한 줄로 둔다.
                마지막 항목은 오른쪽에 이을 것이 없어 오른쪽 여백을 두지 않는다. */}
            <div className="@container">
              <div className="flex flex-col gap-y-2 py-1 @[34rem]:min-h-12 @[34rem]:flex-row @[34rem]:items-center @[34rem]:divide-x @[34rem]:divide-slate-200">
                <span className="flex items-center gap-2 px-1 @[34rem]:px-6 @[34rem]:first:pl-1 @[34rem]:last:pr-0">
                  <span className="w-24 shrink-0 whitespace-nowrap text-sm text-slate-600 @[34rem]:w-auto">
                    ADV 출결 제출
                  </span>
                  <SelectDropdown
                    ariaLabel="ADV 출결 제출 시작 주차"
                    disabled={view.isScheduleReadOnly}
                    value={String(basics.advLeaderEntryWeekNo ?? ENTRY_CLOSED)}
                    options={[
                      ...view.advEntryWeekOptions.map((week) => ({
                        value: String(week.weekNo),
                        label: week.label,
                      })),
                      { value: ENTRY_CLOSED, label: '열지 않음' },
                    ]}
                    buttonClassName="h-10 w-40 text-left"
                    isFieldText
                    onChange={(value) =>
                      view.handleChangeBasics({
                        advLeaderEntryWeekNo: value === ENTRY_CLOSED ? null : Number(value),
                      })
                    }
                  />
                </span>
                <span className="flex items-center gap-2 px-1 @[34rem]:px-6 @[34rem]:first:pl-1 @[34rem]:last:pr-0">
                  <span className="w-24 shrink-0 whitespace-nowrap text-sm text-slate-600 @[34rem]:w-auto">
                    점수 규칙
                  </span>
                  <SelectDropdown
                    ariaLabel="점수 규칙 버전"
                    disabled={view.isScheduleReadOnly}
                    value={String(basics.scoreRuleSetId ?? '')}
                    options={(ruleSets.data ?? []).map((rule) => ({
                      value: String(rule.id),
                      label: rule.name,
                    }))}
                    buttonClassName="h-10 w-40 text-left"
                    isFieldText
                    onChange={(id) => view.handleChangeBasics({ scoreRuleSetId: Number(id) })}
                  />
                </span>
              </div>
            </div>
            {ruleSetsFailure && (
              <InlineLoadFailure
                failure={ruleSetsFailure}
                title="점수 규칙 목록을 불러오지 못했습니다."
                onRetry={ruleSets.reload}
              />
            )}
          </GroupList>
        </div>

        {/* 넓으면 달력이 남는 폭과 높이를 모두 채운다. 좁으면 목록 아래에 제 높이대로 둔다(min-h-0을 걸면 0까지 눌린다). */}
        <section className="flex flex-col @3xl:min-h-0">
          <div className="flex min-h-0 flex-1 flex-col rounded-md border border-slate-200 bg-white p-5">
            <SchedulePreviewCalendar
              form={form}
              baseWeekdays={basics.baseWeekdays}
              focusDate={focusDate || undefined}
              focusRange={
                (focusedField === 'vacation' || focusedField === 'term') &&
                form[focusedField].startDate &&
                form[focusedField].endDate
                  ? { period: focusedField, ...form[focusedField] }
                  : undefined
              }
              voidJumpDate={voidJumpDate}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
