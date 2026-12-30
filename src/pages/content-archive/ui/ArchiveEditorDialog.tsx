import { useEffect, useId, useRef, useState } from 'react';
import { Camera } from 'lucide-react';

import { createArchive, deleteArchive, updateArchive } from '@/entities/archive/api/archiveApi';
import type { ArchiveItem } from '@/entities/archive/model/types';
import { isResultUnknownError } from '@/shared/api/apiError';
import { alertApiError } from '@/shared/lib/alertApiError';
import { DISCARD_INPUT_MESSAGE } from '@/shared/lib/leaveGuard';
import { isoDateOf } from '@/shared/lib/date';
import { DatePickerField } from '@/shared/ui/DatePickerField';
import { Dialog } from '@/shared/ui/dialog/Dialog';
import { SelectDropdown } from '@/shared/ui/SelectDropdown';
import { FieldError } from '@/shared/ui/field/FieldError';
import { FormField } from '@/shared/ui/field/FormField';
import {
  EDIT_FIELD_LABEL,
  EDIT_SELECT_BUTTON,
  FIELD_INPUT,
  PILL_BTN,
  PILL_DANGER,
  PILL_OUTLINE,
} from '@/shared/ui/systemStyles';

import {
  ARCHIVE_TYPES,
  EMPTY_FORM,
  IMAGE_HINT,
  createRequestOf,
  formOf,
  imageFileError,
  isFormChanged,
  trackEditOptions,
  typingErrors,
  updateRequestOf,
  validateForm,
  type ArchiveForm,
  type ArchiveFormErrors,
  type ArchiveType,
} from '../model/archiveForm';

/** 저장할 때 틀린 칸이 여럿이면 위에서 아래 순서로 첫 칸에 포커스를 둔다. [오류 키, 칸 id의 끝 이름] */
const FOCUS_ORDER = [
  ['image', 'image'],
  ['title', 'title'],
  ['term', 'term'],
  ['track', 'track'],
  ['half', 'half'],
  ['contentDate', 'date'],
  ['link', 'link'],
] as const;

const inputClass = (error: string | undefined) =>
  `${FIELD_INPUT} ${error ? 'border-red-600!' : ''}`;

interface ArchiveEditorDialogProps {
  type: ArchiveType;
  /** 고칠 항목. null이면 새로 등록한다. */
  item: ArchiveItem | null;
  onClose: () => void;
  /** 저장·삭제가 끝났을 때. 알림 문구를 넘긴다. */
  onDone: (message: string) => void;
  /** 응답이 늦어 저장됐는지 모를 때. 창을 닫고 목록을 다시 불러 결과를 보게 한다. */
  onResultUnknown: () => void;
}

/** 아카이빙 항목 등록·수정 창. 열 때마다 새로 그려져 입력값이 항목마다 처음부터 시작한다. */
export function ArchiveEditorDialog({
  type,
  item,
  onClose,
  onDone,
  onResultUnknown,
}: ArchiveEditorDialogProps) {
  const config = ARCHIVE_TYPES[type];
  const isNew = item === null;
  const [initialForm] = useState<ArchiveForm>(() => (item ? formOf(item, type) : EMPTY_FORM));
  const [form, setForm] = useState<ArchiveForm>(initialForm);
  const [submitErrors, setSubmitErrors] = useState<ArchiveFormErrors>({});
  const [isSaving, setIsSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // 날짜 칸이 글자를 틀리게 받았을 때의 이유(끝까지 입력·없는 날짜). 저장할 때만 읽으므로 ref에 둔다.
  const dateTextError = useRef<string | null>(null);
  const idPrefix = useId();
  const today = isoDateOf(new Date());

  // 형식 오류는 치는 동안 바로, 빈 칸 오류는 저장할 때 보인다.
  const errors: ArchiveFormErrors = { ...submitErrors, ...typingErrors(form) };

  // 고른 파일의 미리보기 주소(blob:)는 다른 파일로 바꾸거나 창을 닫을 때 돌려준다.
  useEffect(() => {
    const url = form.imageUrl;
    return () => {
      if (url.startsWith('blob:')) URL.revokeObjectURL(url);
    };
  }, [form.imageUrl]);

  function change<K extends keyof ArchiveForm>(key: K, value: ArchiveForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setSubmitErrors((current) => ({ ...current, [key]: undefined }));
  }

  function handleClose() {
    // 저장 중에 닫고 다른 항목을 열면, 끝난 요청의 onDone이 새로 연 창을 닫아 버린다.
    if (isSaving) return;
    if (isFormChanged(form, initialForm) && !window.confirm(DISCARD_INPUT_MESSAGE)) {
      return;
    }
    onClose();
  }

  function handleImagePick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const error = imageFileError(file);
    if (error) {
      setSubmitErrors((current) => ({ ...current, image: error }));
      return;
    }
    setForm((current) => ({ ...current, image: file, imageUrl: URL.createObjectURL(file) }));
    setSubmitErrors((current) => ({ ...current, image: undefined }));
  }

  async function handleSave() {
    const found = validateForm(form, type, {
      isNew,
      today,
      initialHalf: initialForm.half,
      initialContentDate: initialForm.contentDate,
    });
    // 날짜 칸은 틀린 글자를 빈 값으로 넘기므로, 필수 문구 대신 틀린 이유를 보인다(수정 때 날짜를 안 채워도 되는 항목도 막는다).
    if (dateTextError.current) found.contentDate = dateTextError.current;
    setSubmitErrors(found);
    if (Object.values(found).some(Boolean)) {
      const firstInvalid = FOCUS_ORDER.find(([key]) => found[key]);
      if (firstInvalid) document.getElementById(id(firstInvalid[1]))?.focus();
      return;
    }
    setIsSaving(true);
    try {
      if (item) {
        const request = updateRequestOf(form, type, item);
        // 바꾼 것이 없으면 보낼 요청이 없다(백엔드는 빈 수정을 400으로 거절한다).
        if (!request && !form.image) {
          onClose();
          return;
        }
        await updateArchive(config.category, item.id, request, form.image);
      } else if (form.image) {
        await createArchive(config.category, createRequestOf(form, type), form.image);
      }
      onDone(`${config.label} 항목을 저장했습니다.`);
    } catch (error) {
      alertApiError(error);
      // 전송 뒤 결과를 알 수 없는 오류는 목록을 다시 불러와 반영 여부를 보이게 함
      if (isResultUnknownError(error)) {
        onResultUnknown();
        return;
      }
      setIsSaving(false);
    }
  }

  async function handleDelete() {
    if (
      !item ||
      !window.confirm(
        `이 ${config.label} 항목을 삭제할까요?\n등록한 이미지도 함께 지워지고, 되돌릴 수 없습니다.`,
      )
    )
      return;
    setIsSaving(true);
    try {
      await deleteArchive(config.category, item.id);
      onDone(`${config.label} 항목을 삭제했습니다.`);
    } catch (error) {
      alertApiError(error);
      // 전송 뒤 결과를 알 수 없는 오류는 목록을 다시 불러와 반영 여부를 보이게 함
      if (isResultUnknownError(error)) {
        onResultUnknown();
        return;
      }
      setIsSaving(false);
    }
  }

  const id = (name: string) => `${idPrefix}-${name}`;

  return (
    <>
      {/* 숨은 파일 입력칸은 팝업 밖에 둔다. 팝업 안에 있으면 팝업이 처음 포커스할 입력칸·Tab 순서에 잡힌다. */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp"
        onChange={handleImagePick}
        disabled={isSaving}
        className="hidden"
      />
      <Dialog
        title={isNew ? `새 ${config.label} 등록` : `${config.label} 수정`}
        onClose={handleClose}
        closeLabel="편집 창 닫기"
        width="xl"
        footer={
          <>
            {!isNew && (
              <button
                type="button"
                onClick={() => void handleDelete()}
                disabled={isSaving}
                className={`mr-auto ${PILL_DANGER}`}
              >
                삭제
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              disabled={isSaving}
              className={`${PILL_BTN} text-slate-600 hover:bg-slate-100 hover:text-slate-900`}
            >
              취소
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={isSaving}
              className={PILL_OUTLINE}
            >
              {isNew ? '등록' : '저장'}
            </button>
          </>
        }
      >
        {/* 저장 중에 고친 값은 저장되지 않으므로 편집 영역을 모두 잠근다. */}
        <fieldset
          disabled={isSaving}
          className="grid min-w-0 grid-cols-1 items-start gap-6 border-0 p-0 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]"
        >
          <div>
            {/* 오른쪽 칸 이름들과 같은 모양·같은 높이로 둔다. */}
            <span className={EDIT_FIELD_LABEL}>
              대표 이미지 <span className="font-bold text-slate-400">*</span>
            </span>
            {form.imageUrl ? (
              // 백엔드에 이미지만 지우는 요청이 없어 삭제는 두지 않고, 누르면 새 파일을 고른다.
              <button
                type="button"
                id={id('image')}
                onClick={() => fileInputRef.current?.click()}
                aria-label="대표 이미지 변경"
                aria-describedby={errors.image ? id('image-error') : undefined}
                className={`group relative block w-full cursor-pointer overflow-hidden rounded-md border bg-slate-100 ${errors.image ? 'border-red-600' : 'border-slate-200'}`}
              >
                <img
                  src={form.imageUrl}
                  alt="대표 이미지 미리보기"
                  className="aspect-video w-full object-cover"
                />
                <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-slate-900/50 text-sm font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                  <span>클릭하여 이미지 변경</span>
                  <span className="text-xs font-normal">{IMAGE_HINT}</span>
                </span>
              </button>
            ) : (
              <button
                type="button"
                id={id('image')}
                onClick={() => fileInputRef.current?.click()}
                aria-describedby={errors.image ? id('image-error') : undefined}
                className={`group flex aspect-video w-full cursor-pointer flex-col items-center justify-center gap-2.5 rounded-md border bg-slate-100 text-sm text-slate-600 transition-colors ${errors.image ? 'border-red-600' : 'border-slate-200 hover:border-slate-300'}`}
              >
                {/* 출결 입력 화면의 사진 등록 영역과 같은 모양. */}
                <Camera size={26} strokeWidth={1.4} aria-hidden="true" className="text-slate-400" />
                <span className="group-hover:text-slate-900 group-hover:underline">
                  이미지를 등록해 주세요
                </span>
                <span className="text-xs text-slate-500">{IMAGE_HINT}</span>
              </button>
            )}
            {errors.image && <FieldError id={id('image-error')} error={errors.image} />}
          </div>

          <div className="space-y-1 text-xs">
            <FormField
              label={config.titleLabel}
              isRequired
              inputId={id('title')}
              error={errors.title}
              errorId={id('title-error')}
            >
              <input
                id={id('title')}
                value={form.title}
                onChange={(event) => change('title', event.target.value)}
                placeholder={`${config.titleLabel} 입력`}
                aria-invalid={errors.title ? true : undefined}
                aria-describedby={errors.title ? id('title-error') : undefined}
                className={inputClass(errors.title)}
              />
            </FormField>

            {/* 칸을 순서대로 두 칸씩 채운다: 프로젝트는 팀명|기수, 부문|날짜, 나머지는 기수|부문, (활동사진만 반기)|날짜. */}
            <div className="grid grid-cols-2 gap-x-3 gap-y-1">
              {config.hasTeamName && (
                <FormField label="팀명" inputId={id('team')}>
                  <input
                    id={id('team')}
                    value={form.teamName}
                    onChange={(event) => change('teamName', event.target.value)}
                    placeholder="팀명 입력"
                    className={FIELD_INPUT}
                  />
                </FormField>
              )}
              <FormField
                label="기수"
                isRequired
                inputId={id('term')}
                error={errors.term}
                errorId={id('term-error')}
              >
                <input
                  id={id('term')}
                  // type="number"의 위아래 화살표를 없애려고 글자 입력칸을 쓴다.
                  type="text"
                  inputMode="numeric"
                  value={form.term}
                  placeholder="기수 입력 (7기 이전은 0)"
                  onChange={(event) => change('term', event.target.value)}
                  aria-invalid={errors.term ? true : undefined}
                  aria-describedby={errors.term ? id('term-error') : undefined}
                  className={inputClass(errors.term)}
                />
              </FormField>
              <FormField label="부문" isRequired error={errors.track} errorId={id('track-error')}>
                <SelectDropdown<ArchiveForm['track']>
                  id={id('track')}
                  isInvalid={Boolean(errors.track)}
                  errorId={id('track-error')}
                  ariaLabel="부문"
                  placeholder="부문 선택"
                  value={form.track}
                  options={trackEditOptions(type, form.term)}
                  onChange={(track) => change('track', track)}
                  disabled={isSaving}
                  buttonClassName={`${EDIT_SELECT_BUTTON} ${form.track ? 'text-slate-900!' : 'text-slate-500!'} ${errors.track ? 'border-red-600!' : ''}`}
                />
              </FormField>
              {/* half는 등록에 필수다. 응답에는 없어서 수정 창 값은 이미지 주소의 반기 폴더(예: 26-2)에서 읽는다. */}
              {config.hasHalf && (
                <FormField
                  label="활동 반기"
                  isRequired={isNew}
                  inputId={id('half')}
                  error={errors.half}
                  errorId={id('half-error')}
                >
                  <input
                    id={id('half')}
                    value={form.half}
                    onChange={(event) => change('half', event.target.value)}
                    placeholder="연도-반기 입력"
                    aria-invalid={errors.half ? true : undefined}
                    aria-describedby={errors.half ? id('half-error') : undefined}
                    className={inputClass(errors.half)}
                  />
                </FormField>
              )}
              <FormField
                label="날짜"
                isRequired
                error={errors.contentDate}
                errorId={id('date-error')}
              >
                <DatePickerField
                  id={id('date')}
                  ariaLabel="날짜"
                  value={form.contentDate}
                  onChange={(contentDate) => change('contentDate', contentDate)}
                  onValidityChange={(_isValid, error) => {
                    dateTextError.current = error;
                  }}
                  max={today}
                  errorId={errors.contentDate ? id('date-error') : undefined}
                />
              </FormField>
            </div>

            <FormField
              label="링크"
              inputId={id('link')}
              error={errors.link}
              errorId={id('link-error')}
            >
              <input
                id={id('link')}
                value={form.link}
                onChange={(event) => change('link', event.target.value)}
                placeholder="https://로 시작하는 주소 입력"
                aria-invalid={errors.link ? true : undefined}
                aria-describedby={errors.link ? id('link-error') : undefined}
                className={inputClass(errors.link)}
              />
            </FormField>
          </div>
        </fieldset>
      </Dialog>
    </>
  );
}
