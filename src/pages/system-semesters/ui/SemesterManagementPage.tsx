import { useCallback, useEffect, useState } from 'react';

import type { Season } from '@/entities/cohort/model/season';
import { useSeasons } from '@/entities/cohort/model/useSeasons';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { PAGE_LABELS } from '@/shared/config/pageLabels';
import { confirmLeave } from '@/shared/lib/leaveGuard';
import { EmptyState } from '@/shared/ui/empty/EmptyState';
import { CreateButton } from '@/shared/ui/CreateButton';
import { SplitListItem, SplitView } from '@/shared/ui/SplitView';
import { toLoadFailure } from '@/shared/lib/formatApiError';
import { PageLoadingState } from '@/shared/ui/status/PageLoadingState';

import { confirmAndActivate } from '../model/activateSemester';
import { confirmAndRemovePreparing } from '../model/removeSemester';
import {
  clearSemesterDraft,
  loadSemesterDraft,
  saveSemesterDraft,
  type SemesterDraft,
} from '../model/semesterDraft';
import { emptySemesterDraft } from '../model/useNewSemesterForm';
import { can } from '@/entities/admin-account/model/can';
import { useMyAccount } from '@/entities/admin-account/model/useMyPermission';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';

import { loadSelectedSeasonId, saveSelectedSeasonId } from '../model/viewMemory';
import { SeasonOverviewPanel } from './SeasonOverviewPanel';
import { NewSemesterPanel } from './NewSemesterPanel';

/** 선택 상태: 예정(임시 저장한 새 반기), 저장된 반기(이름은 바뀔 수 있어 id로 고른다), 또는 없음. */
type Selection = { kind: 'new' } | { kind: 'semester'; id: number } | null;

const TITLE = (
  <h1 className="min-w-0 text-2xl font-bold tracking-tight text-slate-900">
    <FadeOverflowText text={PAGE_LABELS['system-semesters']} />
  </h1>
);
const TITLE_ROW_CLASS =
  'flex min-h-11 items-center justify-between gap-3 border-b border-slate-200/80 pb-2';

/** 목록 묶음: 진행 예정(있을 때만) → 진행 → 종료 순. */
const PREPARING_LABEL = '진행 예정';
/** 목록 묶음 제목. 공용 LIST_SECTION_TITLE(11px)보다 크게 12px·slate-500으로 보인다(R12-7). */
const GROUP_TITLE = 'px-1 text-xs font-semibold text-slate-500 select-none';
const GROUPS: readonly { status: Season['status']; label: string; empty: string }[] = [
  { status: 'ACTIVE', label: '진행', empty: '진행 중인 반기가 없습니다.' },
  { status: 'ARCHIVED', label: '종료', empty: '종료된 반기가 없습니다.' },
];

/** 다른 화면의 링크가 주소 '#system-semesters/<반기 id>'로 고른 반기. 없으면 null. */
function seasonIdOfHash(): number | null {
  const [page, key] = window.location.hash.replace(/^#/, '').split('/');
  const id = Number(key);
  return page === 'system-semesters' && Number.isInteger(id) && id > 0 ? id : null;
}

interface SemesterManagementPageProps {
  /** 반기 상태·일정·명단을 바꾼 뒤 부른다. 출결 공유 데이터를 다시 읽는 데 쓴다. */
  onSemesterChanged: () => void;
}

/**
 * 반기 관리 화면. "새 반기 시작"을 누르면 목록 맨 위 "진행 예정"에 새 반기가 생기고 입력은 이 브라우저에 임시 저장된다.
 * 적용 → 명단 확인을 마치면 진행 예정 반기로 등록된다(진행 반기는 그대로). 그 반기를 열어 활성화하면
 * 진행 반기의 종료 점검 → 종료 → 활성화를 차례로 하고 "진행 예정" 묶음은 사라진다. 화면에 들어오면 진행 반기를 열어 둔다.
 */
export function SemesterManagementPage({ onSemesterChanged }: SemesterManagementPageProps) {
  const seasonsState = useSeasons();
  const { seasons: semesters, error, reload } = seasonsState;
  // 권한이 없으면 그 버튼을 숨긴다(반기 설정: 생성, 활성화, 삭제, 일정 수정 / 명단: 추가, 편집).
  const myAccount = useMyAccount();
  const canConfig = myAccount.data !== null && can(myAccount.data, 'SEASON_CONFIG_WRITE');
  const canWriteRoster = myAccount.data !== null && can(myAccount.data, 'ATTENDANCE_ROSTER_WRITE');
  // undefined는 아직 아무것도 고르지 않은 처음 상태다. 이때는 진행 반기를 열어 둔다.
  // 새로고침하면 마지막으로 연 반기를 다시 연다(viewMemory).
  const [chosen, setChosen] = useState<Selection | undefined>(() => {
    const id = seasonIdOfHash() ?? loadSelectedSeasonId();
    return id === null ? undefined : { kind: 'semester', id };
  });
  // 주소로 연 반기도 기억하도록 고른 반기가 정해질 때마다 저장한다.
  useEffect(() => {
    saveSelectedSeasonId(chosen?.kind === 'semester' ? chosen.id : null);
  }, [chosen]);
  const setSelection = (next: Selection | undefined) => {
    setChosen(next);
    // 주소에 처음 연 반기 id가 남아 있으면 새로고침할 때 그 반기로 되돌아가므로 지운다.
    if (seasonIdOfHash() !== null) window.history.replaceState(null, '', '#system-semesters');
  };
  // 저장하지 않은 입력이 있는 패널에서 다른 반기로 옮길 때도 확인한다(R12-14).
  const handleSelect = (next: Selection) => {
    // 고친 설정을 저장한 뒤 옮기는 경우에는 저장이 끝나고 확인 함수가 이 이동을 부른다.
    if (confirmLeave(() => setSelection(next))) setSelection(next);
  };
  // 임시 저장한 새 반기(목록의 "예정"). 입력이 바뀔 때마다 저장한다.
  const [draft, setDraft] = useState<SemesterDraft | null>(loadSemesterDraft);
  const [isDraftUnsaved, setIsDraftUnsaved] = useState(false);
  const [isActivating, setIsActivating] = useState(false);
  // 패널 제목 자리. 진행 예정 반기 패널이 이 자리에 이름을 고치는 제목을 그린다.
  const [titleSlot, setTitleSlot] = useState<HTMLElement | null>(null);
  const handleDraftChange = useCallback((next: SemesterDraft) => {
    setDraft(next);
    setIsDraftUnsaved(!saveSemesterDraft(next));
  }, []);

  if (!semesters) {
    return (
      <PageLoadingState
        header={<div className={TITLE_ROW_CLASS}>{TITLE}</div>}
        failure={toLoadFailure(error)}
        loadingMessage="반기 정보를 불러오는 중입니다."
        errorMessage="반기 정보를 불러오지 못했습니다."
        onRetry={reload}
      />
    );
  }

  const current = semesters.find((s) => s.status === 'ACTIVE') ?? null;
  const preparing = semesters.filter((s) => s.status === 'DRAFT');
  const handleNew = () => {
    // 진행 예정 반기는 한 번에 하나만 둔다.
    if (preparing.length > 0) {
      window.alert(
        `진행 예정 반기(${preparing[0].name})가 이미 있습니다. 그 반기를 활성화하거나 삭제한 뒤 새 반기를 시작해 주세요.`,
      );
      return;
    }
    if (!draft)
      handleDraftChange(emptySemesterDraft(Math.max(0, ...semesters.map((s) => s.baseTerm))));
    handleSelect({ kind: 'new' });
  };
  const forgetDraft = () => {
    clearSemesterDraft();
    setDraft(null);
  };
  const handleRemoveDraft = () => {
    if (
      !window.confirm('임시 저장한 새 반기를 지울까요?\n입력한 이름·기수·일정이 모두 지워집니다.')
    )
      return;
    forgetDraft();
    if (selection?.kind === 'new') setSelection(undefined);
  };
  const handleActivate = async (season: Season) => {
    if (isActivating) return;
    setIsActivating(true);
    try {
      // 종료만 되고 활성화가 실패해도 반기 상태가 바뀌었으므로 출결 공유 데이터를 다시 읽는다.
      if (await confirmAndActivate(season, current, seasonsState)) {
        onSemesterChanged();
      }
    } finally {
      setIsActivating(false);
    }
  };
  // 지울 수 있는 반기는 진행 예정 반기뿐이다(진행 중·종료 반기는 조회만).
  const handleRemove = async (season: Season) => {
    // 활성화하는 중에 그 반기를 지우면 진행 반기만 종료되고 활성화가 실패한다.
    if (isActivating) {
      window.alert('반기를 활성화하는 중입니다. 활성화가 끝난 뒤 다시 삭제해 주세요.');
      return;
    }
    if (!(await confirmAndRemovePreparing(season, seasonsState.remove))) return;
    onSemesterChanged();
    // 지운 반기를 열어 두고 있었으면 닫는다(처음 상태로 돌아가 진행 반기가 열린다).
    if (selection?.kind === 'semester' && selection.id === season.id) setSelection(undefined);
  };
  const selection: Selection =
    // 기억한 반기가 지워졌으면(목록을 읽은 뒤에도 없으면) 진행 반기를 연다.
    chosen !== undefined &&
    !(
      chosen?.kind === 'semester' &&
      semesters.length > 0 &&
      !semesters.some((s) => s.id === chosen.id)
    )
      ? chosen
      : current && { kind: 'semester', id: current.id };
  const selected =
    selection?.kind === 'semester' ? semesters.find((s) => s.id === selection.id) : null;
  const isOpen = selection?.kind === 'new' || !!selected;

  const list = (
    <div className="space-y-2">
      {/* 권한이 없어 초안을 숨기면 초안만 있는 "예정" 묶음도 그리지 않는다. */}
      {((canConfig && draft) || preparing.length > 0) && (
        <div className="space-y-2">
          <p className={GROUP_TITLE}>{PREPARING_LABEL}</p>
          {preparing.map((s) => (
            <SplitListItem
              key={s.id}
              label={s.name}
              isSelected={selected?.id === s.id}
              onSelect={() => handleSelect({ kind: 'semester', id: s.id })}
            />
          ))}
          {/* 저장해 둔 초안은 브라우저에 남으므로 권한이 없는 계정에는 보이지 않게 한다. */}
          {canConfig && draft && (
            <SplitListItem
              label={draft.name || '새 반기'}
              isSelected={selection?.kind === 'new'}
              onSelect={() => handleSelect({ kind: 'new' })}
              onDelete={handleRemoveDraft}
            />
          )}
        </div>
      )}
      {GROUPS.map((group) => {
        const items = semesters.filter((s) => s.status === group.status);
        return (
          <div key={group.status} className="space-y-2">
            <p className={GROUP_TITLE}>{group.label}</p>
            {items.length === 0 ? (
              <EmptyState variant="group" title={group.empty} />
            ) : (
              items.map((s) => (
                <SplitListItem
                  key={s.id}
                  label={s.name}
                  isSelected={selected?.id === s.id}
                  onSelect={() => handleSelect({ kind: 'semester', id: s.id })}
                />
              ))
            )}
          </div>
        );
      })}
    </div>
  );

  // 제목 줄은 분할 화면 위에 둔다. 분할 화면 높이(100vh - 12rem)가 위 제목 줄을 빼고 계산되어 있다(감사 로그 화면과 같다).
  return (
    <div className="space-y-6">
      <div className={TITLE_ROW_CLASS}>
        {TITLE}
        {canConfig && <CreateButton label="반기 생성" onClick={handleNew} />}
      </div>
      {/* 내 계정을 못 읽으면 버튼이 숨는다. 권한이 없는 것과 구분되게 알린다. */}
      {myAccount.error && (
        <LoadFailureNotice
          failure={toLoadFailure(myAccount.error)}
          onRetry={myAccount.reload}
          isRetrying={myAccount.isLoading}
          title="내 권한을 불러오지 못해 일부 버튼이 보이지 않을 수 있습니다."
        />
      )}
      <SplitView
        listLabel="반기 목록"
        // 반기 패널은 탭 밑줄로 시작해 제목 아래 선을 뺀다(새 반기 작성 화면은 그대로).
        hasTitleDivider={selection?.kind !== 'semester'}
        list={list}
        isOpen={isOpen}
        panelTitle={selection?.kind === 'new' ? draft?.name || '새 반기' : (selected?.name ?? '')}
        // 진행 예정 반기는 패널(SeasonOverviewPanel)이 제목 자리에 이름을 고치는 제목을 그린다.
        titleSlotRef={canConfig && selected?.status === 'DRAFT' ? setTitleSlot : undefined}
      >
        {canConfig && selection?.kind === 'new' && draft && (
          <NewSemesterPanel
            initialDraft={draft}
            onDraftChange={handleDraftChange}
            isDraftUnsaved={isDraftUnsaved}
            existingNames={semesters.map((s) => s.name)}
            create={seasonsState.create}
            onCancel={() => handleSelect(null)}
            onApplied={(id: number) => {
              forgetDraft();
              setSelection({ kind: 'semester', id });
            }}
          />
        )}
        {selected && (
          <SeasonOverviewPanel
            key={selected.id}
            season={selected}
            onChanged={() => {
              reload();
              onSemesterChanged();
            }}
            onActivate={
              canConfig && selected.status === 'DRAFT'
                ? () => void handleActivate(selected)
                : undefined
            }
            isActivating={isActivating}
            // 진행 예정 반기의 삭제는 목록 휴지통 대신 패널 탭 줄에 둔다.
            onRemove={
              canConfig && selected.status === 'DRAFT'
                ? () => void handleRemove(selected)
                : undefined
            }
            titleSlot={titleSlot}
            canConfig={canConfig}
            canWriteRoster={canWriteRoster}
          />
        )}
      </SplitView>
    </div>
  );
}
