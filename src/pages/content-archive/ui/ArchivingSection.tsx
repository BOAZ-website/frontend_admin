import { resolveImageUrl } from '@/shared/lib/imagePath';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  ZoomIn,
} from 'lucide-react';

import { useDialogKeyboard } from '@/shared/lib/useDialogKeyboard';
import { CreateButton } from '@/shared/ui/CreateButton';
import { Dialog } from '@/shared/ui/dialog/Dialog';
import { DIALOG_CANCEL_BTN, DIALOG_PRIMARY_BTN } from '@/shared/ui/dialog/dialogStyles';
import { FilterDropdown } from '@/shared/ui/FilterDropdown';
import { SelectDropdown } from '@/shared/ui/SelectDropdown';
import {
  FIELD_INPUT,
  FIELD_LABEL,
  ICON_BTN,
  ROW_CLASS,
  TABLE_BOX,
  TD_CLASS,
  TH_CLASS,
  FIELD_TEXT_BTN,
} from '@/shared/ui/systemStyles';
import { UnderlineTabs } from '@/shared/ui/tabs/UnderlineTabs';

export type ArchiveType = 'project' | 'blog' | 'photo';
export type TrackType = 'ALL' | 'ANALYSIS' | 'ENGINEERING' | 'VISUALIZATION';

// 백엔드 ArchiveCreateRequest / ArchiveUpdateRequest 스펙 완벽 일치
export interface ArchiveItem {
  id: string;
  type: ArchiveType;
  title: string;
  teamName?: string; // 백엔드 DTO: teamName (선택)
  term: number; // 백엔드 DTO: term (필수)
  track: TrackType; // 백엔드 DTO: track (필수)
  contentDate: string; // 백엔드 DTO: contentDate (LocalDate yyyy-MM-dd, 필수)
  half?: string; // 백엔드 DTO: half (선택)
  links: Record<string, string>; // 백엔드 DTO: links (JSON String, 필수)
  imageUrl?: string; // 서버 S3 업로드 URL
  imageFile?: File | null; // multipart/form-data 전송용 파일 객체
  visible: boolean;
}

/** 예시 항목이 함께 쓰는 사진(public/images). 출결 증빙 예시와 같은 파일이다. */
const SAMPLE_IMAGE = resolveImageUrl({ path: 'images/study/sample-study-photo.jpg' });

const INITIAL_ARCHIVE_DATA: ArchiveItem[] = [
  {
    id: 'p1',
    type: 'project',
    title: '배달앱 리뷰 텍스트로 매장 이탈 예측',
    teamName: '리뷰읽는사람들',
    term: 21,
    contentDate: '2026-07-28',
    track: 'ANALYSIS',
    imageUrl: SAMPLE_IMAGE,
    visible: true,
    links: {
      github: 'https://github.com/boaz-analysis/delivery-churn',
      slideshare: 'https://slideshare.net/boaz/delivery-churn',
    },
  },
  {
    id: 'p2',
    type: 'project',
    title: '서울시 따릉이 재배치 시뮬레이션',
    teamName: '따릉이연구소',
    term: 21,
    contentDate: '2026-07-28',
    track: 'ENGINEERING',
    imageUrl: SAMPLE_IMAGE,
    visible: true,
    links: { github: 'https://github.com/boaz-eng/ttareungi-sim' },
  },
  {
    id: 'p3',
    type: 'project',
    title: '공모전 수상작 다시 보기 대시보드',
    teamName: 'VizLab',
    term: 20,
    contentDate: '2026-01-20',
    track: 'VISUALIZATION',
    imageUrl: SAMPLE_IMAGE,
    visible: true,
    links: {
      slideshare: 'https://slideshare.net/boaz/viz-awards',
      web: 'https://vizlab.boaz.com',
    },
  },
  {
    id: 'p4',
    type: 'project',
    title: '중고거래 사기 탐지 모델',
    teamName: '중고나라조심',
    term: 20,
    contentDate: '2026-01-20',
    track: 'ANALYSIS',
    imageUrl: SAMPLE_IMAGE,
    visible: true,
    links: {
      github: 'https://github.com/boaz-analysis/fraud-detect',
      slideshare: 'https://slideshare.net/boaz/fraud-detect',
    },
  },
  {
    id: 'p5',
    type: 'project',
    title: '실시간 지하철 혼잡도 파이프라인',
    teamName: '8호선지옥철',
    term: 20,
    contentDate: '2026-01-20',
    track: 'ENGINEERING',
    imageUrl: SAMPLE_IMAGE,
    visible: false,
    links: { github: 'https://github.com/boaz-eng/subway-realtime' },
  },
  {
    id: 'p6',
    type: 'project',
    title: '뉴스 프레임 비교 시각화',
    teamName: '프레임워치',
    term: 19,
    contentDate: '2025-07-15',
    track: 'VISUALIZATION',
    imageUrl: SAMPLE_IMAGE,
    visible: true,
    links: { web: 'https://framewatch.boaz.com' },
  },
  {
    id: 'p7',
    type: 'project',
    title: '카드 소비 데이터 상권 분석',
    teamName: '골목상권팀',
    term: 19,
    contentDate: '2025-07-15',
    track: 'ANALYSIS',
    imageUrl: SAMPLE_IMAGE,
    visible: true,
    links: {
      github: 'https://github.com/boaz-analysis/card-consumption',
      slideshare: 'https://slideshare.net/boaz/card-consumption',
    },
  },
  {
    id: 'p8',
    type: 'project',
    title: '음식점 리뷰 요약 LLM 파이프라인',
    teamName: '요약해줘',
    term: 19,
    contentDate: '2025-07-15',
    track: 'ENGINEERING',
    imageUrl: SAMPLE_IMAGE,
    visible: true,
    links: { github: 'https://github.com/boaz-eng/review-llm' },
  },
  // Tech Blogs
  {
    id: 'b1',
    type: 'blog',
    title: 'Kubernetes와 Airflow를 활용한 대용량 배치 처리 아키텍처',
    teamName: '김도현',
    term: 21,
    contentDate: '2026-06-12',
    track: 'ENGINEERING',
    imageUrl: SAMPLE_IMAGE,
    visible: true,
    links: {
      medium: 'https://medium.com/boaz/k8s-airflow-batch',
      github: 'https://github.com/boaz-eng',
    },
  },
  {
    id: 'b2',
    type: 'blog',
    title: 'TabNet과 LightGBM 성능 비교 실험기',
    teamName: '박서연',
    term: 21,
    contentDate: '2026-05-30',
    track: 'ANALYSIS',
    imageUrl: SAMPLE_IMAGE,
    visible: true,
    links: { medium: 'https://medium.com/boaz/tabnet-vs-lightgbm' },
  },
  {
    id: 'b3',
    type: 'blog',
    title: 'D3.js로 인터랙티브 네트워크 그래프 만들기',
    teamName: '최지우',
    term: 20,
    contentDate: '2025-11-18',
    track: 'VISUALIZATION',
    imageUrl: SAMPLE_IMAGE,
    visible: true,
    links: {
      medium: 'https://medium.com/boaz/d3-network-graph',
      web: 'https://d3-demo.boaz.com',
    },
  },
  // Photos
  {
    id: 'ph1',
    type: 'photo',
    title: '제21기 BOAZ 컨퍼런스 & 홈커밍데이 현장',
    teamName: '서비스운영팀',
    term: 21,
    contentDate: '2026-07-28',
    track: 'ALL',
    imageUrl: SAMPLE_IMAGE,
    visible: true,
    links: { instagram: 'https://instagram.com/p/boaz_conf21' },
    half: '21-1',
  },
  {
    id: 'ph2',
    type: 'photo',
    title: '2026 여름 MT 및 네트워킹 나이트',
    teamName: '운영지원팀',
    term: 21,
    contentDate: '2026-08-05',
    track: 'ALL',
    imageUrl: SAMPLE_IMAGE,
    visible: true,
    links: { instagram: 'https://instagram.com/p/boaz_summer26' },
    half: '21-1',
  },
];

const TRACK_LABELS: Record<TrackType, string> = {
  ALL: '전체',
  ANALYSIS: '분석',
  ENGINEERING: '엔지니어링',
  VISUALIZATION: '시각화',
};

const LINK_LABELS: Record<string, string> = {
  github: 'GitHub',
  slideshare: '발표 자료',
  web: '서비스',
  medium: '게시글',
  instagram: 'Instagram',
};

const TRACK_FILTER_OPTIONS = [
  { value: 'ALL', label: '전체 트랙' },
  { value: 'ANALYSIS', label: '분석' },
  { value: 'ENGINEERING', label: '엔지니어링' },
  { value: 'VISUALIZATION', label: '시각화' },
] as const;

const TERM_FILTER_OPTIONS = [
  { value: 'ALL', label: '전체 기수' },
  { value: '21', label: '21기' },
  { value: '20', label: '20기' },
  { value: '19', label: '19기' },
  { value: '18', label: '18기' },
] as const;

const HALF_FILTER_OPTIONS = [
  { value: 'ALL', label: '전체 반기' },
  { value: '21-1', label: '21-1' },
  { value: '21-2', label: '21-2' },
] as const;

const VISIBILITY_FILTER_OPTIONS = [
  { value: 'ALL', label: '전체 상태' },
  { value: 'VISIBLE', label: '노출 중' },
  { value: 'HIDDEN', label: '숨김' },
] as const;

/** 한 쪽에 보이는 항목 수. */
const PAGE_SIZE = 5;

const TRACK_EDIT_OPTIONS: { value: TrackType; label: string }[] = [
  { value: 'ANALYSIS', label: '데이터 분석' },
  { value: 'ENGINEERING', label: '데이터 엔지니어링' },
  { value: 'VISUALIZATION', label: '데이터 시각화' },
  { value: 'ALL', label: '공통 / 전 부문' },
];

export function ArchivingSection() {
  const [activeTab, setActiveTab] = useState<ArchiveType>('project');
  const [items, setItems] = useState<ArchiveItem[]>(INITIAL_ARCHIVE_DATA);
  const [selectedTrack, setSelectedTrack] = useState<string>('ALL');
  const [selectedTerm, setSelectedTerm] = useState<string>('ALL');
  const [selectedVisibility, setSelectedVisibility] = useState('ALL');
  const [selectedHalf, setSelectedHalf] = useState('ALL');
  const [selectedOwner, setSelectedOwner] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>('p1');
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [detailItem, setDetailItem] = useState<ArchiveItem | null>(null);
  const [page, setPage] = useState(1);
  const [toast, setToast] = useState<string | null>(null);
  const [visibilityUndo, setVisibilityUndo] = useState<{
    id: string;
    visible: boolean;
  } | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  // Edit form state
  const [editForm, setEditForm] = useState<ArchiveItem>(INITIAL_ARCHIVE_DATA[0]);
  const [initialForm, setInitialForm] = useState<ArchiveItem>(INITIAL_ARCHIVE_DATA[0]);
  const [isNew, setIsNew] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredItems = items.filter((item) => {
    if (item.type !== activeTab) {
      return false;
    }
    if (selectedTrack !== 'ALL' && item.track !== selectedTrack) {
      return false;
    }
    if (selectedTerm !== 'ALL' && item.term.toString() !== selectedTerm) {
      return false;
    }
    if (selectedVisibility !== 'ALL' && item.visible !== (selectedVisibility === 'VISIBLE')) {
      return false;
    }
    if (activeTab === 'photo' && selectedHalf !== 'ALL' && item.half !== selectedHalf) {
      return false;
    }
    if (activeTab === 'blog' && selectedOwner !== 'ALL' && item.teamName !== selectedOwner) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        item.title.toLowerCase().includes(q) || (item.teamName ?? '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * PAGE_SIZE;
  const paginatedItems = filteredItems.slice(pageStart, pageStart + PAGE_SIZE);
  const isDirty = JSON.stringify(editForm) !== JSON.stringify(initialForm);

  function showToast(message: string) {
    setToast(message);
  }

  function handleOpenDetail(item: ArchiveItem) {
    setDetailItem(item);
  }

  function handleOpenEditor(item: ArchiveItem) {
    setDetailItem(null);
    setIsNew(false);
    setSelectedId(item.id);
    const form = { ...item, links: { ...item.links } };
    setEditForm(form);
    setInitialForm(form);
    setFormErrors({});
    setIsEditorOpen(true);
  }

  function handleNewItem() {
    setIsNew(true);
    setIsEditorOpen(true);
    const newItem: ArchiveItem = {
      id: 'item_' + Date.now(),
      type: activeTab,
      title: '',
      teamName: '',
      term: 21,
      contentDate: new Date().toISOString().slice(0, 10),
      track: activeTab === 'photo' ? 'ALL' : 'ANALYSIS',
      imageUrl: '',
      imageFile: null,
      visible: true,
      links: {},
      half: '21-1',
    };
    setEditForm(newItem);
    setInitialForm(newItem);
    setFormErrors({});
  }

  const handleCloseEditor = useCallback(() => {
    if (isDirty && !confirm('변경사항을 저장하지 않고 닫을까요?')) {
      return;
    }
    if (isNew) {
      const previouslySelected = items.find((item) => item.id === selectedId);
      const fallbackItem = items.find((item) => item.type === activeTab);
      const itemToRestore = previouslySelected ?? fallbackItem;

      if (itemToRestore) {
        setSelectedId(itemToRestore.id);
        setEditForm({ ...itemToRestore, links: { ...itemToRestore.links } });
      }
    }
    setIsNew(false);
    setIsEditorOpen(false);
    setFormErrors({});
  }, [isDirty, isNew, items, selectedId, activeTab]);

  function handleTabChange(tab: ArchiveType) {
    setActiveTab(tab);
    setIsEditorOpen(false);
    setDetailItem(null);
    setSelectedTrack('ALL');
    setSelectedTerm('ALL');
    setSelectedVisibility('ALL');
    setSelectedHalf('ALL');
    setSelectedOwner('ALL');
    setSearchQuery('');
    setPage(1);
    const firstOfTab = items.find((i) => i.type === tab);
    if (firstOfTab) {
      setIsNew(false);
      setSelectedId(firstOfTab.id);
      const form = { ...firstOfTab, links: { ...firstOfTab.links } };
      setEditForm(form);
      setInitialForm(form);
    } else {
      handleNewItem();
    }
  }

  function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) {
      return;
    }
    const url = URL.createObjectURL(file);
    setEditForm((prev) => ({ ...prev, imageUrl: url, imageFile: file }));
  }

  function handleSave() {
    const errors: Record<string, string> = {};
    if (!editForm.title.trim()) {
      errors.title = `${currentFieldLabels.title}을 입력해 주세요.`;
    }
    if (!editForm.term || editForm.term <= 0) {
      errors.term = '기수는 1 이상의 숫자로 입력해 주세요.';
    }
    if (!editForm.contentDate) {
      errors.contentDate = `${currentFieldLabels.date}을 선택해 주세요.`;
    }
    const today = new Date().toISOString().slice(0, 10);
    if (editForm.contentDate > today) {
      errors.contentDate = '오늘 또는 이전 날짜만 선택할 수 있습니다.';
    }
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    if (isNew) {
      setItems((prev) => [editForm, ...prev]);
      setIsNew(false);
      setSelectedId(editForm.id);
    } else {
      setItems((prev) => prev.map((i) => (i.id === editForm.id ? editForm : i)));
    }
    setIsEditorOpen(false);
    setVisibilityUndo(null);
    showToast(`${tabLabels[activeTab]}가 저장되었습니다.`);
  }

  function handleDelete() {
    if (confirm(`정말 이 ${tabLabels[activeTab]}를 삭제하시겠습니까?`)) {
      setItems((prev) => prev.filter((i) => i.id !== editForm.id));
      const remaining = items.filter((i) => i.id !== editForm.id && i.type === activeTab);
      if (remaining.length > 0) {
        setSelectedId(remaining[0].id);
        setEditForm({ ...remaining[0], links: { ...remaining[0].links } });
      } else {
        setSelectedId('');
      }
      setIsEditorOpen(false);
      setVisibilityUndo(null);
      showToast(`${tabLabels[activeTab]}가 삭제되었습니다.`);
    }
  }

  function handleToggleVisibility(item: ArchiveItem) {
    setItems((prev) =>
      prev.map((current) =>
        current.id === item.id ? { ...current, visible: !current.visible } : current,
      ),
    );
    setVisibilityUndo({ id: item.id, visible: item.visible });
    showToast(`${item.title}이(가) ${item.visible ? '숨김' : '노출'} 상태로 변경되었습니다.`);
  }

  function handleUndoVisibility() {
    if (!visibilityUndo) {
      return;
    }
    setItems((prev) =>
      prev.map((item) =>
        item.id === visibilityUndo.id ? { ...item, visible: visibilityUndo.visible } : item,
      ),
    );
    setVisibilityUndo(null);
    showToast('노출 상태 변경을 되돌렸습니다.');
  }

  const tabLabels: Record<ArchiveType, string> = {
    project: '프로젝트',
    blog: '기술블로그',
    photo: '활동사진',
  };

  const fieldLabels: Record<
    ArchiveType,
    { title: string; owner: string; ownerPlaceholder: string; date: string }
  > = {
    project: {
      title: '프로젝트명',
      owner: '팀명',
      ownerPlaceholder: '예: 리뷰읽는사람들',
      date: '발표일',
    },
    blog: {
      title: '글 제목',
      owner: '작성자',
      ownerPlaceholder: '예: 홍길동',
      date: '게시일',
    },
    photo: {
      title: '행사명',
      owner: '담당 조직',
      ownerPlaceholder: '예: 서비스운영팀',
      date: '촬영일',
    },
  };

  const currentFieldLabels = fieldLabels[activeTab];

  useEffect(() => {
    setPage(1);
  }, [selectedTrack, selectedTerm, selectedVisibility, selectedHalf, selectedOwner, searchQuery]);

  useEffect(() => {
    if (!toast) {
      return;
    }
    const timer = window.setTimeout(() => {
      setToast(null);
      setVisibilityUndo(null);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const searchPlaceholder: Record<ArchiveType, string> = {
    project: '프로젝트명 또는 팀명 검색',
    blog: '글 제목 또는 작성자 검색',
    photo: '행사명 또는 담당 조직 검색',
  };

  return (
    <div className="space-y-4">
      {/* ─── Top Tabs (프로젝트 | 기술블로그 | 활동사진) ─── */}
      <UnderlineTabs<ArchiveType>
        label="아카이빙 종류"
        items={(['project', 'blog', 'photo'] as ArchiveType[]).map((tab) => ({
          id: tab,
          label: tabLabels[tab],
        }))}
        value={activeTab}
        onChange={handleTabChange}
      />

      {/* ─── Filter Bar ─── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          {activeTab !== 'photo' && (
            <FilterDropdown<string>
              ariaLabel="트랙 필터"
              title="전체 트랙"
              value={selectedTrack}
              options={TRACK_FILTER_OPTIONS}
              onChange={setSelectedTrack}
            />
          )}

          <FilterDropdown<string>
            ariaLabel="기수 필터"
            title="전체 기수"
            value={selectedTerm}
            options={TERM_FILTER_OPTIONS}
            onChange={setSelectedTerm}
          />

          {activeTab === 'blog' && (
            <FilterDropdown<string>
              ariaLabel="작성자 필터"
              title="전체 작성자"
              value={selectedOwner}
              options={[
                { value: 'ALL', label: '전체 작성자' },
                ...Array.from(
                  new Set(
                    items
                      .filter((item) => item.type === 'blog' && item.teamName)
                      .map((item) => item.teamName as string),
                  ),
                ).map((owner) => ({ value: owner, label: owner })),
              ]}
              onChange={setSelectedOwner}
            />
          )}

          {activeTab === 'photo' && (
            <FilterDropdown<string>
              ariaLabel="활동 반기 필터"
              title="전체 반기"
              value={selectedHalf}
              options={HALF_FILTER_OPTIONS}
              onChange={setSelectedHalf}
            />
          )}

          <FilterDropdown<string>
            ariaLabel="노출 상태 필터"
            title="전체 상태"
            value={selectedVisibility}
            options={VISIBILITY_FILTER_OPTIONS}
            onChange={setSelectedVisibility}
          />

          {/* Search Box: SearchInput은 너비가 w-44로 고정이라 긴 안내 문구가 잘려 모양만 맞춘다. */}
          <div className="relative w-60 shrink-0">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={searchPlaceholder[activeTab]}
              className="h-9 w-full rounded-sm border border-slate-200 bg-white pl-8 pr-3 text-sm font-normal text-slate-800 shadow-2xs outline-none transition-colors placeholder:font-normal placeholder:text-slate-500 hover:border-slate-300 focus:border-slate-400"
            />
            <Search
              size={13}
              aria-hidden="true"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
          </div>
        </div>

        <CreateButton label={`새 ${tabLabels[activeTab]}`} onClick={handleNewItem} />
      </div>

      {/* ─── Full-width archive list ─── */}
      <div className="grid grid-cols-12 items-start gap-5">
        <div className="col-span-12">
          <div className={TABLE_BOX}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-sm">
                <thead>
                  <tr className="h-12 divide-x divide-slate-200 border-b border-slate-200">
                    <th className={`${TH_CLASS} w-24`}>이미지</th>
                    <th className={`${TH_CLASS} text-left`}>{tabLabels[activeTab]} 정보</th>
                    <th className={`${TH_CLASS} w-24`}>기수</th>
                    <th className={`${TH_CLASS} w-32`}>트랙</th>
                    <th className={`${TH_CLASS} w-64 text-left`}>관련 링크</th>
                    <th className={`${TH_CLASS} w-28`}>노출 상태</th>
                    <th className={`${TH_CLASS} w-24 min-w-24`}>관리</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-sm text-[#4b4d52]">
                        조건에 맞는 아카이빙 항목이 없습니다.
                      </td>
                    </tr>
                  ) : (
                    paginatedItems.map((item) => {
                      const linksList = Object.keys(item.links).filter((k) => !!item.links[k]);

                      return (
                        <tr
                          key={item.id}
                          onClick={() => handleOpenDetail(item)}
                          className={`${ROW_CLASS} cursor-pointer`}
                        >
                          {/* 16:9 Thumbnail */}
                          <td className={`${TD_CLASS}`}>
                            <div className="mx-auto w-16 h-10 rounded-md bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center relative">
                              {item.imageUrl ? (
                                <img
                                  src={item.imageUrl}
                                  alt=""
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <span className="text-xs text-slate-500 font-mono">16:9</span>
                              )}
                            </div>
                          </td>

                          {/* Title & Team/Author */}
                          <td className={`${TD_CLASS} text-left`}>
                            <p className="line-clamp-1 font-semibold">{item.title}</p>
                            <p className="mt-1">{item.teamName || '—'}</p>
                          </td>

                          {/* Term */}
                          <td className={`${TD_CLASS} font-semibold`}>{item.term}기</td>

                          {/* Track */}
                          <td className={TD_CLASS}>{TRACK_LABELS[item.track]}</td>

                          {/* Links */}
                          <td className={`${TD_CLASS} text-left`}>
                            <div className="flex flex-wrap gap-1.5">
                              {linksList.length > 0 ? (
                                linksList.map((link) => (
                                  <span
                                    key={link}
                                    className="rounded-md border border-slate-200 bg-white px-2 py-1 text-sm font-normal text-slate-600"
                                  >
                                    {LINK_LABELS[link] ?? link}
                                  </span>
                                ))
                              ) : (
                                <span>등록된 링크 없음</span>
                              )}
                            </div>
                          </td>

                          {/* Visibility */}
                          <td className={`${TD_CLASS} min-w-24`}>
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                handleToggleVisibility(item);
                              }}
                              className={`cursor-pointer text-sm font-semibold underline-offset-2 hover:underline ${item.visible ? 'text-emerald-700' : 'text-slate-500'}`}
                              aria-label={`${item.title} 노출 상태 변경`}
                            >
                              {item.visible ? '노출 중' : '숨김'}
                            </button>
                          </td>

                          <td className={`${TD_CLASS} min-w-24`}>
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                handleOpenEditor(item);
                              }}
                              className={`${FIELD_TEXT_BTN} text-sm whitespace-nowrap`}
                              aria-label={`${item.title} 수정`}
                            >
                              수정
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* 쪽 넘김: 표 상자 밖 가운데에 둔다. */}
          <div className="flex items-center justify-center pt-3">
            {/* 동아리원 명단(탈동)의 쪽 넘김과 같은 모양. */}
            <div role="group" aria-label="쪽 넘김" className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                disabled={currentPage === 1}
                aria-label="이전 쪽"
                className={ICON_BTN}
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <span
                aria-live="polite"
                className="min-w-16 text-center text-xs font-semibold tabular-nums text-slate-600"
              >
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                disabled={currentPage === totalPages}
                aria-label="다음 쪽"
                className={ICON_BTN}
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Read-only item detail modal */}
        {detailItem && (
          <Dialog
            title={detailItem.title}
            description={detailItem.teamName || `${currentFieldLabels.owner} 정보 없음`}
            onClose={() => setDetailItem(null)}
            closeLabel="세부정보 창 닫기"
            width="lg"
            footer={
              <>
                <button
                  type="button"
                  onClick={() => setDetailItem(null)}
                  className={DIALOG_CANCEL_BTN}
                >
                  닫기
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenEditor(detailItem)}
                  className={`${DIALOG_PRIMARY_BTN} inline-flex items-center gap-1.5`}
                >
                  <Pencil size={13} aria-hidden="true" /> 수정
                </button>
              </>
            }
          >
            <div>
              <div className="mb-4 flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-600">
                  {tabLabels[detailItem.type]}
                </span>
                <span
                  className={`text-xs font-semibold ${detailItem.visible ? 'text-emerald-700' : 'text-slate-500'}`}
                >
                  {detailItem.visible ? '노출 중' : '숨김'}
                </span>
              </div>

              {detailItem.imageUrl ? (
                <button
                  type="button"
                  onClick={() => setLightboxUrl(detailItem.imageUrl || null)}
                  className="group relative mb-6 block w-full cursor-zoom-in overflow-hidden rounded-md border border-slate-200 bg-slate-100"
                >
                  <img
                    src={detailItem.imageUrl}
                    alt={`${detailItem.title} 대표 이미지`}
                    className="h-56 w-full object-cover"
                  />
                  <span className="absolute bottom-3 right-3 rounded-sm bg-slate-800 px-2.5 py-1.5 text-xs font-normal text-white opacity-0 transition-opacity group-hover:opacity-100">
                    크게 보기
                  </span>
                </button>
              ) : (
                <div className="mb-6 flex h-40 items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500">
                  등록된 대표 이미지가 없습니다.
                </div>
              )}

              <section>
                <h4 className="mb-3 text-xs font-bold text-slate-900">기본 정보</h4>
                <dl className="grid grid-cols-2 overflow-hidden rounded-md border border-slate-200 md:grid-cols-3">
                  <div className="border-b border-r border-slate-200 p-4 md:border-b-0">
                    <dt className="text-xs font-normal text-slate-500">기수</dt>
                    <dd className="mt-1.5 text-sm font-semibold text-slate-800">
                      {detailItem.term}기
                    </dd>
                  </div>
                  <div className="border-b border-slate-200 p-4 md:border-b-0 md:border-r">
                    <dt className="text-xs font-normal text-slate-500">트랙</dt>
                    <dd className="mt-1.5 text-sm font-semibold text-slate-800">
                      {TRACK_LABELS[detailItem.track]}
                    </dd>
                  </div>
                  <div className="col-span-2 p-4 md:col-span-1">
                    <dt className="text-xs font-normal text-slate-500">
                      {currentFieldLabels.date}
                    </dt>
                    <dd className="mt-1.5 text-sm font-semibold text-slate-800">
                      {new Date(`${detailItem.contentDate}T00:00:00`).toLocaleDateString('ko-KR')}
                    </dd>
                  </div>
                  {detailItem.type === 'photo' && (
                    <div className="col-span-2 border-t border-slate-200 p-4 md:col-span-3">
                      <dt className="text-xs font-normal text-slate-500">활동 반기</dt>
                      <dd className="mt-1.5 text-sm font-semibold text-slate-800">
                        {detailItem.half || '—'}
                      </dd>
                    </div>
                  )}
                </dl>
              </section>

              <section className="mt-6">
                <h4 className="mb-3 text-xs font-bold text-slate-900">관련 링크</h4>
                {Object.entries(detailItem.links).filter(([, url]) => Boolean(url)).length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(detailItem.links)
                      .filter(([, url]) => Boolean(url))
                      .map(([type, url]) => (
                        <a
                          key={type}
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-sm border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
                        >
                          {LINK_LABELS[type] ?? type} <ExternalLink size={12} aria-hidden="true" />
                        </a>
                      ))}
                  </div>
                ) : (
                  <p className="rounded-md bg-slate-50 px-4 py-5 text-center text-xs text-slate-500">
                    등록된 관련 링크가 없습니다.
                  </p>
                )}
              </section>
            </div>
          </Dialog>
        )}

        {/* New and existing item editor modal */}
        {isEditorOpen && (
          <>
            {/* 숨은 파일 입력칸은 팝업 밖에 둔다. 팝업 안에 있으면 팝업이 처음 포커스할 입력칸·Tab 순서에 잡힌다. */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              className="hidden"
            />
            <Dialog
              title={isNew ? `새 ${tabLabels[activeTab]} 등록` : `${tabLabels[activeTab]} 수정`}
              description={
                <span className="block max-w-md truncate">
                  {isNew
                    ? `사이트에 게시할 ${tabLabels[activeTab]} 정보를 입력해 주세요.`
                    : editForm.title}
                </span>
              }
              onClose={handleCloseEditor}
              closeLabel="편집 창 닫기"
              width="xl"
              footer={
                <>
                  {!isNew && (
                    <button
                      type="button"
                      onClick={handleDelete}
                      className="mr-auto cursor-pointer rounded-sm border border-red-200 px-4 py-2 text-xs font-normal text-red-600 transition-colors hover:bg-red-50"
                    >
                      삭제
                    </button>
                  )}
                  <button type="button" onClick={handleCloseEditor} className={DIALOG_CANCEL_BTN}>
                    취소
                  </button>
                  <button type="button" onClick={handleSave} className={DIALOG_PRIMARY_BTN}>
                    {isNew ? `${tabLabels[activeTab]} 등록` : '변경사항 저장'}
                  </button>
                </>
              }
            >
              <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
                {/* 16:9 Image Upload Area */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-900">대표 이미지</label>
                    <span className="text-xs text-slate-500">권장 비율 16:9 · JPG, PNG</span>
                  </div>
                  {editForm.imageUrl ? (
                    <div className="group relative overflow-hidden rounded-md border border-slate-200 bg-slate-100">
                      <img
                        src={editForm.imageUrl}
                        alt="대표 이미지 미리보기"
                        className={`w-full object-cover ${isNew ? 'h-52' : 'h-36'}`}
                      />
                      <div className="absolute inset-0 flex items-center justify-center gap-2 bg-slate-900/50 opacity-0 transition-opacity group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={() => setLightboxUrl(editForm.imageUrl || null)}
                          className="p-1.5 rounded-full bg-white/20 hover:bg-white/30 text-white text-xs"
                          title="확대 보기"
                        >
                          <ZoomIn size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="p-1.5 rounded-full bg-white/20 hover:bg-white/30 text-white text-xs"
                          title="사진 변경"
                        >
                          <RefreshCw size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setEditForm((prev) => ({
                              ...prev,
                              imageUrl: '',
                              imageFile: null,
                            }))
                          }
                          className="p-1.5 rounded-full bg-red-500/80 hover:bg-red-500 text-white text-xs"
                          title="사진 삭제"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      onClick={() => fileInputRef.current?.click()}
                      className={`flex w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-md border-2 border-dashed border-slate-300 bg-slate-50 transition-all hover:border-slate-400 hover:bg-slate-100 ${isNew ? 'h-52' : 'h-36'}`}
                    >
                      <Upload size={18} className="text-slate-500" />
                      <p className="text-xs font-normal text-slate-900">클릭하여 이미지 업로드</p>
                      <p className="text-xs text-slate-500">
                        목록과 상세 화면의 대표 이미지로 사용됩니다.
                      </p>
                    </div>
                  )}
                </div>

                {/* Form Fields */}
                <div className="space-y-4 text-xs">
                  <div className="flex items-center gap-2">
                    <h4 className="text-xs font-bold text-slate-900">기본 정보</h4>
                    <div className="h-px flex-1 bg-slate-200" />
                  </div>
                  {/* Title (필수) */}
                  <div>
                    <label className={FIELD_LABEL}>
                      {currentFieldLabels.title} <span className="font-bold text-red-600">*</span>
                    </label>
                    <input
                      value={editForm.title}
                      onChange={(e) => (
                        setEditForm((prev) => ({
                          ...prev,
                          title: e.target.value,
                        })),
                        setFormErrors((prev) => ({ ...prev, title: '' }))
                      )}
                      placeholder={`${currentFieldLabels.title}을 입력해 주세요`}
                      aria-invalid={formErrors.title ? true : undefined}
                      className={`${FIELD_INPUT} ${formErrors.title ? 'border-red-600!' : ''}`}
                    />
                    {formErrors.title && (
                      <p className="mt-1 text-xs text-red-600">{formErrors.title}</p>
                    )}
                  </div>

                  {/* Owner (선택) */}
                  <div>
                    <label className={FIELD_LABEL}>{currentFieldLabels.owner}</label>
                    <input
                      value={editForm.teamName ?? ''}
                      onChange={(e) =>
                        setEditForm((prev) => ({
                          ...prev,
                          teamName: e.target.value,
                        }))
                      }
                      placeholder={currentFieldLabels.ownerPlaceholder}
                      className={FIELD_INPUT}
                    />
                  </div>

                  {/* Term & ContentDate */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={FIELD_LABEL}>
                        기수 <span className="font-bold text-red-600">*</span>
                      </label>
                      <input
                        type="number"
                        value={editForm.term}
                        onChange={(e) => (
                          setEditForm((prev) => ({
                            ...prev,
                            term: Number(e.target.value),
                          })),
                          setFormErrors((prev) => ({ ...prev, term: '' }))
                        )}
                        aria-invalid={formErrors.term ? true : undefined}
                        className={`${FIELD_INPUT} font-mono ${formErrors.term ? 'border-red-600!' : ''}`}
                      />
                      {formErrors.term && (
                        <p className="mt-1 text-xs text-red-600">{formErrors.term}</p>
                      )}
                    </div>
                    <div>
                      <label className={FIELD_LABEL}>
                        {currentFieldLabels.date} <span className="font-bold text-red-600">*</span>
                      </label>
                      <input
                        type="date"
                        value={editForm.contentDate}
                        onChange={(e) => (
                          setEditForm((prev) => ({
                            ...prev,
                            contentDate: e.target.value,
                          })),
                          setFormErrors((prev) => ({
                            ...prev,
                            contentDate: '',
                          }))
                        )}
                        max={new Date().toISOString().slice(0, 10)}
                        aria-invalid={formErrors.contentDate ? true : undefined}
                        className={`${FIELD_INPUT} font-mono ${formErrors.contentDate ? 'border-red-600!' : ''}`}
                      />
                      {formErrors.contentDate && (
                        <p className="mt-1 text-xs text-red-600">{formErrors.contentDate}</p>
                      )}
                    </div>
                  </div>

                  {/* Track */}
                  <div>
                    <span className={FIELD_LABEL}>
                      트랙 <span className="font-bold text-red-600">*</span>
                    </span>
                    <SelectDropdown<TrackType>
                      ariaLabel="트랙"
                      value={editForm.track}
                      options={TRACK_EDIT_OPTIONS}
                      onChange={(track) =>
                        setEditForm((prev) => ({
                          ...prev,
                          track,
                        }))
                      }
                      buttonClassName="h-10 w-full text-left"
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <h4 className="text-xs font-bold text-slate-900">관련 링크</h4>
                    <span className="text-xs text-slate-500">선택 입력</span>
                    <div className="h-px flex-1 bg-slate-200" />
                  </div>

                  {/* Links based on tab */}
                  {activeTab === 'project' && (
                    <>
                      <div>
                        <label className={FIELD_LABEL}>GitHub 링크</label>
                        <input
                          value={editForm.links.github ?? ''}
                          onChange={(e) =>
                            setEditForm((prev) => ({
                              ...prev,
                              links: { ...prev.links, github: e.target.value },
                            }))
                          }
                          placeholder="https://github.com/..."
                          className={`${FIELD_INPUT} font-mono`}
                        />
                      </div>
                      <div>
                        <label className={FIELD_LABEL}>발표 자료 링크</label>
                        <input
                          value={editForm.links.slideshare ?? ''}
                          onChange={(e) =>
                            setEditForm((prev) => ({
                              ...prev,
                              links: {
                                ...prev.links,
                                slideshare: e.target.value,
                              },
                            }))
                          }
                          placeholder="https://slideshare.net/..."
                          className={`${FIELD_INPUT} font-mono`}
                        />
                      </div>
                      <div>
                        <label className={FIELD_LABEL}>서비스 링크</label>
                        <input
                          value={editForm.links.web ?? ''}
                          onChange={(e) =>
                            setEditForm((prev) => ({
                              ...prev,
                              links: { ...prev.links, web: e.target.value },
                            }))
                          }
                          placeholder="https://..."
                          className={`${FIELD_INPUT} font-mono`}
                        />
                      </div>
                    </>
                  )}

                  {activeTab === 'blog' && (
                    <>
                      <div>
                        <label className={FIELD_LABEL}>게시글 링크</label>
                        <input
                          value={editForm.links.medium ?? ''}
                          onChange={(e) =>
                            setEditForm((prev) => ({
                              ...prev,
                              links: { ...prev.links, medium: e.target.value },
                            }))
                          }
                          placeholder="https://medium.com/boaz/..."
                          className={`${FIELD_INPUT} font-mono`}
                        />
                      </div>
                      <div>
                        <label className={FIELD_LABEL}>GitHub 링크</label>
                        <input
                          value={editForm.links.github ?? ''}
                          onChange={(e) =>
                            setEditForm((prev) => ({
                              ...prev,
                              links: { ...prev.links, github: e.target.value },
                            }))
                          }
                          placeholder="https://github.com/..."
                          className={`${FIELD_INPUT} font-mono`}
                        />
                      </div>
                    </>
                  )}

                  {activeTab === 'photo' && (
                    <>
                      <div>
                        <label className={FIELD_LABEL}>Instagram 링크</label>
                        <input
                          value={editForm.links.instagram ?? ''}
                          onChange={(e) =>
                            setEditForm((prev) => ({
                              ...prev,
                              links: {
                                ...prev.links,
                                instagram: e.target.value,
                              },
                            }))
                          }
                          placeholder="https://instagram.com/p/..."
                          className={`${FIELD_INPUT} font-mono`}
                        />
                      </div>
                      <div>
                        <label className={FIELD_LABEL}>활동 반기</label>
                        <input
                          value={editForm.half ?? '21-1'}
                          onChange={(e) =>
                            setEditForm((prev) => ({
                              ...prev,
                              half: e.target.value,
                            }))
                          }
                          placeholder="예: 21-1, 21-2"
                          className={`${FIELD_INPUT} font-mono`}
                        />
                      </div>
                    </>
                  )}

                  {/* Visibility Toggle */}
                  <div className="flex items-center gap-2 pt-1">
                    <label className="flex cursor-pointer items-center gap-2 select-none">
                      <input
                        type="checkbox"
                        checked={editForm.visible}
                        onChange={(e) =>
                          setEditForm((prev) => ({
                            ...prev,
                            visible: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 cursor-pointer rounded-sm accent-slate-900"
                      />
                      <span className="text-xs font-normal text-slate-900">사이트에 노출</span>
                    </label>
                  </div>
                </div>
              </div>
            </Dialog>
          </>
        )}
      </div>

      {/* Lightbox Modal */}
      {lightboxUrl && <ImageLightbox url={lightboxUrl} onClose={() => setLightboxUrl(null)} />}

      {toast && (
        <div
          role="status"
          className="fixed right-6 top-20 z-70 flex max-w-sm items-center gap-4 rounded-md bg-slate-800 px-4 py-3 text-sm font-normal text-white shadow-lg"
        >
          <span>{toast}</span>
          {visibilityUndo && (
            <button
              type="button"
              onClick={handleUndoVisibility}
              className="shrink-0 cursor-pointer text-xs font-bold text-white underline-offset-2 hover:underline"
            >
              되돌리기
            </button>
          )}
        </div>
      )}
    </div>
  );
}

interface ImageLightboxProps {
  url: string;
  onClose: () => void;
}

/**
 * 이미지 크게 보기. 공통 팝업 틀(머리글·바닥글)에 맞지 않아 키보드 처리(useDialogKeyboard)만 붙인다.
 * 세부정보·편집 팝업(z-90) 위에서 열리므로 그보다 위층에 둔다. 닫으면 열기 전 요소로 포커스를 되돌린다.
 */
function ImageLightbox({ url, onClose }: ImageLightboxProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useDialogKeyboard(panelRef, onClose);
  const [previous] = useState(() => document.activeElement);
  useEffect(() => {
    closeRef.current?.focus();
    return () => {
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [previous]);

  return (
    <div
      className="fixed inset-0 z-100 flex cursor-pointer flex-col items-center justify-center bg-slate-900/80 p-4"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex max-h-[85vh] max-w-4xl flex-col items-center"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={url}
          alt=""
          className="max-h-[80vh] max-w-full rounded-lg border border-slate-300 object-contain shadow-2xl"
        />
        <div className="mt-3 flex w-full items-center justify-between text-xs text-white">
          <span id={titleId}>아카이빙 이미지 원본</span>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-sm bg-white/20 px-3 py-1 font-normal text-white hover:bg-white/30"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
