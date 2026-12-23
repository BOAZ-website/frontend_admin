import { Settings } from 'lucide-react';
import { RuleSetDetail as RuleDetail } from '@/entities/score-rule/ui/RuleSetDetail';
import { nameError, useRuleSetPage } from '../model/useRuleSetPage';
import { toLoadFailure } from '@/shared/lib/formatApiError';
import { CreateButton } from '@/shared/ui/CreateButton';
import { Dialog } from '@/shared/ui/dialog/Dialog';
import { FieldError } from '@/shared/ui/field/FieldError';
import { SplitListItem, SplitView } from '@/shared/ui/SplitView';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';
import { PILL_BTN, PILL_OUTLINE } from '@/shared/ui/systemStyles';
const FIELD =
  'mt-1.5 h-10 w-full rounded-sm border border-slate-500 bg-white px-3 text-sm text-slate-900';
export function RulesPage() {
  const {
    me,
    canRead,
    canWrite,
    list,
    selectedId,
    detail,
    rename,
    draft,
    saving,
    fieldError,
    uncertain,
    required,
    close,
    openCreate,
    saveName,
    saveVersion,
    editName,
    setPickedId,
    setRename,
    setDraft,
    setFieldError,
  } = useRuleSetPage();

  if (me.error) return <LoadFailureNotice failure={toLoadFailure(me.error)} onRetry={me.reload} />;
  if (me.isLoading)
    return (
      <p role="status" className="appear-late text-sm text-slate-500">
        권한을 확인하는 중입니다.
      </p>
    );
  if (!canRead)
    return (
      <p role="status" className="text-sm text-slate-600">
        출결 점수 규칙 조회 권한이 없습니다.
      </p>
    );
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 pb-2">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">출결 점수 규칙</h1>
        {canWrite && (
          <CreateButton
            label="규칙"
            aria-label="새 규칙 버전 만들기"
            onClick={openCreate}
            disabled={
              list.isLoading ||
              Boolean(list.error) ||
              (selectedId !== null && (detail.isLoading || !detail.data || Boolean(detail.error)))
            }
          />
        )}
      </div>
      {list.error ? (
        <LoadFailureNotice
          failure={toLoadFailure(list.error)}
          onRetry={list.reload}
          isRetrying={list.isLoading}
        />
      ) : list.isLoading && !list.data ? (
        <p role="status" className="appear-late text-sm text-slate-500">
          규칙 목록을 불러오는 중입니다.
        </p>
      ) : !list.data?.rule_sets.length ? (
        <p role="status" className="text-sm text-slate-600">
          등록된 규칙이 없습니다.{canWrite ? ' 새 규칙을 만들어 주세요.' : ''}
        </p>
      ) : (
        <SplitView
          listLabel="점수 규칙 버전 목록"
          panelTitle={detail.data?.name ?? '점수 규칙'}
          isOpen={selectedId !== null}
          list={
            <div className="space-y-2">
              {list.data.rule_sets.map((rule) => (
                <div key={rule.id}>
                  <SplitListItem
                    label={rule.name}
                    isSelected={selectedId === rule.id}
                    onSelect={() => setPickedId(rule.id)}
                    action={
                      canWrite ? (
                        <button
                          type="button"
                          onClick={() => editName(rule)}
                          aria-label={`${rule.name} 이름 수정`}
                          className="cursor-pointer rounded-sm p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                        >
                          <Settings size={14} aria-hidden="true" />
                        </button>
                      ) : undefined
                    }
                  />
                  {rule.is_used_by_active_season && (
                    <p className="px-3 pt-1 text-xs text-slate-600">진행 중 반기에서 사용</p>
                  )}
                </div>
              ))}
            </div>
          }
        >
          {detail.error ? (
            <LoadFailureNotice
              failure={toLoadFailure(detail.error)}
              onRetry={detail.reload}
              isRetrying={detail.isLoading}
            />
          ) : detail.isLoading ? (
            <p role="status" className="appear-late text-sm text-slate-500">
              규칙 상세를 불러오는 중입니다.
            </p>
          ) : (
            detail.data && (
              <>
                <div className="space-y-1 text-xs text-slate-600">
                  <p>
                    사용 반기:{' '}
                    {detail.data.used_by_seasons.length
                      ? detail.data.used_by_seasons
                          .map(
                            (season) =>
                              `${season.name} (${{ DRAFT: '진행 예정', ACTIVE: '진행 중', ARCHIVED: '종료' }[season.status]})`,
                          )
                          .join(', ')
                      : '없음'}
                  </p>
                  <p>무단지각 {detail.data.unexcused_late_bundle_size}회마다 무단결석 1회로 환산</p>
                </div>
                <RuleDetail rules={detail.data.rules} required={required} />
              </>
            )
          )}
        </SplitView>
      )}
      {(rename || draft) && (
        <Dialog
          title={draft ? '점수 규칙 새 버전 만들기' : '규칙 이름 변경'}
          width={draft ? '3xl' : 'md'}
          onClose={saving ? undefined : close}
          closeLabel="규칙 편집 닫기"
          footer={
            <>
              <button type="button" disabled={saving} className={PILL_BTN} onClick={close}>
                취소
              </button>
              <button
                type="submit"
                form="score-rule-form"
                disabled={saving || uncertain}
                className={PILL_OUTLINE}
              >
                {saving ? '저장 중…' : draft ? '새 버전 저장' : '저장'}
              </button>
            </>
          }
        >
          <form
            id="score-rule-form"
            noValidate
            className="space-y-5 overscroll-contain"
            onSubmit={(e) => {
              e.preventDefault();
              void (draft ? saveVersion() : saveName());
            }}
          >
            <div className={draft ? 'grid gap-3 sm:grid-cols-2' : ''}>
              <div>
                <label htmlFor="rule-name" className="text-xs font-semibold text-slate-600">
                  규칙 이름
                </label>
                <input
                  id="rule-name"
                  required
                  maxLength={50}
                  value={draft?.name ?? rename?.name ?? ''}
                  disabled={saving || uncertain}
                  className={FIELD}
                  aria-describedby="rule-form-error"
                  aria-invalid={Boolean(fieldError && nameError(draft?.name ?? rename?.name ?? ''))}
                  onChange={(e) => {
                    if (draft) setDraft({ ...draft, name: e.target.value });
                    else if (rename) setRename({ ...rename, name: e.target.value });
                    setFieldError('');
                  }}
                />
              </div>
              {draft && (
                <div>
                  <label htmlFor="rule-bundle" className="text-xs font-semibold text-slate-600">
                    무단지각 묶음 수
                  </label>
                  <input
                    id="rule-bundle"
                    required
                    type="number"
                    min={1}
                    step={1}
                    value={draft.bundle}
                    disabled={saving || uncertain}
                    className={FIELD}
                    onChange={(e) => {
                      setDraft({ ...draft, bundle: e.target.value });
                      setFieldError('');
                    }}
                  />
                </div>
              )}
            </div>
            <div aria-live="polite">
              <FieldError id="rule-form-error" error={fieldError} />
            </div>
            {uncertain && (
              <p role="alert" className="text-sm text-slate-700">
                저장 여부를 확인하지 못했습니다. 창을 닫고 목록과 상세에서 반영 여부를 확인해
                주세요.
              </p>
            )}
            {draft && (
              <>
                <p className="text-xs text-slate-600">
                  {draft.base ? `기준 버전: ${draft.base.name}. ` : ''}저장해도 반기에 자동 적용되지
                  않습니다.
                </p>
                <RuleDetail
                  rules={draft.base?.rules ?? []}
                  required={required}
                  editor={{
                    values: draft.values,
                    disabled: saving || uncertain,
                    onChange: (id, value) => {
                      setDraft((current) =>
                        current
                          ? { ...current, values: { ...current.values, [id]: value } }
                          : current,
                      );
                      setFieldError('');
                    },
                  }}
                />
              </>
            )}
          </form>
        </Dialog>
      )}
    </div>
  );
}
