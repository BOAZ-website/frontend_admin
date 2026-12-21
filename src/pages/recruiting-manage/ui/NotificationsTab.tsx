import { useState } from 'react';
import { readStorage, writeStorage } from '@/shared/lib/storage';
import { Copy, RotateCcw, Save } from 'lucide-react';
import { EmptyState } from '@/shared/ui/empty/EmptyState';
import { TrashIcon } from '@/shared/ui/TrashIcon';

import { useSubscriptions } from '@/entities/recruitment/model/useSubscriptions';
import type { RecruitmentsState } from '@/entities/recruitment/model/useRecruitments';
import { alertApiError } from '@/shared/lib/alertApiError';
import { Btn } from '@/shared/ui/Btn';
import { toLoadFailure } from '@/shared/lib/formatApiError';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { SearchInput } from '@/shared/ui/SearchInput';
import { FIELD_INPUT } from '@/shared/ui/systemStyles';
import { FadeTd } from '@/shared/ui/table/FadeTd';
import { ROW_CLASS, TABLE_BOX, TD_CLASS, TH_CLASS } from '@/shared/ui/table/tableStyles';
import { ResizableTh } from '@/shared/ui/table/ResizableTh';
import { useColumnResize } from '@/shared/ui/table/useColumnResize';

import { fillMessageTemplate } from '../model/recruitmentView';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';

/** 운영진이 저장한 기본 양식. 서버 저장 API가 생기기 전까지 이 브라우저에만 남는다(ALM-03). */
const TEMPLATE_STORAGE_KEY = 'boaz_custom_notify_template';

const DEFAULT_TEMPLATE = `[BOAZ] 기다리시던 BOAZ 제{term}기 정규 신입 부원 모집이 시작되었습니다!

국내 최초 빅데이터 동아리 BOAZ에서 함께 성장할 부원을 모집합니다.

■ 모집 기간: {start_date} ~ {end_date}까지
■ 모집 트랙: 데이터 분석 / 데이터 엔지니어링 / 데이터 시각화

새로운 도전을 기다립니다. 많은 관심과 지원 부탁드립니다!`;

/** 쓸 수 있는 치환 변수. 신청자 이름·관심 트랙은 서버가 보관하지 않아 쓸 수 없다. */
const VARIABLES = [
  { tag: '{term}', description: '기수' },
  { tag: '{start_date}', description: '접수 시작 일시' },
  { tag: '{end_date}', description: '접수 마감 일시' },
] as const;

/** 'YYYY-MM-DDTHH:mm:ss' → 'YYYY-MM-DD HH:mm'. 안내 문구에 실제 접수 시각을 적는다. */
const minuteOf = (dateTime: string) => dateTime.slice(0, 16).replace('T', ' ');

function readSavedTemplate(): string {
  // 빈 양식도 저장한 값이다. 키가 없을 때만 기본 문구를 쓴다.
  return readStorage(TEMPLATE_STORAGE_KEY) ?? DEFAULT_TEMPLATE;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    window.alert('클립보드에 복사하지 못했습니다. 직접 선택해 복사해 주세요.');
    return false;
  }
}

interface NotificationsTabProps {
  /** 공고 목록과 읽기 상태. 기수가 큰 순서의 맨 앞 공고로 양식을 채운다. */
  recruitmentsState: RecruitmentsState;
  /** 저장하지 않은 편집 문구. 탭을 벗어나도 남도록 부모가 들고 있고, null이면 저장된 양식을 쓴다. */
  draft: string | null;
  onDraftChange: (draft: string | null) => void;
  onToast: (message: string) => void;
}

/** 사전 알림 명단(REC-ALM). 명단 확인·전체 삭제, 안내 문구 편집·복사. 발송은 운영진이 외부에서 한다. */
export function NotificationsTab({
  recruitmentsState,
  draft,
  onDraftChange,
  onToast,
}: NotificationsTabProps) {
  const state = useSubscriptions();
  const [savedTemplate, setSavedTemplate] = useState(readSavedTemplate);
  const template = draft ?? savedTemplate;
  const [query, setQuery] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const resize = useColumnResize({
    columnIds: ['email', 'createdAt', 'copy'],
    storageKey: 'boaz_table_columns:recruit-subscriptions',
  });

  // 다시 읽는 중이거나 읽지 못했으면 이전 공고 값을 쓰지 않는다.
  const isRecruitmentsStale = recruitmentsState.isLoading || recruitmentsState.error !== null;
  const latest = isRecruitmentsStale ? undefined : recruitmentsState.recruitments?.[0];
  const message = latest
    ? fillMessageTemplate(template, {
        term: String(latest.term),
        start_date: minuteOf(latest.start_date),
        end_date: minuteOf(latest.end_date),
      })
    : template;
  // 삭제 뒤 재조회가 끝나기 전이나 실패한 뒤에는 이전 명단을 보이거나 복사하지 않는다.
  const isSubscriptionsStale = state.isLoading || state.error !== null;
  const subscriptions = isSubscriptionsStale ? [] : (state.subscriptions ?? []);
  // 공고 값을 못 채워 {변수}가 남은 문구는 그대로 보내면 안 되므로 복사하지 않는다.
  const hasUnfilledVariable = /\{\w+\}/.test(message);
  const keyword = query.trim().toLowerCase();
  const shown = keyword
    ? subscriptions.filter((item) => item.email.toLowerCase().includes(keyword))
    : subscriptions;

  const handleSaveTemplate = () => {
    if (!writeStorage(TEMPLATE_STORAGE_KEY, template)) {
      window.alert(
        '이 브라우저에 양식을 저장하지 못했습니다. 사이트 데이터 저장이 막혀 있거나 저장 공간이 가득 찼는지 확인해 주세요.',
      );
      return;
    }
    setSavedTemplate(template);
    onDraftChange(null);
    onToast('지금 양식을 기본 양식으로 저장했습니다.');
  };

  const handleDeleteAll = async () => {
    if (
      !window.confirm(
        `사전 알림 신청자 ${subscriptions.length}명을 모두 삭제할까요?\n삭제한 명단은 되돌릴 수 없습니다.`,
      )
    ) {
      return;
    }
    setIsDeleting(true);
    try {
      await state.removeAll();
    } catch (error) {
      alertApiError(error);
      return;
    } finally {
      setIsDeleting(false);
    }
    onToast('사전 알림 명단을 모두 삭제했습니다.');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold tracking-tight text-slate-900">사전 알림 명단</h2>
        <p className="mt-1 text-xs text-slate-500">
          모집 시작 알림을 신청한 사람의 이메일을 확인하고, 안내 문구를 복사해 직접 보냅니다.
        </p>
      </div>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-md border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="notify-template" className="text-sm font-bold text-slate-900">
              모집 시작 안내 문구
            </label>
            <div className="flex items-center gap-2">
              <Btn size="xs" variant="outline" onClick={handleSaveTemplate}>
                <Save size={12} /> 기본 양식으로 저장
              </Btn>
              <Btn size="xs" variant="ghost" onClick={() => onDraftChange(null)}>
                <RotateCcw size={12} /> 기본 양식 복원
              </Btn>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            치환 변수:
            {VARIABLES.map((variable) => (
              <button
                key={variable.tag}
                type="button"
                onClick={() => onDraftChange(`${template}${variable.tag}`)}
                className="cursor-pointer rounded-sm border border-slate-200 px-2 py-1 font-mono text-xs text-slate-700 hover:bg-slate-50"
              >
                {variable.tag} {variable.description}
              </button>
            ))}
          </div>
          <textarea
            id="notify-template"
            rows={10}
            value={template}
            onChange={(event) => onDraftChange(event.target.value)}
            className={`${FIELD_INPUT} h-auto py-2 text-xs leading-relaxed`}
          />
        </div>

        <div className="space-y-3 rounded-md border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold text-slate-900">보낼 문구 미리보기</p>
            <Btn
              size="xs"
              disabled={hasUnfilledVariable}
              onClick={async () => {
                if (await copyText(message)) onToast('안내 문구를 복사했습니다.');
              }}
            >
              <Copy size={12} /> 문구 복사
            </Btn>
          </div>
          <p className="text-xs text-slate-500">
            {latest
              ? `제${latest.term}기 공고의 기수·접수 기간으로 채웠습니다.`
              : recruitmentsState.isLoading
                ? '모집 공고를 불러오는 중입니다.'
                : recruitmentsState.error
                  ? '모집 공고를 불러오지 못해 변수를 채우지 못했습니다.'
                  : '등록된 모집 공고가 없어 변수를 채우지 못했습니다.'}
            {hasUnfilledVariable && ' {변수}가 남아 있는 문구는 복사할 수 없습니다.'}
          </p>
          {recruitmentsState.error && (
            <LoadFailureNotice
              failure={toLoadFailure(recruitmentsState.error)}
              onRetry={recruitmentsState.reload}
              isRetrying={recruitmentsState.isLoading}
              title="모집 공고를 불러오지 못했습니다."
            />
          )}
          <div className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-xs leading-relaxed text-slate-800">
            {message}
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SearchInput
            ariaLabel="이메일 검색"
            placeholder="이메일 검색"
            value={query}
            onChange={setQuery}
          />
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">
              {shown.length} / {subscriptions.length}명
            </span>
            <Btn
              variant="outline"
              disabled={shown.length === 0}
              onClick={async () => {
                if (await copyText(shown.map((item) => item.email).join('\n'))) {
                  onToast(`이메일 ${shown.length}개를 복사했습니다.`);
                }
              }}
            >
              <Copy size={13} /> {keyword ? '검색 결과' : '전체'} 이메일 복사
            </Btn>
            <Btn
              variant="danger"
              disabled={subscriptions.length === 0 || isDeleting}
              onClick={() => void handleDeleteAll()}
            >
              <TrashIcon size={13} /> 명단 전체 삭제
            </Btn>
          </div>
        </div>

        {state.error && !state.isLoading && !recruitmentsState.error && (
          <LoadFailureNotice
            failure={toLoadFailure(state.error)}
            onRetry={state.reload}
            title="알림 구독 목록을 불러오지 못했습니다."
          />
        )}
        {state.isLoading && (
          <p role="status" className="text-xs text-slate-500">
            명단을 불러오는 중입니다.
          </p>
        )}
        {state.subscriptions && !isSubscriptionsStale && (
          <div className={TABLE_BOX}>
            {/* 열을 넓혀 상자보다 길어지면 가로로 넘긴다. */}
            <ScrollTableBox>
              <table className="w-full table-fixed" style={resize.tableStyle}>
                <thead>
                  <tr className="divide-x divide-slate-200">
                    <ResizableTh
                      resize={resize}
                      columnId="email"
                      label="이메일"
                      className={TH_CLASS}
                    />
                    <ResizableTh
                      resize={resize}
                      columnId="createdAt"
                      label="신청 일시"
                      className={`w-48 ${TH_CLASS}`}
                    />
                    <ResizableTh
                      resize={resize}
                      columnId="copy"
                      label="복사"
                      isFixedWidth
                      className={`w-24 ${TH_CLASS}`}
                    >
                      <span className="sr-only">복사</span>
                    </ResizableTh>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {shown.map((item) => (
                    <tr key={item.id} className={ROW_CLASS}>
                      <FadeTd className={TD_CLASS}>
                        <FadeOverflowText text={item.email} />
                      </FadeTd>
                      <FadeTd className={TD_CLASS}>
                        <FadeOverflowText text={item.created_at.replace('T', ' ')} />
                      </FadeTd>
                      <FadeTd className={TD_CLASS}>
                        <Btn
                          size="xs"
                          variant="ghost"
                          onClick={async () => {
                            if (await copyText(item.email)) onToast('이메일을 복사했습니다.');
                          }}
                        >
                          <Copy size={12} /> 복사
                        </Btn>
                      </FadeTd>
                    </tr>
                  ))}
                  {shown.length === 0 && (
                    <tr>
                      <td colSpan={3}>
                        {keyword ? (
                          <EmptyState
                            variant="filtered"
                            title="조건에 맞는 신청자가 없습니다."
                            onReset={() => setQuery('')}
                          />
                        ) : (
                          <EmptyState variant="table" title="등록된 사전 알림 신청자가 없습니다." />
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </ScrollTableBox>
          </div>
        )}
      </section>
    </div>
  );
}
