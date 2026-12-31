import { useEffect, useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { flushSync } from 'react-dom';

import { SEMESTER_NAME_FORMAT_ERROR, SEMESTER_NAME_PATTERN } from '../model/scheduleForm';

interface SemesterNameTitleProps {
  /** 보일 이름(저장하지 않은 새 이름이 있으면 그 이름). */
  name: string;
  /** 저장하지 않은 새 이름이 있다. 그동안은 칸 밖을 눌러도 밑줄 칸으로 두어 아직 저장 전임을 보인다. */
  isChanged: boolean;
  /** 다른 요청을 보내는 중이면 고치지 못하게 막는다(R7-8). */
  isDisabled: boolean;
  /** 입력할 때마다 새 이름을 넘긴다. 저장은 탭 줄의 저장 버튼이 한다. */
  onChange: (name: string) => void;
  /**
   * 제목을 누르면 고치기 전에 부른다. false면 고치지 않는다(다른 탭에서 설정 탭으로 옮기기를 취소함).
   * Promise를 돌려주면 끝날 때까지 기다렸다가 고치는 칸을 연다(확인 창을 닫은 뒤 열기).
   */
  onStartEdit: () => boolean | Promise<boolean>;
}

const NAME_ERROR_ID = 'semester-name-title-error';

/**
 * 반기 패널 제목. 진행 예정 반기는 제목을 눌러 이름을 고친다.
 * 글자를 고치는 즉시 설정 초안에 들어가 탭 줄에 저장 버튼이 뜬다. 이름을 바꿨으면 Enter나 칸 밖을 눌러도
 * 저장하거나 취소할 때까지 밑줄 칸으로 남고(연필이 다시 보이면 저장된 것처럼 보이므로), 바꾸지 않았으면 제목으로 돌아간다.
 * Esc는 고치기 전 이름으로 되돌린다. 형식이 틀리면 오류를 보인다.
 */
export function SemesterNameTitle({
  name,
  isChanged,
  isDisabled,
  onChange,
  onStartEdit,
}: SemesterNameTitleProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 칸에 포커스가 있는지. 없으면 브라우저 커서가 사라지므로 멈춘 커서를 대신 그린다.
  const [isFocused, setIsFocused] = useState(false);
  // 고치기 전 이름. Esc를 누르면 이 이름으로 되돌린다.
  const startNameRef = useRef(name);
  const inputRef = useRef<HTMLInputElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // 칸 밖에서 저장하거나 취소해 이름이 저장된 값과 같아지면 칸을 닫고 오류도 지운다. 입력하다 같아진 것이면 계속 고친다.
  const [wasChanged, setWasChanged] = useState(isChanged);
  if (wasChanged !== isChanged) {
    setWasChanged(isChanged);
    if (!isChanged && !isFocused) {
      setIsEditing(false);
      setError(null);
    }
  }
  // 제목을 눌러 고치는 칸을 열면 글자 끝에 커서를 둔다. 남아 있던 밑줄 칸을 직접 눌렀으면 누른 자리를 그대로 둔다.
  useEffect(() => {
    const input = inputRef.current;
    if (!isEditing || !input || document.activeElement === input) return;
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }, [isEditing]);

  const close = () => {
    setIsEditing(false);
    setError(null);
  };

  const commit = () => {
    if (!SEMESTER_NAME_PATTERN.test(name)) {
      setError(SEMESTER_NAME_FORMAT_ERROR);
      return;
    }
    close();
  };

  /** 키보드로 편집을 마친다. 칸이 제목 버튼으로 바뀌면 포커스를 그 버튼으로 옮기고, 칸이 남으면 이어서 고친다. */
  const finishByKey = (finish: () => void) => {
    flushSync(finish);
    if (buttonRef.current) buttonRef.current.focus();
    else setIsEditing(true);
  };

  if (!isEditing && !isChanged) {
    return (
      <button
        ref={buttonRef}
        type="button"
        disabled={isDisabled}
        onClick={() => {
          void Promise.resolve(onStartEdit()).then((isStarted) => {
            if (!isStarted) return;
            startNameRef.current = name;
            setIsEditing(true);
          });
        }}
        title="반기 이름 바꾸기"
        aria-label={`반기 이름 ${name} 바꾸기`}
        // 제목(h3)의 글자 크기·굵기를 그대로 쓴다. 제목 줄은 넘치는 부분을 자르므로(truncate) 바깥 여백·바탕을 두지 않는다.
        className="group inline-flex cursor-pointer items-center gap-2 [font:inherit] disabled:cursor-not-allowed"
      >
        {name}
        <Pencil
          size={16}
          aria-hidden="true"
          className="text-slate-300 transition-colors group-hover:text-slate-500"
        />
      </button>
    );
  }

  return (
    // 오류 문구는 밑줄 바로 아래에 둔다. 문구가 뜬 동안 제목 줄이 그만큼 길어진다.
    <span className="inline-flex flex-col items-start gap-1">
      {/* 칸 밖을 눌러 포커스가 없어도 저장 전이면 글자 끝에 깜빡이지 않는 커서를 남겨 아직 고치는 중임을 보인다. */}
      <span className="relative inline-flex">
        <input
          ref={inputRef}
          value={name}
          // field-sizing을 모르는 브라우저는 글자 수만큼 폭을 잡는다.
          size={Math.max(name.length, 2)}
          onChange={(event) => {
            onChange(event.target.value.trim());
            setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              // 포커스를 받은 제목 버튼이 같은 Enter로 눌려 칸이 다시 열리지 않게 한다.
              event.preventDefault();
              finishByKey(commit);
            }
            if (event.key === 'Escape') {
              finishByKey(() => {
                onChange(startNameRef.current);
                close();
              });
            }
          }}
          // 남아 있던 밑줄 칸을 다시 누르면 그때부터 고치는 중으로 본다(Esc는 이때 이름으로 되돌린다).
          onFocus={() => {
            setIsFocused(true);
            if (isEditing) return;
            startNameRef.current = name;
            setIsEditing(true);
          }}
          onBlur={() => {
            setIsFocused(false);
            commit();
          }}
          aria-label="반기 이름"
          aria-invalid={error !== null}
          aria-describedby={error ? NAME_ERROR_ID : undefined}
          maxLength={5}
          disabled={isDisabled}
          // 상자 없이 제목 글자 아래 밑줄만 둔다. 폭은 입력한 글자만큼만 잡아 밑줄이 글자 끝에서 멈춘다.
          className={`min-w-[2ch] rounded-none field-sizing-content border-0 border-b bg-transparent p-0 pr-1 [font:inherit] outline-none transition-colors ${
            error ? 'border-red-600' : 'border-slate-300 focus:border-slate-500'
          }`}
        />
        {/* 칸 오른쪽 여백(pr-1)만큼 안쪽, 곧 글자 끝에 브라우저 커서처럼 1px 선을 둔다. */}
        {!isFocused && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1 bottom-1 right-1 w-px bg-current"
          />
        )}
      </span>
      {error && (
        <span
          id={NAME_ERROR_ID}
          role="alert"
          className="text-xs font-normal tracking-normal text-red-600"
        >
          {error}
        </span>
      )}
    </span>
  );
}
