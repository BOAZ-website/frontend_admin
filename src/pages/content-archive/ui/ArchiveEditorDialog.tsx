import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Camera } from 'lucide-react';

import { createArchive, deleteArchive, updateArchive } from '@/entities/archive/api/archiveApi';
import type { ArchiveItem } from '@/entities/archive/model/types';
import { ApiError } from '@/shared/api/client';
import { alertApiError } from '@/shared/lib/alertApiError';
import { isoDateOf } from '@/shared/lib/date';
import { DatePickerField } from '@/shared/ui/DatePickerField';
import { Dialog } from '@/shared/ui/dialog/Dialog';
import { SelectDropdown } from '@/shared/ui/SelectDropdown';
import { FIELD_INPUT, FIELD_LABEL } from '@/shared/ui/systemStyles';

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

/** 바닥글 버튼 공통 모양. 생성 버튼(CreateButton)과 같은 알약·글자 굵기다. 저장은 생성 버튼과 같은 흰 바탕·slate-300 테두리, 취소는 글자만, 삭제는 빨간 글자다. */
const PILL_BTN =
  'inline-flex h-9 cursor-pointer items-center rounded-full px-3.5 text-xs font-normal transition-colors disabled:cursor-not-allowed disabled:opacity-40';

/** 이 수정 창만 칸 이름을 입력칸 글자와 같은 14px로 둔다(공용 FIELD_LABEL은 12px). */
const EDIT_LABEL = `${FIELD_LABEL} text-sm!`;
/** 칸 아래 오류 문구. 문구가 없어도 한 줄 높이를 잡아 둬서, 오류가 뜰 때 아래 칸이 밀리지 않는다. */
const FIELD_ERROR = 'mt-1 min-h-[1lh] text-xs text-red-600';
const inputClass = (error: string | undefined) =>
  `${FIELD_INPUT} ${error ? 'border-red-600!' : ''}`;

interface FieldProps {
  label: string;
  isRequired?: boolean;
  /** 입력칸 id. 없으면(드롭다운 등) 칸 이름을 label 대신 span으로 둔다. */
  inputId?: string;
  error?: string;
  errorId?: string;
  children: ReactNode;
}

/** 칸 이름 + 입력칸 + 칸 아래 오류 한 줄. */
function Field({ label, isRequired, inputId, error, errorId, children }: FieldProps) {
  const Label = inputId ? 'label' : 'span';
  return (
    <div>
      <Label htmlFor={inputId} className={EDIT_LABEL}>
        {label} {isRequired && <span className="font-bold text-slate-400">*</span>}
      </Label>
      {children}
      <p id={errorId} className={FIELD_ERROR}>
        {error}
      </p>
    </div>
  );
}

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
    if (isFormChanged(form, initialForm) && !window.confirm('변경사항을 저장하지 않고 닫을까요?')) {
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
    setSubmitErrors(found);
    if (Object.keys(found).length > 0) return;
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
      onDone(`${config.label}가 저장되었습니다.`);
    } catch (error) {
      alertApiError(error);
      if (error instanceof ApiError && error.code === 'TIMEOUT') {
        onResultUnknown();
        return;
      }
      setIsSaving(false);
    }
  }

  async function handleDelete() {
    if (!item || !window.confirm(`정말 이 ${config.label}를 삭제하시겠습니까?`)) return;
    setIsSaving(true);
    try {
      await deleteArchive(config.category, item.id);
      onDone(`${config.label}가 삭제되었습니다.`);
    } catch (error) {
      alertApiError(error);
      if (error instanceof ApiError && error.code === 'TIMEOUT') {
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
                className={`mr-auto ${PILL_BTN} text-red-600 hover:bg-red-50`}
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
              className={`${PILL_BTN} border border-slate-300 bg-white text-slate-900 hover:border-slate-400 hover:bg-slate-50`}
            >
              {isNew ? '등록' : '저장'}
            </button>
          </>
        }
      >
        <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          <div>
            {/* 오른쪽 칸 이름들과 같은 모양·같은 높이로 둔다. */}
            <span className={EDIT_LABEL}>
              대표 이미지 <span className="font-bold text-slate-400">*</span>
            </span>
            {form.imageUrl ? (
              // 백엔드에 이미지만 지우는 요청이 없어 삭제는 두지 않고, 누르면 새 파일을 고른다.
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="대표 이미지 변경"
                className="group relative block w-full cursor-pointer overflow-hidden rounded-md border border-slate-200 bg-slate-100"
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
                onClick={() => fileInputRef.current?.click()}
                className="group flex aspect-video w-full cursor-pointer flex-col items-center justify-center gap-2.5 rounded-md border border-slate-200 bg-slate-100 text-sm text-slate-600 transition-colors hover:border-slate-300"
              >
                {/* 출결 입력 화면의 사진 등록 영역과 같은 모양. */}
                <Camera size={26} strokeWidth={1.4} aria-hidden="true" className="text-slate-400" />
                <span className="group-hover:text-slate-900 group-hover:underline">
                  이미지를 등록해 주세요
                </span>
                <span className="text-xs text-slate-500">{IMAGE_HINT}</span>
              </button>
            )}
            {errors.image && (
              <p role="alert" className="mt-1 text-xs text-red-600">
                {errors.image}
              </p>
            )}
          </div>

          <div className="space-y-1 text-xs">
            <Field label={config.titleLabel} isRequired inputId={id('title')} error={errors.title}>
              <input
                id={id('title')}
                value={form.title}
                onChange={(event) => change('title', event.target.value)}
                placeholder={`${config.titleLabel} 입력`}
                aria-invalid={errors.title ? true : undefined}
                className={inputClass(errors.title)}
              />
            </Field>

            {/* 칸을 순서대로 두 칸씩 채운다: 프로젝트는 팀명|기수, 부문|날짜, 나머지는 기수|부문, (활동사진만 반기)|날짜. */}
            <div className="grid grid-cols-2 gap-x-3 gap-y-1">
              {config.hasTeamName && (
                <Field label="팀명" inputId={id('team')}>
                  <input
                    id={id('team')}
                    value={form.teamName}
                    onChange={(event) => change('teamName', event.target.value)}
                    placeholder="팀명 입력"
                    className={FIELD_INPUT}
                  />
                </Field>
              )}
              <Field label="기수" isRequired inputId={id('term')} error={errors.term}>
                <input
                  id={id('term')}
                  // type="number"의 위아래 화살표를 없애려고 글자 입력칸을 쓴다.
                  type="text"
                  inputMode="numeric"
                  value={form.term}
                  placeholder="기수 입력 (7기 이전은 0)"
                  onChange={(event) => change('term', event.target.value)}
                  aria-invalid={errors.term ? true : undefined}
                  className={inputClass(errors.term)}
                />
              </Field>
              <Field label="부문" isRequired error={errors.track}>
                <SelectDropdown<ArchiveForm['track']>
                  ariaLabel="부문"
                  placeholder="부문 선택"
                  value={form.track}
                  options={trackEditOptions(type, form.term)}
                  onChange={(track) => change('track', track)}
                  buttonClassName={`h-10 w-full text-left text-sm! font-normal! ${form.track ? 'text-slate-900!' : 'text-slate-500!'} ${errors.track ? 'border-red-600!' : ''}`}
                />
              </Field>
              {/* half는 등록에 필수다. 응답에는 없어서 수정 창 값은 이미지 주소의 반기 폴더(예: 26-2)에서 읽는다. */}
              {config.hasHalf && (
                <Field
                  label="활동 반기"
                  isRequired={isNew}
                  inputId={id('half')}
                  error={errors.half}
                >
                  <input
                    id={id('half')}
                    value={form.half}
                    onChange={(event) => change('half', event.target.value)}
                    placeholder="연도-반기 입력"
                    aria-invalid={errors.half ? true : undefined}
                    className={inputClass(errors.half)}
                  />
                </Field>
              )}
              <Field label="날짜" isRequired error={errors.contentDate} errorId={id('date-error')}>
                <DatePickerField
                  ariaLabel="날짜"
                  value={form.contentDate}
                  onChange={(contentDate) => change('contentDate', contentDate)}
                  max={today}
                  errorId={errors.contentDate ? id('date-error') : undefined}
                />
              </Field>
            </div>

            <Field label="링크" inputId={id('link')} error={errors.link}>
              <input
                id={id('link')}
                value={form.link}
                onChange={(event) => change('link', event.target.value)}
                placeholder="https://로 시작하는 주소 입력"
                aria-invalid={errors.link ? true : undefined}
                className={inputClass(errors.link)}
              />
            </Field>
          </div>
        </div>
      </Dialog>
    </>
  );
}
