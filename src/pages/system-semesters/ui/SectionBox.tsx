import type { ReactNode } from 'react';

import { FieldError } from '@/shared/ui/field/FieldError';

interface SectionBoxProps {
  /** 비우면 제목을 그리지 않는다(탭 이름이 이미 제목일 때). */
  title?: string;
  /** 제목 줄 오른쪽에 둘 버튼(예: 명단 「수정」). */
  action?: ReactNode;
  children: ReactNode;
}

/**
 * 반기 관리 패널의 구역. 패널 안에 카드를 겹치지 않고 위쪽 구분선으로 나눈다.
 * 패널의 첫 구역은 패널 제목 아래 선과 겹치지 않게 선을 뺀다.
 */
export function SectionBox({ title, action, children }: SectionBoxProps) {
  return (
    <section className="border-t border-slate-200 pt-4 first:border-t-0 first:pt-0">
      {(title || action) && (
        <div className="mb-2 flex items-center justify-between gap-3">
          {title ? <h4 className="text-base font-semibold text-slate-900">{title}</h4> : <span />}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

interface LabeledRowProps {
  label: string;
  children: ReactNode;
  /** 값 칸 바로 아래에 보일 입력 오류. */
  error?: string;
  /** 오류 문장의 id. 입력칸의 aria-describedby가 가리킨다. */
  errorId?: string;
  /** 저장을 막지 않는 안내. 오류가 있으면 보이지 않는다. */
  notice?: string;
  /** 안내 문장의 id. */
  noticeId?: string;
}

interface FieldNoticeProps {
  id?: string;
  text: string;
}

/** 입력칸 아래 안내 문장. 오류(빨강)와 구분되는 색으로 보인다. */
const FieldNotice = ({ id, text }: FieldNoticeProps) => (
  <p id={id} role="status" className="text-xs text-[#7c4a03]">
    {text}
  </p>
);

/** 고칠 수 없는 값(진행 중·종료 반기). 입력칸과 같은 높이의 글자로만 보여 준다. */
export const READONLY_VALUE = 'flex h-8 items-center text-sm tabular-nums text-slate-900';

/** 라벨 열(96px) + 값 한 줄. 오류가 있으면 값 칸 아래(라벨 열 + 간격만큼 들여서)에 붙인다. */
export function LabeledRow({ label, children, error, errorId, notice, noticeId }: LabeledRowProps) {
  return (
    <div>
      <div className="flex items-center gap-4">
        <span className="w-24 shrink-0 text-sm font-normal text-slate-600">{label}</span>
        <div className="flex min-w-0 flex-1 items-center gap-2">{children}</div>
      </div>
      {error && (
        <div className="pl-28">
          <FieldError id={errorId} error={error} />
        </div>
      )}
      {!error && notice && (
        <div className="mt-1 pl-28">
          <FieldNotice id={noticeId} text={notice} />
        </div>
      )}
    </div>
  );
}

interface GroupListProps {
  title: ReactNode;
  children: ReactNode;
}

/**
 * 묶은 목록: 작은 제목 아래 줄들. 상자 없이, 앞 묶음과의 사이에만 선 한 줄을 둔다(첫 묶음은 선 없음).
 * 줄은 사이드바 메뉴처럼 제목보다 8px 들여 써 제목과 구분한다.
 */
export function GroupList({ title, children }: GroupListProps) {
  return (
    <section className="border-t border-slate-200 pt-6 first:border-t-0 first:pt-0">
      <h4 className="mb-2 pl-1 text-sm font-semibold text-slate-500">{title}</h4>
      <div className="pl-2">{children}</div>
    </section>
  );
}

interface GroupRowProps {
  label: string;
  /** 이름 열 폭 클래스. 기본 w-28은 가장 긴 이름(방학 스터디)이 좁은 화면(기본 글자 14px)에서도 한 줄에 들어가는 폭이다. 이름이 짧은 묶음은 좁혀 쓴다. */
  labelWidth?: string;
  children: ReactNode;
  error?: string;
  errorId?: string;
  /** 저장을 막지 않는 안내. 오류가 있으면 보이지 않는다. */
  notice?: string;
  /** 안내 문장의 id. */
  noticeId?: string;
}

/**
 * 묶은 목록의 한 줄: 이름 열 바로 옆에 입력칸을 둔다. 넓은 패널에서 이름과 입력칸이 양끝으로 벌어지지 않게 한다.
 * 좁으면 입력칸이 이름 아래로 내려간다. 오류는 입력칸 아래에 붙인다.
 */
export function GroupRow({
  label,
  labelWidth = 'w-28',
  children,
  error,
  errorId,
  notice,
  noticeId,
}: GroupRowProps) {
  return (
    <div className="px-1 py-1">
      <div className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-2">
        <span className={`${labelWidth} shrink-0 whitespace-nowrap text-sm text-slate-900`}>
          {label}
        </span>
        <div className="flex items-center gap-2">{children}</div>
      </div>
      {(error || notice) && (
        // 문구를 입력칸 왼쪽 끝에 맞춘다(이름 열과 같은 폭의 빈 칸을 앞에 둔다).
        <div className="mt-1 flex gap-x-4">
          <span className={`${labelWidth} shrink-0`} aria-hidden="true" />
          {error ? (
            <p id={errorId} className="text-xs text-red-600">
              {error}
            </p>
          ) : (
            notice && <FieldNotice id={noticeId} text={notice} />
          )}
        </div>
      )}
    </div>
  );
}
