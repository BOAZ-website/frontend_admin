import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Check, Folder, Upload } from 'lucide-react';

import { hasPdfSignature, MAX_IMAGE_SIZE_BYTES, MAX_PDF_SIZE_BYTES } from '@/shared/lib/file';
import { DialogOverlay } from '@/shared/ui/dialog/DialogOverlay';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { TrashIcon } from '@/shared/ui/TrashIcon';

/** 출결 입력(ADV·스터디)의 활동 사진·PDF 칸. 파일 형식과 크기는 여기서 확인하고, 통과한 파일만 넘긴다. */

/** 사진 칸 최대 크기(px). 원본 비율을 지키며 이 안에 맞춘다. */
const PHOTO_MAX_WIDTH_PX = 360;
const PHOTO_MAX_HEIGHT_PX = 240;

interface PhotoSlotProps {
  url: string | null;
  alt: string;
  /** 입력 중인 상태. 사진을 누르면 크게 보기 대신 사진 고르기로 간다. */
  isEditMode: boolean;
  /** 사진을 고르거나 바꿀 수 있는지. */
  canChange: boolean;
  /** 사진이 없을 때 칸에 보일 안내. */
  emptyMessage: string;
  onSelect: (file: File) => void;
  /** 없으면 삭제 버튼을 두지 않는다(이미 제출한 사진은 지울 수 없을 때). */
  onRemove?: () => void;
  onZoom: () => void;
}

/** 활동 인증 사진 칸. 사진이 있으면 비율대로 보이고, 없으면 점선 상자를 누르면 고른다. */
export function PhotoSlot({
  url,
  alt,
  isEditMode,
  canChange,
  emptyMessage,
  onSelect,
  onRemove,
  onZoom,
}: PhotoSlotProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    if (!url) {
      setDimensions(null);
      return;
    }
    const img = new Image();
    img.src = url;
    const update = () => {
      if (img.naturalWidth && img.naturalHeight) {
        setDimensions({ width: img.naturalWidth, height: img.naturalHeight });
      }
    };
    if (img.complete && img.naturalWidth) {
      update();
    } else {
      img.onload = update;
    }
  }, [url]);

  const displaySize = useMemo(() => {
    if (!dimensions || dimensions.width === 0 || dimensions.height === 0) {
      return null;
    }
    const ratio = dimensions.width / dimensions.height;
    let w = PHOTO_MAX_WIDTH_PX;
    let h = PHOTO_MAX_WIDTH_PX / ratio;
    if (h > PHOTO_MAX_HEIGHT_PX) {
      h = PHOTO_MAX_HEIGHT_PX;
      w = PHOTO_MAX_HEIGHT_PX * ratio;
    }
    return { width: Math.round(w), height: Math.round(h), aspectRatio: ratio };
  }, [dimensions]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // 같은 파일을 다시 골라도 change 이벤트가 나게 한다.
    if (!canChange || !file) {
      return;
    }
    if (!file.type.startsWith('image/')) {
      window.alert('사진 파일만 첨부할 수 있습니다.');
      return;
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      window.alert(`사진은 ${MAX_IMAGE_SIZE_BYTES / (1024 * 1024)}MB 이하만 첨부할 수 있습니다.`);
      return;
    }
    onSelect(file);
  };

  return (
    <div className="flex flex-col items-center justify-center w-full py-2">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={handleChange}
        disabled={!canChange}
        className="hidden"
        aria-label="활동 사진 고르기"
      />
      {url ? (
        <div className="flex flex-col items-center gap-2.5 w-full">
          <div
            role="button"
            tabIndex={0}
            onClick={() => (isEditMode ? inputRef.current?.click() : onZoom())}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (isEditMode) inputRef.current?.click();
                else onZoom();
              }
            }}
            style={
              displaySize
                ? {
                    width: `${displaySize.width}px`,
                    maxWidth: '100%',
                    aspectRatio: `${displaySize.aspectRatio}`,
                  }
                : undefined
            }
            className={`relative group rounded-md overflow-hidden border border-slate-200/90 shadow-2xs select-none transition-all duration-300 hover:border-slate-300 mx-auto max-w-[360px] max-h-[240px] ${
              isEditMode ? 'cursor-pointer ring-2 ring-slate-200' : 'cursor-zoom-in'
            }`}
            title={isEditMode ? '클릭하여 사진 변경' : '클릭하여 원본 사진 크게 보기'}
          >
            <img
              src={url}
              alt={alt}
              onLoad={(e) => {
                const { naturalWidth, naturalHeight } = e.currentTarget;
                if (naturalWidth && naturalHeight) {
                  setDimensions({ width: naturalWidth, height: naturalHeight });
                }
              }}
              className="w-full h-full object-cover block transition-transform duration-300 ease-out group-hover:scale-[1.03]"
            />

            {canChange && (
              <div className="absolute top-1.5 right-1.5 z-10 flex items-center gap-0.5 rounded-md bg-white/70 p-0.5 backdrop-blur-sm">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    inputRef.current?.click();
                  }}
                  className="flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-normal text-slate-600 transition-colors hover:bg-white hover:text-slate-900"
                  title="사진 변경"
                >
                  <Upload size={11} aria-hidden="true" />
                  <span>변경</span>
                </button>
                {onRemove && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemove();
                    }}
                    className="cursor-pointer rounded-md p-1 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
                    title="사진 삭제"
                    aria-label="사진 삭제"
                  >
                    <TrashIcon size={12} aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => canChange && inputRef.current?.click()}
          aria-disabled={!canChange}
          className={`group w-full max-w-[360px] h-36 sm:h-40 rounded-md border border-dashed flex flex-col items-center justify-center gap-2.5 transition-colors select-none border-slate-300 hover:border-slate-400 bg-white hover:bg-slate-50/60 ${
            canChange ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'
          }`}
        >
          <span className="flex flex-col items-center gap-2">
            <Camera size={26} strokeWidth={1.4} className="text-slate-400" aria-hidden="true" />
            <span
              className={`text-xs sm:text-sm text-slate-600 font-normal transition-colors ${
                canChange ? 'group-hover:text-slate-900 group-hover:underline' : ''
              }`}
            >
              {emptyMessage}
            </span>
          </span>
        </button>
      )}
    </div>
  );
}

interface PdfSlotProps {
  url: string | null;
  name: string | null;
  size?: string | null;
  canChange: boolean;
  /** 파일이 없을 때 줄에 보일 안내. */
  emptyMessage: string;
  onSelect: (file: File) => void;
  /** 없으면 삭제 버튼을 두지 않는다. */
  onRemove?: () => void;
  onPreview: () => void;
}

/** 멘멘 스터디 파일(PDF) 줄: 폴더 아이콘, 파일명, 초록 체크, 삭제(회색 아이콘). */
export function PdfSlot({
  url,
  name,
  size,
  canChange,
  emptyMessage,
  onSelect,
  onRemove,
  onPreview,
}: PdfSlotProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ''; // 같은 파일을 다시 골라도 change 이벤트가 나게 한다.
    if (!canChange || !file) {
      return;
    }
    let isValidPdf: boolean;
    try {
      isValidPdf = await hasPdfSignature(file);
    } catch {
      window.alert('PDF 파일을 읽지 못했습니다. 다시 선택해 주세요.');
      return;
    }
    if (!isValidPdf) {
      window.alert('PDF 파일만 첨부할 수 있습니다.');
      return;
    }
    if (file.size > MAX_PDF_SIZE_BYTES) {
      window.alert(`PDF는 ${MAX_PDF_SIZE_BYTES / (1024 * 1024)}MB 이하만 첨부할 수 있습니다.`);
      return;
    }
    onSelect(file);
  }

  return (
    <div className="w-full max-w-[360px]">
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        onChange={(e) => void handleChange(e)}
        disabled={!canChange}
        className="hidden"
        aria-label="PDF 파일 고르기"
      />
      {url ? (
        <div className="flex h-14 items-center gap-3 rounded-sm border border-slate-200 bg-white px-4 shadow-2xs">
          <Folder
            size={20}
            strokeWidth={1.3}
            className="shrink-0 text-slate-400"
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={onPreview}
            className="min-w-0 flex-1 cursor-pointer text-left text-sm text-slate-800 hover:underline"
            title={`미리보기${size ? ` (${size})` : ''}`}
          >
            <FadeOverflowText text={name ?? 'PDF 자료'} />
          </button>
          <Check
            size={20}
            strokeWidth={2.4}
            className="shrink-0 text-[#0f5132]"
            aria-label="업로드 완료"
          />
          {canChange && onRemove && (
            <button
              type="button"
              onClick={onRemove}
              className="shrink-0 cursor-pointer rounded p-0.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
              title="파일 삭제"
              aria-label="파일 삭제"
            >
              <TrashIcon size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => canChange && inputRef.current?.click()}
          aria-disabled={!canChange}
          className={`group flex w-full h-14 select-none items-center gap-3 rounded-sm border border-dashed border-slate-300 bg-white px-4 text-left transition-colors hover:border-slate-400 hover:bg-slate-50/60 ${
            canChange ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
          }`}
        >
          <Folder
            size={20}
            strokeWidth={1.3}
            className="shrink-0 text-slate-400"
            aria-hidden="true"
          />
          <span
            className={`min-w-0 flex-1 text-sm text-slate-500 transition-colors ${
              canChange ? 'group-hover:text-slate-900 group-hover:underline' : ''
            }`}
          >
            <FadeOverflowText text={emptyMessage} />
          </span>
        </button>
      )}
    </div>
  );
}

interface PhotoLightboxProps {
  url: string;
  caption: string;
  onClose: () => void;
}

/** 활동 사진 원본 크게 보기. 바탕이나 닫기를 누르면 닫는다. */
export function PhotoLightbox({ url, caption, onClose }: PhotoLightboxProps) {
  return (
    <DialogOverlay
      label="사진 크게 보기"
      onClose={onClose}
      closesOnBackdrop
      className="fixed inset-0 bg-black/90 z-60 flex flex-col items-center justify-center p-4 cursor-pointer"
    >
      <div
        className="relative max-w-4xl max-h-[85vh] flex flex-col items-center"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={url}
          alt="출석 인증 사진"
          className="max-w-full max-h-[80vh] rounded-md shadow-2xl object-contain border border-slate-300"
        />
        <div className="mt-3 flex items-center justify-between w-full text-xs text-slate-700">
          <span>{caption}</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded bg-white/20 hover:bg-white/30 text-white font-normal cursor-pointer"
          >
            닫기
          </button>
        </div>
      </div>
    </DialogOverlay>
  );
}
