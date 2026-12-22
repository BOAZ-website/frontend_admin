import { useState } from 'react';
import { Copy, Download } from 'lucide-react';
import { EmptyState } from '@/shared/ui/empty/EmptyState';
import { TrashIcon } from '@/shared/ui/TrashIcon';

import { useSubscriptions } from '@/entities/recruitment/model/useSubscriptions';
import { useMyPermission } from '@/entities/admin-account/model/useMyPermission';
import { alertApiError } from '@/shared/lib/alertApiError';
import { isResultUnknownError } from '@/shared/api/apiError';
import { Btn } from '@/shared/ui/Btn';
import { toLoadFailure } from '@/shared/lib/formatApiError';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { SearchInput } from '@/shared/ui/SearchInput';
import { FadeTd } from '@/shared/ui/table/FadeTd';
import { ROW_CLASS, TABLE_BOX, TD_CLASS, TH_CLASS } from '@/shared/ui/table/tableStyles';
import { ResizableTh } from '@/shared/ui/table/ResizableTh';
import { useColumnResize } from '@/shared/ui/table/useColumnResize';

import { downloadCsv } from '@/shared/lib/csv';
import { buildSubscriptionCsv, subscriptionCsvFilename } from '../model/subscriptionCsv';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';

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
  onToast: (message: string) => void;
}

export function NotificationsTab({ onToast }: NotificationsTabProps) {
  const state = useSubscriptions();
  const canDelete = useMyPermission('PRE_NOTIFICATION_DELETE');
  const [query, setQuery] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const resize = useColumnResize({
    columnIds: ['email', 'createdAt', 'copy'],
    storageKey: 'boaz_table_columns:recruit-subscriptions',
  });

  const isSubscriptionsStale = state.isLoading || state.error !== null;
  const subscriptions = isSubscriptionsStale ? [] : (state.subscriptions ?? []);
  const keyword = query.trim().toLowerCase();
  const shown = keyword
    ? subscriptions.filter((item) => item.email.toLowerCase().includes(keyword))
    : subscriptions;

  const handleDownload = () => {
    if (subscriptions.length === 0 || isDeleting) return;
    try {
      downloadCsv(buildSubscriptionCsv(subscriptions), subscriptionCsvFilename());
    } catch (error) {
      console.error('CSV 파일 생성에 실패했습니다.', error);
      window.alert('CSV 파일을 만들지 못했습니다. 다시 시도해 주세요.');
    }
  };

  const handleDeleteAll = async () => {
    if (!canDelete || subscriptions.length === 0 || isDeleting) return;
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
      if (isResultUnknownError(error)) state.reload();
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
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="self-end pl-1.5 text-xs font-semibold text-slate-600">
            {keyword ? '검색 결과' : '총'} {shown.length}명
          </span>
          <SearchInput
            ariaLabel="이메일 검색"
            placeholder="이메일 검색"
            value={query}
            onChange={setQuery}
          />
        </div>

        {state.error && !state.isLoading && (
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
              <table className="w-full min-w-[640px] table-fixed" style={resize.tableStyle}>
                <thead>
                  <tr className="divide-x divide-slate-200">
                    <ResizableTh
                      resize={resize}
                      columnId="email"
                      label="이메일"
                      className={`w-[55%] ${TH_CLASS}`}
                    />
                    <ResizableTh
                      resize={resize}
                      columnId="createdAt"
                      label="신청 일시"
                      className={`w-[30%] ${TH_CLASS}`}
                    />
                    <ResizableTh
                      resize={resize}
                      columnId="copy"
                      label="복사"
                      isFixedWidth
                      className={`w-[15%] ${TH_CLASS}`}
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
                          disabled={isDeleting}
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
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Btn
            variant="outline"
            disabled={subscriptions.length === 0 || isDeleting}
            onClick={handleDownload}
          >
            <Download size={14} aria-hidden="true" /> CSV 다운로드
          </Btn>
          <Btn
            variant="danger"
            disabled={!canDelete || subscriptions.length === 0 || isDeleting}
            onClick={() => void handleDeleteAll()}
          >
            <TrashIcon size={13} /> 명단 전체 삭제
          </Btn>
        </div>
      </section>
    </div>
  );
}
