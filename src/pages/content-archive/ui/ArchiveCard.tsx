import { Pencil } from 'lucide-react';

import type { ArchiveItem } from '@/entities/archive/model/types';
import { resolveImageUrl } from '@/shared/lib/imagePath';

import { archiveTrackLabelOf, termLabel } from '../model/archiveForm';

/**
 * 수정 표시: iOS 사진 앱 위 버튼처럼 어두운 반투명 유리 원에 흰 연필.
 * 사진이 밝든 어둡든 흰 아이콘이 또렷하고, 평소엔 숨었다가 카드에 마우스를 올리면 나타난다.
 */
const EDIT_BADGE =
  'pointer-events-none absolute right-2 top-2 inline-flex size-[30px] items-center justify-center rounded-full bg-black/35 text-white shadow-[0_2px_8px_rgb(0_0_0/0.18)] ring-1 ring-inset ring-white/20 backdrop-blur-xl backdrop-saturate-150 opacity-0 scale-[0.92] transition duration-200 ease-out group-hover:opacity-100 group-hover:scale-100 group-focus-within:opacity-100 group-focus-within:scale-100 motion-reduce:scale-100';

const CARD_TAG =
  'rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-normal text-slate-600';

interface ArchiveCardProps {
  item: ArchiveItem;
  showTrack: boolean;
  onOpen: (item: ArchiveItem) => void;
}

/** 홈페이지 아카이빙 카드와 같은 순서: 이미지, 팀명, 제목, 부문·기수. 누르면 수정 창이 열린다. */
export function ArchiveCard({ item, showTrack, onOpen }: ArchiveCardProps) {
  return (
    // 애플 카드처럼 굵은 회색 테두리 대신 6% 검정 머리카락 선(그림자 0 0 0 1px)과 옅은 그림자로 경계를 낸다.
    // 마우스를 올리거나 키보드로 고르면 넓게 퍼지는 그림자만 더한다.
    // Tab 표시: 전역 규칙의 버튼 안쪽 1px 선은 사진에 가려 아래쪽만 보이므로 끄고, 카드 바깥 2px 떨어진 곳에 둥근 모서리를 따라 2px 선을 긋는다. 남색이 아닌 무채색 그림자라 테두리가 탁해 보이지 않는다.
    <li
      className={`group flex flex-col overflow-hidden rounded-md bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_1px_2px_rgb(0_0_0/0.04)] outline-offset-2 outline-slate-400 transition-shadow duration-200 ease-out has-[:focus-visible]:outline-2 hover:shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_2px_4px_rgb(0_0_0/0.04),0_12px_28px_-6px_rgb(0_0_0/0.14)] focus-within:shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_2px_4px_rgb(0_0_0/0.04),0_12px_28px_-6px_rgb(0_0_0/0.14)]`}
    >
      <button
        type="button"
        onClick={() => onOpen(item)}
        aria-label={`${item.title} 수정`}
        className="flex flex-1 cursor-pointer flex-col text-left focus-visible:shadow-none!"
      >
        <span className="relative flex aspect-video w-full items-center justify-center overflow-hidden bg-slate-100">
          <img
            src={resolveImageUrl({ path: item.image_url })}
            alt=""
            className="h-full w-full object-cover"
          />
          {/* 수정 표시: 사진 오른쪽 위 어두운 유리 원. 마우스를 올리거나 키보드로 고를 때만 나타난다. */}
          <span aria-hidden="true" className={EDIT_BADGE}>
            <Pencil size={14} strokeWidth={2} />
          </span>
        </span>
        <span className="flex flex-1 flex-col gap-1 p-3">
          {/* team_name은 백엔드에서 선택 값이라 있을 때만 제목 위에 따로 적는다. */}
          {item.team_name && <span className="text-xs text-slate-500">{item.team_name}</span>}
          <span className="line-clamp-2 text-sm font-semibold text-slate-900">{item.title}</span>
        </span>
        <span className="flex flex-wrap gap-1.5 px-3 pb-3">
          {showTrack && (
            <span className={CARD_TAG}>{archiveTrackLabelOf(item.track, item.term)}</span>
          )}
          <span className={CARD_TAG}>{termLabel(item.term)}</span>
        </span>
      </button>
    </li>
  );
}
