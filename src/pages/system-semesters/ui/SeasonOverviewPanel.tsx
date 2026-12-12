import { useState } from 'react';

import type { Season, SeasonWeek } from '@/entities/cohort/model/season';
import { useScoreRuleSets } from '@/entities/cohort/model/useScoreRuleSets';
import { SelectDropdown } from '@/shared/ui/SelectDropdown';
import { SplitPanelTitleAside } from '@/shared/ui/SplitView';
import { UnderlineTabs } from '@/shared/ui/tabs/UnderlineTabs';
import {
  FIELD_INPUT,
  FIELD_TEXT_BTN,
  MODAL_CANCEL_BTN,
  MODAL_CONFIRM_BTN,
} from '@/shared/ui/systemStyles';

import { SEMESTER_HALF_OPTIONS } from '../model/scheduleForm';
import { MAX_VOID_WEEKS, useExistingSemester } from '../model/useExistingSemester';
import { activityRowsOf, type CalendarFocus, calendarMarksOf } from '../model/calendarMarks';
import { RosterSection } from './RosterSection';
import { SeasonActivityList } from './SeasonActivityList';
import { ScheduleSections } from './ScheduleSections';
import { SemesterCalendar } from './SemesterCalendar';
import { LabeledRow, SectionBox } from './SectionBox';

/** ADV 팀장 입력 시작 주차를 비우는 선택지. 그때는 팀장 입력을 열지 않는다. */
const ENTRY_CLOSED = 'closed';
const ERROR_BOX =
  'rounded-md border border-[#f8b4bc] bg-[#fce4e6] px-4 py-3 text-xs text-[#8a1c32]';

type Tab = 'schedule' | 'settings' | 'roster';

interface SeasonOverviewPanelProps {
  season: Season;
  onChanged: () => void;
  onActivate?: () => void;
  isActivating?: boolean;
}

/**
 * 반기 한 개(새 화면). 탭: 일정(달력), 설정(진행 예정만), 명단. 점수 규칙·활성화는 탭 줄 오른쪽에 둔다.
 * 상태·기수는 따로 보이지 않는다: 상태는 왼쪽 목록 묶음이, 기수는 주차 표 줄 이름이 이미 보여 준다.
 * 처리는 useExistingSemester가 맡고, 옛 화면(ExistingSemesterPanel)과 같은 API를 쓴다.
 */
export function SeasonOverviewPanel(props: SeasonOverviewPanelProps) {
  const { season, onActivate, isActivating = false } = props;
  const view = useExistingSemester(props);
  const [tab, setTab] = useState<Tab>('schedule');
  // 일정 탭에서 골라 보는 활동. 없으면 공통 주차로 본다.
  const [focusActivity, setFocusActivity] = useState<CalendarFocus | null>(null);
  // 고르는 중인 휴강 주. 저장 전에 달력에 바뀐 일정을 미리 보인다.
  const [voidDraft, setVoidDraft] = useState<{
    voidIds: readonly number[];
    lastWeek: SeasonWeek;
  } | null>(null);
  const terms = { BASE: season.baseTerm, ADV: season.advTerm };
  const isDraft = season.status === 'DRAFT';
  const { info, weeks } = view;
  const tabs = [
    { id: 'schedule' as const, label: '일정' },
    ...(isDraft ? [{ id: 'settings' as const, label: '설정' }] : []),
    { id: 'roster' as const, label: '명단' },
  ];

  return (
    // 패널 남은 높이를 채운다. 일정 탭의 달력이 이 높이에 맞춰 줄 높이를 나눈다.
    <div className="flex min-h-0 flex-1 flex-col gap-5">
      {view.scheduleError && (
        <p role="status" className={ERROR_BOX}>
          일정을 불러오지 못했습니다.{' '}
          <button type="button" className={FIELD_TEXT_BTN} onClick={view.reloadSchedule}>
            다시 불러오기
          </button>
        </p>
      )}

      {view.appliedRule && (
        <SplitPanelTitleAside>
          {/* 반기마다 하나뿐인 값이라 반기 이름(패널 제목) 옆에 둔다. 누르면 출결 규정 관리 화면으로 간다. */}
          <a
            href="#att-rules"
            className="inline-flex items-baseline gap-2 text-sm text-slate-700 hover:text-slate-900"
          >
            점수 규칙
            <span className="font-semibold text-slate-900 underline underline-offset-2">
              {view.appliedRule.name}
            </span>
          </a>
        </SplitPanelTitleAside>
      )}
      <UnderlineTabs
        label="반기 보기"
        items={tabs}
        value={tab}
        onChange={setTab}
        trailing={
          <div className="flex items-center gap-4 pb-1.5 text-sm">
            {onActivate && (
              // 저장하지 않은 일정·명단이 있으면 먼저 저장하게 한다. 저장된 명단이 비었으면 끈다(409 ROSTER_EMPTY).
              <button
                type="button"
                className={MODAL_CONFIRM_BTN}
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
            )}
          </div>
        }
      />

      {tab === 'schedule' &&
        (!info || !weeks || !view.form ? (
          !view.scheduleError && (
            <p role="status" className="text-xs text-slate-500">
              일정을 불러오는 중입니다.
            </p>
          )
        ) : (
          // 활동 목록은 늘 달력 오른쪽에 두고, 패널 폭에 맞춰 목록(22%, 13~20rem)과 달력(나머지)을 나눈다.
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex min-h-0 flex-1 flex-row gap-6">
              <SemesterCalendar
                form={
                  voidDraft
                    ? {
                        ...view.form,
                        voidWeekNos: weeks
                          .filter((week) => voidDraft.voidIds.includes(week.weekId))
                          .map((week) => week.weekNo),
                      }
                    : view.form
                }
                previewWeek={voidDraft?.lastWeek ?? null}
                baseWeekdays={info.baseWeekdays}
                isFluid
                terms={terms}
                focusActivity={focusActivity}
                hasLegend={false}
                weeks={
                  voidDraft
                    ? weeks.map((week) => ({
                        ...week,
                        isVoid: voidDraft.voidIds.includes(week.weekId),
                      }))
                    : weeks
                }
              />
              <div className="w-[clamp(13rem,22%,20rem)] shrink-0 pt-10">
                <SeasonActivityList
                  rows={activityRowsOf(calendarMarksOf(view.form, info.baseWeekdays))}
                  terms={terms}
                  weeks={weeks}
                  selected={focusActivity}
                  onSelect={setFocusActivity}
                  // 종료 반기는 휴강을 고칠 수 없다(409 SEASON_ARCHIVED). 저장하지 않은 기간·시작일 변경이 있으면
                  // 휴강이 옛 기간의 주차로 저장되므로 막는다.
                  onSaveVoid={
                    season.status === 'ARCHIVED' || view.isScheduleDirty
                      ? undefined
                      : view.saveVoidWeek
                  }
                  onDraftVoid={setVoidDraft}
                  onAddWeek={view.addTermWeek ?? undefined}
                />
              </div>
            </div>
          </div>
        ))}

      {tab === 'settings' && view.form && view.basics && (
        <SettingsForm view={view} season={season} />
      )}

      {tab === 'roster' && (
        // 구역을 감싸 첫 자식으로 만들어 탭 밑줄과 겹치는 구역 위 선을 없앤다. 제목은 탭 이름과 같아 뺀다.
        <div className="space-y-4">
          {view.rosterError && (
            <p role="status" className={ERROR_BOX}>
              명단을 불러오지 못했습니다.{' '}
              <button type="button" className={FIELD_TEXT_BTN} onClick={view.reloadRoster}>
                다시 불러오기
              </button>
            </p>
          )}
          {!view.savedMembers ? (
            !view.rosterError && (
              <p role="status" className="text-xs text-slate-500">
                명단을 불러오는 중입니다.
              </p>
            )
          ) : (
            <RosterSection
              title=""
              isTall
              saved={view.savedMembers}
              excludedIds={view.excludedIds}
              added={view.added}
              kindOf={view.kindOf}
              isReadOnly={view.isRosterReadOnly}
              isSaving={view.pending === 'roster'}
              onToggleExcluded={view.handleToggleExcluded}
              onAdd={view.handleAddMembers}
              onRemoveAdded={view.handleRemoveAdded}
              parallelDrafts={view.parallelDrafts}
              onChangeParallel={view.handleChangeParallel}
              onChangeAdded={view.handleChangeAdded}
              onSave={view.handleSaveRoster}
              action={
                view.canStartRosterEdit ? (
                  <button
                    type="button"
                    className={MODAL_CANCEL_BTN}
                    disabled={view.pending !== null}
                    onClick={view.handleStartRosterEdit}
                  >
                    수정
                  </button>
                ) : view.isRosterEditing ? (
                  <button
                    type="button"
                    className={MODAL_CANCEL_BTN}
                    disabled={view.pending === 'roster'}
                    onClick={view.handleCancelRosterEdit}
                  >
                    취소
                  </button>
                ) : undefined
              }
            />
          )}
        </div>
      )}
    </div>
  );
}

interface SettingsFormProps {
  view: ReturnType<typeof useExistingSemester>;
  season: Season;
}

/** 진행 예정 반기 설정(ATT-04): 이름·상하반기·점수 규칙·ADV 팀장 입력 시작 주차·기간·1주차 시작일. */
function SettingsForm({ view, season }: SettingsFormProps) {
  const ruleSets = useScoreRuleSets();
  const basics = view.basics!;
  const form = view.form!;
  return (
    <div className="space-y-4">
      <SectionBox title="기본">
        <LabeledRow label="반기" error={view.basicsErrors.name}>
          <input
            value={basics.name}
            onChange={(event) => view.handleChangeBasics({ name: event.target.value.trim() })}
            aria-label="반기 이름"
            maxLength={5}
            disabled={view.pending !== null}
            className={`${FIELD_INPUT} ${view.basicsErrors.name ? 'border-red-600' : ''}`}
          />
        </LabeledRow>
        <LabeledRow label="상·하반기" error={view.basicsErrors.half}>
          <SelectDropdown
            ariaLabel="상반기·하반기"
            value={basics.half}
            options={SEMESTER_HALF_OPTIONS}
            buttonClassName="h-10 w-40 text-left"
            onChange={(half) => view.handleChangeBasics({ half })}
          />
        </LabeledRow>
        <LabeledRow label="기수">
          <span className="text-sm text-slate-900">
            BASE {season.baseTerm}기{season.advTerm ? `, ADV ${season.advTerm}기` : ''}
          </span>
        </LabeledRow>
        <LabeledRow label="점수 규칙">
          <SelectDropdown
            ariaLabel="점수 규칙 버전"
            value={String(basics.scoreRuleSetId ?? '')}
            options={(ruleSets.data ?? []).map((rule) => ({
              value: String(rule.id),
              label: rule.name,
            }))}
            buttonClassName="h-10 w-40 text-left"
            onChange={(id) => view.handleChangeBasics({ scoreRuleSetId: Number(id) })}
          />
          {ruleSets.error && (
            <span role="status" className="text-xs text-red-600">
              점수 규칙을 불러오지 못했습니다.{' '}
              <button type="button" className={FIELD_TEXT_BTN} onClick={ruleSets.reload}>
                다시 불러오기
              </button>
            </span>
          )}
        </LabeledRow>
        <LabeledRow label="ADV 팀장 입력">
          <SelectDropdown
            ariaLabel="ADV 팀장 입력 시작 주차"
            value={String(basics.advLeaderEntryWeekNo ?? ENTRY_CLOSED)}
            options={[
              ...view.advEntryWeekOptions.map((week) => ({
                value: String(week.weekNo),
                label: week.label,
              })),
              { value: ENTRY_CLOSED, label: '열지 않음' },
            ]}
            buttonClassName="h-10 w-56 text-left"
            onChange={(value) =>
              view.handleChangeBasics({
                advLeaderEntryWeekNo: value === ENTRY_CLOSED ? null : Number(value),
              })
            }
          />
        </LabeledRow>
      </SectionBox>
      {/* 휴강은 일정 탭 타임라인에서 정한다. */}
      <ScheduleSections
        form={form}
        onChange={view.handleChangeSchedule}
        isReadOnly={view.isScheduleReadOnly}
        isLocked={false}
        onChangeVoidWeek={view.handleChangeVoidWeek}
        isVoidReadOnly={view.isVoidReadOnly}
        errors={view.scheduleErrors}
        onBlurField={view.handleBlurScheduleField}
        showVoidWeeks={false}
        voidWeekLimit={MAX_VOID_WEEKS}
      />
      <div className="flex justify-end">
        <button
          type="button"
          className={MODAL_CONFIRM_BTN}
          disabled={!view.isScheduleDirty || view.pending !== null}
          onClick={view.handleSaveSchedule}
        >
          {view.pending === 'schedule' ? '저장 중' : '저장'}
        </button>
      </div>
    </div>
  );
}
