import { PILL_BTN, PILL_DANGER, PILL_OUTLINE } from '@/shared/ui/systemStyles';

interface EditDialogFooterProps {
  /** 저장 중이면 모든 버튼을 막고 저장 버튼 글자를 '저장 중…'으로 바꾼다(R7-8). */
  isSaving: boolean;
  /** 새로 만드는 창이면 true. 저장 버튼 글자가 '등록'이 되고, 빈 칸 오류를 보여 줄 수 있게 늘 누를 수 있다. */
  isNew?: boolean;
  /** 열 때 값에서 바뀐 것이 있으면 true. 수정 창은 false인 동안 저장 버튼을 막는다. */
  isChanged?: boolean;
  /** 권한이 없어 저장할 수 없으면 true. 이유는 창 본문에 적는다(R11-2). */
  isSaveBlocked?: boolean;
  /** 권한이 없어 삭제할 수 없으면 true. 이유는 창 본문에 적는다(R11-2). */
  isDeleteBlocked?: boolean;
  /** 저장 버튼 글자를 바꿀 때만 넘긴다. 예: '승인'. */
  saveLabel?: string;
  onCancel: () => void;
  onSave: () => void;
  /** 있으면 바닥 왼쪽에 빨간 "삭제"를 둔다. */
  onDelete?: () => void;
}

/**
 * 등록·수정 창의 바닥글 버튼(삭제 · 취소 · 저장). 공용 팝업 틀(Dialog)의 footer에 넘긴다.
 * 콘텐츠 관리 편집 창(ArchiveEditorDialog)과 같은 알약 버튼 모양이다.
 */
export function EditDialogFooter({
  isSaving,
  isNew = false,
  isChanged = true,
  isSaveBlocked = false,
  isDeleteBlocked = false,
  saveLabel,
  onCancel,
  onSave,
  onDelete,
}: EditDialogFooterProps) {
  return (
    <>
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          disabled={isSaving || isDeleteBlocked}
          className={`mr-auto ${PILL_DANGER}`}
        >
          삭제
        </button>
      )}
      <button
        type="button"
        onClick={onCancel}
        disabled={isSaving}
        className={`${PILL_BTN} text-slate-600 hover:bg-slate-100 hover:text-slate-900`}
      >
        취소
      </button>
      <button
        type="button"
        onClick={onSave}
        disabled={isSaving || isSaveBlocked || (!isNew && !isChanged)}
        className={PILL_OUTLINE}
      >
        {isSaving ? '저장 중…' : (saveLabel ?? (isNew ? '등록' : '저장'))}
      </button>
    </>
  );
}
