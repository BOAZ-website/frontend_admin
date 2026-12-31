import { useState } from 'react';
import { Copy, Download } from 'lucide-react';
import { EmptyState } from '@/shared/ui/empty/EmptyState';

import { useSubscriptions } from '@/entities/recruitment/model/useSubscriptions';
import { useMyPermission } from '@/entities/admin-account/model/useMyPermission';
import { alertApiError } from '@/shared/lib/alertApiError';
import { isResultUnknownError } from '@/shared/api/apiError';
import { toLoadFailure } from '@/shared/lib/formatApiError';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { Tooltip } from '@/shared/ui/Tooltip';
import { DeleteMenu } from '@/shared/ui/DeleteMenu';
import { FadeScrollRow } from '@/shared/ui/FadeScrollRow';
import { FilterDropdown } from '@/shared/ui/FilterDropdown';
import { SearchInput } from '@/shared/ui/SearchInput';
import { FadeTd } from '@/shared/ui/table/FadeTd';
import { ROW_CLASS, TABLE_BOX, TD_CLASS, TH_CLASS } from '@/shared/ui/table/tableStyles';
import { ResizableTh } from '@/shared/ui/table/ResizableTh';
import { useColumnResize } from '@/shared/ui/table/useColumnResize';

import { downloadCsv } from '@/shared/lib/csv';
import { ALL_EMAIL_DOMAINS, EMAIL_DOMAIN_OPTIONS, emailDomainOf } from '../model/emailDomain';
import { buildSubscriptionCsv, subscriptionCsvFilename } from '../model/subscriptionCsv';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';

/** 신청 일시 열이 줄어들 수 있는 가장 좁은 너비(px). 날짜와 시각이 다 보인다. */
const CREATED_AT_MIN_WIDTH_PX = 200;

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
  const [domain, setDomain] = useState(ALL_EMAIL_DOMAINS);
  const [isDeleting, setIsDeleting] = useState(false);
  const resize = useColumnResize({
    columnIds: ['index', 'email', 'createdAt'],
    storageKey: 'boaz_table_columns:recruit-subscriptions:v2',
  });
  // 이메일 열을 끌어 바꾸면 신청 일시 열이 남는 폭을 채운다. 신청 일시가 가장 좁은 너비가 된 뒤에만 가로로 넘긴다.
  const emailWidth = resize.widthOf('email');
  const tableStyle =
    emailWidth === undefined
      ? undefined
      : { minWidth: (resize.widthOf('index') ?? 0) + emailWidth + CREATED_AT_MIN_WIDTH_PX };

  const isSubscriptionsStale = state.isLoading || state.error !== null;
  const subscriptions = isSubscriptionsStale ? [] : (state.subscriptions ?? []);
  const keyword = query.trim().toLowerCase();
  const isFiltered = keyword !== '' || domain !== ALL_EMAIL_DOMAINS;
  const shown = subscriptions.filter(
    (item) =>
      (domain === ALL_EMAIL_DOMAINS || emailDomainOf(item.email) === domain) &&
      item.email.toLowerCase().includes(keyword),
  );

  const csvLabel = `전체 명단 CSV 다운로드 (${subscriptions.length}명)`;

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
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4 border-b border-slate-200/80 pb-2">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="min-w-0 text-2xl font-bold tracking-tight text-slate-900">
            <FadeOverflowText text="사전 알림 명단" />
          </h2>
          {/* 출결 관리 화면의 제목 옆 CSV 버튼과 같은 자리·모양. */}
          {/* CSV는 필터·검색과 무관하게 전체 명단을 내보낸다. */}
          <Tooltip label={csvLabel} align="start" closesOnLeave>
            <button
              type="button"
              aria-label={csvLabel}
              disabled={subscriptions.length === 0 || isDeleting}
              onClick={handleDownload}
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-sm text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Download size={14} aria-hidden="true" />
            </button>
          </Tooltip>
        </div>
        {/* 드물게 쓰고 되돌릴 수 없어 메뉴 안에 둔다. 메뉴에 삭제뿐이라 권한이 없으면 보이지 않는다. */}
        {canDelete && (
          <DeleteMenu
            label="사전 알림 명단"
            deleteLabel="명단 전체 삭제"
            opensOnHover
            disabled={subscriptions.length === 0 || isDeleting}
            onDelete={() => void handleDeleteAll()}
          />
        )}
      </div>

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <span
            role="status"
            aria-live="polite"
            className="shrink-0 self-end pl-1.5 text-xs font-semibold text-slate-600"
          >
            {isFiltered
              ? `검색 결과 ${shown.length}명 / 총 ${subscriptions.length}명`
              : `총 ${subscriptions.length}명`}
          </span>
          <FadeScrollRow label="목록 필터" className="flex items-center gap-2">
            <FilterDropdown
              ariaLabel="메일 서비스 필터"
              title="전체 메일"
              value={domain}
              options={EMAIL_DOMAIN_OPTIONS}
              onChange={setDomain}
            />
            <SearchInput
              ariaLabel="이메일 검색"
              placeholder="이메일 검색"
              value={query}
              onChange={setQuery}
            />
          </FadeScrollRow>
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
              <table className="w-full min-w-[640px] table-fixed" style={tableStyle}>
                <thead>
                  <tr className="divide-x divide-slate-200">
                    <ResizableTh
                      resize={resize}
                      columnId="index"
                      label="#"
                      isFixedWidth
                      className={`w-14 ${TH_CLASS}`}
                    />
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
                      isFixedWidth
                      className={`${tableStyle ? 'w-auto!' : 'w-[35%]'} ${TH_CLASS}`}
                    />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {shown.map((item, index) => (
                    <tr key={item.id} className={ROW_CLASS}>
                      <td className={TD_CLASS}>{index + 1}</td>
                      <td className={TD_CLASS}>
                        <button
                          type="button"
                          aria-label={`${item.email} 복사`}
                          disabled={isDeleting}
                          onClick={async () => {
                            if (await copyText(item.email)) onToast('이메일을 복사했습니다.');
                          }}
                          className="group inline-flex max-w-full cursor-pointer items-center gap-2 rounded-sm px-1 align-middle disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Copy
                            size={14}
                            aria-hidden="true"
                            className="shrink-0 text-slate-500 transition-colors group-enabled:group-hover:text-slate-800"
                          />
                          <span className="min-w-0">
                            <FadeOverflowText
                              text={item.email}
                              className="underline-offset-4 group-enabled:group-hover:underline"
                            />
                          </span>
                        </button>
                      </td>
                      <FadeTd className={TD_CLASS}>
                        <FadeOverflowText text={item.created_at.replace('T', ' ')} />
                      </FadeTd>
                    </tr>
                  ))}
                  {shown.length === 0 && (
                    <tr>
                      <td colSpan={3}>
                        {isFiltered ? (
                          <EmptyState
                            variant="filtered"
                            title="조건에 맞는 신청자가 없습니다."
                            onReset={() => {
                              setQuery('');
                              setDomain(ALL_EMAIL_DOMAINS);
                            }}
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
