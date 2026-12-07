import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Menu } from 'lucide-react';

import type { UserRole } from '@/entities/user/model/types';
import boazLogo from '@/shared/assets/boaz-logo.png';
import type { ActivePage } from '@/shared/config/activePage';

import { navigationForRole } from '../model/navigation';

/** 접힌 사이드바에서 ☰나 왼쪽 가장자리에 마우스가 머문 뒤 떠 있는 메뉴를 여는 시간, 벗어난 뒤 닫는 시간(서류 평가 앱과 같음). */
const PEEK_OPEN_DELAY_MS = 300;
const PEEK_CLOSE_DELAY_MS = 200;

/** 사이드바 메뉴와 서류 평가 앱 사이드바의 Tab 위치 표시. 전역 규칙(안쪽 선)보다 앞서도록 ring에 !를 붙인다. */
const SIDEBAR_FOCUS =
  'focus-visible:bg-slate-100/70 focus-visible:ring-1! focus-visible:ring-slate-400';

const getSectionIdFromPage = (page?: string): string => {
  if (!page || typeof page !== 'string') return 'recruiting';
  if (page.startsWith('content')) return 'content';
  if (page.startsWith('recruiting')) return 'recruiting';
  if (page.startsWith('evaluation')) return 'evaluation';
  if (page.startsWith('att-')) return 'attendance';
  if (page.startsWith('system')) return 'system';
  return 'recruiting';
};

interface SidebarProps {
  activePage: ActivePage;
  onChange: (p: ActivePage) => void;
  open: boolean;
  onToggle: () => void;
  currentRole: UserRole;
}

/**
 * 왼쪽 사이드바. 모양은 서류 평가 앱과 같고(폭 210px 고정, 현재 메뉴 왼쪽 표시선), 메뉴만 관리자 콘솔의 3단계(섹션 → 그룹 → 화면)다.
 * 접으면 바로 사라지고(모션 없음, docs/05-design-system.md E5) 왼쪽 위 ☰나 왼쪽 가장자리에 마우스를 올리면 메뉴가 떠서 나온다.
 */
export function Sidebar({ activePage, onChange, open, onToggle, currentRole }: SidebarProps) {
  const [expandedSection, setExpandedSection] = useState<string>(() =>
    getSectionIdFromPage(activePage),
  );

  useEffect(() => {
    setExpandedSection(getSectionIdFromPage(activePage));
  }, [activePage]);

  useEffect(() => {
    if (currentRole === 'HOST') {
      setExpandedSection('attendance');
    } else if (currentRole === 'CONTENT_ADMIN') {
      setExpandedSection('content');
    }
  }, [currentRole]);

  const [isPeeking, setIsPeeking] = useState(false);
  const peekTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showPeek = () => {
    if (peekTimerRef.current) clearTimeout(peekTimerRef.current);
    if (isPeeking) return;
    peekTimerRef.current = setTimeout(() => setIsPeeking(true), PEEK_OPEN_DELAY_MS);
  };
  // 떠 있는 메뉴 안에 키보드 포커스가 있으면 마우스가 벗어나도 닫지 않는다. 키보드가 밖으로 나갈 때는 onBlur가 닫는다.
  const peekPanelRef = useRef<HTMLDivElement>(null);
  const hidePeek = () => {
    if (peekTimerRef.current) clearTimeout(peekTimerRef.current);
    peekTimerRef.current = setTimeout(() => {
      if (peekPanelRef.current?.querySelector(':focus-visible')) return;
      setIsPeeking(false);
    }, PEEK_CLOSE_DELAY_MS);
  };
  useEffect(
    () => () => {
      if (peekTimerRef.current) clearTimeout(peekTimerRef.current);
    },
    [],
  );
  // 다시 펼치면 떠 있는 메뉴 상태를 지운다.
  useEffect(() => {
    if (!open) return;
    // 펼치면 떠 있는 메뉴를 닫고, 아직 실행되지 않은 열기 타이머도 지운다(펼친 뒤 타이머가 돌아 다시 접을 때 메뉴가 저절로 뜨지 않게).
    if (peekTimerRef.current) clearTimeout(peekTimerRef.current);
    setIsPeeking(false);
  }, [open]);

  // 로고(접기)나 ☰(펴기)로 여닫으면 그 버튼이 사라지므로, 맞은편 버튼으로 포커스를 옮겨 Enter를 이어 눌러도 계속 여닫게 한다(서류 평가 앱과 같음).
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const openButtonRef = useRef<HTMLButtonElement>(null);
  const shouldMoveToggleFocusRef = useRef(false);
  // 포커스를 옮기는 동안에는 ☰에 포커스가 와도 떠 있는 메뉴를 열지 않는다.
  const isMovingToggleFocusRef = useRef(false);
  const toggleFromButton = () => {
    shouldMoveToggleFocusRef.current = true;
    onToggle();
  };
  useEffect(() => {
    if (!shouldMoveToggleFocusRef.current) return;
    shouldMoveToggleFocusRef.current = false;
    isMovingToggleFocusRef.current = true;
    (open ? closeButtonRef : openButtonRef).current?.focus();
    isMovingToggleFocusRef.current = false;
  }, [open]);

  const toggleSection = (sectionId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setExpandedSection((prev) => (prev === sectionId ? '' : sectionId));
  };

  const filteredNav = navigationForRole(currentRole);

  const renderNav = () => (
    <nav aria-label="관리자 메뉴" className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
      {filteredNav.map((section) => {
        const Icon = section.icon;
        const isExpanded = expandedSection === section.id;
        const isSelected = Boolean(
          activePage &&
          (activePage.startsWith(section.id) ||
            (section.id === 'attendance' && activePage.startsWith('att-'))),
        );

        return (
          <div key={section.id} className="space-y-1">
            {/* 섹션 줄(관리자 콘솔에만 있는 맨 위 단계). 누르면 펼치고 그 섹션의 첫 화면으로 간다. */}
            <div
              onClick={() => {
                toggleSection(section.id);
                if (section.id === 'recruiting') {
                  onChange('recruiting-posts');
                } else if (section.id === 'evaluation') {
                  onChange('evaluation-applicants');
                } else if (section.id === 'attendance') {
                  onChange(currentRole === 'HOST' ? 'att-input-study' : 'att-session');
                } else if (section.id === 'content') {
                  onChange('content-archive');
                } else if (section.id === 'system') {
                  onChange('system-members');
                }
              }}
              className={`group flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-left transition-all select-none ${
                isSelected
                  ? 'font-semibold text-slate-900'
                  : 'font-semibold text-slate-700 hover:bg-slate-100/70 hover:text-slate-900'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <Icon
                  size={15}
                  strokeWidth={isSelected ? 2.2 : 1.8}
                  className={`shrink-0 transition-colors ${
                    isSelected ? 'text-slate-700' : 'text-slate-500 group-hover:text-slate-700'
                  }`}
                />
                <span className="truncate text-sm tracking-tight">{section.label}</span>
              </div>
              <button
                type="button"
                onClick={(e) => toggleSection(section.id, e)}
                className={`-mr-1 cursor-pointer rounded-sm p-1 text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-700 ${SIDEBAR_FOCUS}`}
                aria-label={`${section.label} ${isExpanded ? '접기' : '펼치기'}`}
                aria-expanded={isExpanded}
              >
                {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              </button>
            </div>

            {isExpanded && (
              <div className="ml-2 space-y-2 border-l border-slate-100 py-1 pl-2">
                {section.groups.map((grp, gIdx) => (
                  <div key={gIdx} className="space-y-1">
                    {grp.title && (
                      <p className="px-2 pt-1 text-xs font-semibold tracking-tight text-slate-500 select-none">
                        {grp.title}
                      </p>
                    )}
                    {/* 페이지는 그룹 제목보다 한 단계 안쪽에 두어, 제목 아래에 딸린 메뉴로 읽히게 한다. */}
                    <div className={`space-y-1 ${grp.title ? 'pl-3' : ''}`}>
                      {grp.pages.map((page) => {
                        const isActive = activePage === page.id;
                        return (
                          <button
                            key={page.id}
                            type="button"
                            aria-current={isActive ? 'page' : undefined}
                            onClick={() => {
                              onChange(page.id as ActivePage);
                            }}
                            // 현재 메뉴는 배경과 함께 왼쪽 표시선을 둔다(서류 평가 앱과 같음).
                            className={`relative flex w-full cursor-pointer items-center rounded-lg px-3 py-2 text-left text-sm transition-all ${SIDEBAR_FOCUS} ${
                              isActive
                                ? 'bg-slate-100 font-semibold text-slate-900 before:absolute before:top-1.5 before:bottom-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-slate-700'
                                : 'font-normal text-slate-600 hover:bg-slate-100/70 hover:text-slate-900'
                            }`}
                          >
                            <span className="truncate">{page.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );

  if (open) {
    return (
      <aside className="z-20 flex h-full w-60 shrink-0 flex-col border-r border-slate-200/40 bg-white shadow-[0_0_15px_rgba(0,0,0,0.02)] select-none">
        <div className="flex h-14 shrink-0 items-center border-b border-slate-100 px-4">
          {/* 로고와 이름. 누르면 접힌다(Ctrl/Cmd+\ 와 같다). */}
          <button
            ref={closeButtonRef}
            type="button"
            onClick={toggleFromButton}
            aria-label="사이드바 접기"
            className={`group flex cursor-pointer items-center gap-2 rounded-sm ${SIDEBAR_FOCUS}`}
          >
            <img
              src={boazLogo}
              alt=""
              width={28}
              height={28}
              className="size-7 rounded-full border border-slate-100/80 object-contain shadow-2xs transition-colors group-hover:border-slate-300"
            />
            <span className="text-sm font-semibold whitespace-nowrap text-sky-950">
              bigdata BOAZ
            </span>
          </button>
        </div>
        {renderNav()}
      </aside>
    );
  }

  return (
    // ☰와 떠 있는 메뉴를 본문보다 앞에 두어 Tab이 ☰ → 메뉴 → 본문 순서로 간다. 키보드로 ☰에 오면 메뉴를 띄운다.
    <div
      className="contents"
      onFocus={(event) => {
        if (isMovingToggleFocusRef.current || !event.target.matches(':focus-visible')) return;
        if (peekTimerRef.current) clearTimeout(peekTimerRef.current);
        setIsPeeking(true);
      }}
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget)) return;
        // 마우스로 메뉴 안의 포커스 안 받는 칸(맨 위 카테고리 줄 등)을 누르면 포커스가 body로 빠진다. 커서가 메뉴 위에 있으면 닫지 않는다.
        if (peekPanelRef.current?.matches(':hover')) return;
        setIsPeeking(false);
      }}
    >
      <div className="fixed top-3.5 left-4 z-50" onMouseEnter={showPeek} onMouseLeave={hidePeek}>
        <button
          ref={openButtonRef}
          type="button"
          onClick={toggleFromButton}
          aria-label="사이드바 열기"
          className={`flex cursor-pointer rounded-sm p-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900 ${SIDEBAR_FOCUS}`}
        >
          <Menu size={20} aria-hidden="true" />
        </button>
      </div>
      {/* 왼쪽 가장자리 좁은 띠. 마우스를 대면 메뉴가 떠서 나온다. */}
      <div
        aria-hidden="true"
        className="fixed top-14 bottom-0 left-0 z-30 w-3"
        onMouseEnter={showPeek}
        onMouseLeave={hidePeek}
      />
      {/* 떠 있는 메뉴와 그 둘레의 보이지 않는 여유 영역(왼쪽·오른쪽 16px·위아래 틈). 커서가 메뉴 가장자리를 조금 넘어도 닫히지 않는다. */}
      <div
        ref={peekPanelRef}
        inert={!isPeeking}
        aria-hidden={!isPeeking}
        onMouseEnter={showPeek}
        onMouseLeave={(event) => {
          // 여유 영역의 오른쪽(본문 쪽)으로 나가면 바로 닫아, 메뉴에 가려졌던 본문의 탭·버튼을 곧바로 누를 수 있게 한다.
          // 위쪽(☰로 돌아감)으로 나갈 때만 잠깐 기다린다.
          const rect = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX >= rect.right - 1 &&
            !peekPanelRef.current?.querySelector(':focus-visible')
          ) {
            if (peekTimerRef.current) clearTimeout(peekTimerRef.current);
            setIsPeeking(false);
            return;
          }
          hidePeek();
        }}
        className="fixed top-12 bottom-0 left-0 z-40 flex pt-4 pr-4 pb-4 pl-2"
      >
        <div
          className={`flex w-60 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-[0_12px_32px_-12px_rgba(15,23,42,0.25)] transition-[translate,opacity] duration-200 ease-out select-none motion-reduce:transition-none ${
            isPeeking ? 'translate-x-0 opacity-100' : '-translate-x-[calc(100%+16px)] opacity-0'
          }`}
        >
          {/* 메뉴를 눌러도 떠 있는 채 두고, 커서가 여유 영역을 벗어날 때 닫는다. */}
          {renderNav()}
        </div>
      </div>
    </div>
  );
}
