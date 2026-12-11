/**
 * 아카이빙 화면의 종류별 설정과 수정 창 입력값. 입력값 검사와 API 요청 본문 만들기를 여기서 하고, 화면은 결과만 그린다.
 * 검사 규칙 값은 백엔드와 같은 entities/archive/model/rules.ts를 쓴다.
 */
import type { ArchiveCreateRequest, ArchiveUpdateRequest } from '@/entities/archive/model/dto';
import {
  ARCHIVE_HALF_PATTERN,
  ARCHIVE_IMAGE_MAX_BYTES,
  ARCHIVE_LINK_PATTERN,
  halfOfImageUrl,
  isArchiveImageName,
} from '@/entities/archive/model/rules';
import type { ArchiveCategory, ArchiveItem, ArchiveTrack } from '@/entities/archive/model/types';
import {
  getTrackFilterLabel,
  getTrackFullLabel,
  getTrackLabel,
} from '@/entities/track/model/track';
import { resolveImageUrl } from '@/shared/lib/imagePath';

/** 사이드바 화면 ID(content-archive-project 등)의 끝 이름. */
export type ArchiveType = 'project' | 'blog' | 'photo';

interface ArchiveTypeConfig {
  category: ArchiveCategory;
  label: string;
  titleLabel: string;
  /**
   * 화면마다 링크는 하나다. 백엔드 links는 { 키: 주소 } 객체이고 키를 검사하지 않으므로,
   * 홈페이지가 카드 주소로 읽는 키로 보낸다.
   */
  linkKey: string;
  /** 부문으로 거르고 카드에 부문을 보여 준다. 활동사진은 부문 필터가 없다. */
  hasTrackFilter: boolean;
  /** 기수로 거른다. 기술블로그 목록 API는 term을 받지 않는다. */
  hasTermFilter: boolean;
  /** 팀명은 백엔드에서 선택 값이고 홈페이지는 프로젝트 카드에만 보여 줘서, 프로젝트만 입력받는다. */
  hasTeamName: boolean;
  /** 활동 반기. 활동사진 등록에만 필수다. */
  hasHalf: boolean;
  /** 부문 '전부문'(ALL)을 고를 수 있다. 프로젝트·기술블로그는 ALL이면 400이다. */
  allowsAllTrack: boolean;
}

export const ARCHIVE_TYPES: Record<ArchiveType, ArchiveTypeConfig> = {
  project: {
    category: 'projects',
    label: '프로젝트',
    titleLabel: '프로젝트 제목',
    linkKey: 'slideshare',
    hasTrackFilter: true,
    hasTermFilter: true,
    hasTeamName: true,
    hasHalf: false,
    allowsAllTrack: false,
  },
  blog: {
    category: 'blogs',
    label: '기술블로그',
    titleLabel: '기술블로그 제목',
    linkKey: 'medium',
    hasTrackFilter: true,
    hasTermFilter: false,
    hasTeamName: false,
    hasHalf: false,
    allowsAllTrack: false,
  },
  photo: {
    category: 'activities',
    label: '활동사진',
    titleLabel: '활동사진 제목',
    linkKey: 'instagram',
    hasTrackFilter: false,
    hasTermFilter: true,
    hasTeamName: false,
    hasHalf: true,
    allowsAllTrack: true,
  },
};

/** 카드의 부문 표기. 그 자료의 기수로 이름을 고른다(28기부터 분석은 AI). */
export const archiveTrackLabelOf = (track: ArchiveTrack, term: number): string =>
  track === 'ALL' ? '전체' : getTrackLabel(track, term);

/** 목록 필터. 여러 기수 자료를 함께 거르므로 분석은 기수와 상관없이 "AI"다. */
export const TRACK_FILTER_OPTIONS: readonly { value: ArchiveTrack; label: string }[] = [
  { value: 'ALL', label: '전체 부문' },
  ...(['ANALYSIS', 'ENGINEERING', 'VISUALIZATION'] as const).map((track) => ({
    value: track,
    label: getTrackFilterLabel(track),
  })),
];

/** 등록·수정 창의 부문 선택지. 입력한 기수로 이름을 고르고, 기수가 비었으면 지난 이름을 쓴다. */
export const trackEditOptions = (
  type: ArchiveType,
  term: string,
): readonly { value: ArchiveTrack; label: string }[] => {
  const termNumber = isDigits(term.trim()) ? Number(term.trim()) : null;
  const options = (['ANALYSIS', 'ENGINEERING', 'VISUALIZATION'] as const).map((track) => ({
    value: track as ArchiveTrack,
    label: getTrackFullLabel(track, termNumber),
  }));
  return ARCHIVE_TYPES[type].allowsAllTrack
    ? [{ value: 'ALL', label: '전부문' }, ...options]
    : options;
};

/** 기수 0은 7기 이전 자료다(백엔드 기수 목록 API·홈페이지와 같은 표기). */
export const termLabel = (term: number) => (term === 0 ? '7기 이전' : `${term}기`);

/** 수정 창 입력값. 입력칸 글자를 그대로 들고, 요청을 만들 때 숫자·객체로 바꾼다. */
export interface ArchiveForm {
  title: string;
  teamName: string;
  /** 기수 칸에 친 글자. 숫자가 아닌 글자도 막지 않고 칸 아래에 오류로 알린다. */
  term: string;
  /** 새로 등록할 때는 비워 두고 '부문 선택'을 보여 준다. */
  track: ArchiveTrack | '';
  contentDate: string;
  half: string;
  link: string;
  /** 새로 고른 이미지. 없으면 지금 이미지(imageUrl)를 둔다. */
  image: File | null;
  /** 미리보기 주소. 고른 파일은 blob: 주소다. */
  imageUrl: string;
}

export type ArchiveFormErrors = Partial<Record<keyof ArchiveForm, string>>;

export const EMPTY_FORM: ArchiveForm = {
  title: '',
  teamName: '',
  term: '',
  track: '',
  contentDate: '',
  half: '',
  link: '',
  image: null,
  imageUrl: '',
};

/** 목록 항목을 수정 창 입력값으로 바꾼다. 반기는 응답에 없어 이미지 주소의 저장 위치에서 읽는다. */
export function formOf(item: ArchiveItem, type: ArchiveType): ArchiveForm {
  return {
    title: item.title,
    teamName: item.team_name ?? '',
    term: String(item.term),
    track: item.track,
    contentDate: item.content_date ?? '',
    half: ARCHIVE_TYPES[type].hasHalf ? halfOfImageUrl(item.image_url) : '',
    link: item.links?.[ARCHIVE_TYPES[type].linkKey] ?? '',
    image: null,
    imageUrl: resolveImageUrl({ path: item.image_url }),
  };
}

/** 저장하지 않은 변경이 있는지. 앞뒤 공백만 다른 값은 같은 값으로 본다. */
export function isFormChanged(form: ArchiveForm, initial: ArchiveForm): boolean {
  const textKeys = ['title', 'teamName', 'term', 'track', 'contentDate', 'half', 'link'] as const;
  return (
    form.image !== initial.image || textKeys.some((key) => form[key].trim() !== initial[key].trim())
  );
}

export const IMAGE_HINT = 'JPG, JPEG, PNG, WEBP 파일, 5MB 이하';
const IMAGE_FILE_ERROR = 'JPG, JPEG, PNG, WEBP 형식의 5MB 이하 이미지만 올릴 수 있습니다.';
const TERM_DIGITS_ERROR = '숫자만 입력해 주세요.';
const LINK_ERROR = 'http:// 또는 https://로 시작하는 주소를 입력해 주세요.';
const HALF_ERROR = '26-1, 26-2 형식으로 입력해 주세요.';
const HALF_NEEDS_IMAGE_ERROR = '반기는 이미지를 새로 올려야 바뀌어요.';

const TERM_RANGE_ERROR = '기수가 너무 큽니다.';
/** 백엔드 term은 Java Integer라 이보다 큰 수는 받지 못한다. */
const MAX_TERM = 2_147_483_647;

const isDigits = (value: string) => /^\d+$/.test(value);

/** 고른 이미지 파일을 받을 수 있는지. 안 되면 오류 문구. */
export const imageFileError = (file: File): string | undefined =>
  isArchiveImageName(file.name) && file.size > 0 && file.size <= ARCHIVE_IMAGE_MAX_BYTES
    ? undefined
    : IMAGE_FILE_ERROR;

/** 치는 동안 바로 알리는 형식 오류(기수·링크·반기). 비어 있는 칸은 저장할 때 알린다. */
export function typingErrors(form: ArchiveForm): ArchiveFormErrors {
  const term = form.term.trim();
  const link = form.link.trim();
  return {
    ...(term && !isDigits(term) ? { term: TERM_DIGITS_ERROR } : {}),
    ...(isDigits(term) && Number(term) > MAX_TERM ? { term: TERM_RANGE_ERROR } : {}),
    ...(link && !ARCHIVE_LINK_PATTERN.test(link) ? { link: LINK_ERROR } : {}),
    ...(form.half && !ARCHIVE_HALF_PATTERN.test(form.half) ? { half: HALF_ERROR } : {}),
  };
}

/**
 * 저장할 때의 검사. 오류가 없으면 빈 객체다.
 * 활동 반기는 등록에만 필수다. 수정할 때 비우면 백엔드가 지금 이미지의 저장 위치에서 반기를 다시 읽는다.
 * 백엔드는 반기를 이미지 저장 위치에만 쓰므로, 수정에서 반기를 바꾸려면 이미지도 새로 올려야 한다.
 */
export function validateForm(
  form: ArchiveForm,
  type: ArchiveType,
  {
    isNew,
    today,
    initialHalf = '',
    initialContentDate = '',
  }: { isNew: boolean; today: string; initialHalf?: string; initialContentDate?: string },
): ArchiveFormErrors {
  const config = ARCHIVE_TYPES[type];
  const errors: ArchiveFormErrors = {};
  if (!form.title.trim()) errors.title = `${config.titleLabel}을 입력해 주세요.`;
  if (!form.term.trim()) errors.term = '기수를 입력해 주세요.';
  // 옛 사이트에서 옮긴 글은 날짜가 없을 수 있다. 처음부터 없던 날짜는 수정할 때 채우지 않아도 된다.
  if (!form.contentDate) {
    if (isNew || initialContentDate) errors.contentDate = '날짜를 선택해 주세요.';
  } else if (form.contentDate > today)
    errors.contentDate = '오늘 또는 이전 날짜만 선택할 수 있습니다.';
  if (!form.track) errors.track = '부문을 선택해 주세요.';
  if (!form.imageUrl) errors.image = '대표 이미지를 올려 주세요.';
  if (config.hasHalf && isNew && !form.half) errors.half = HALF_ERROR;
  if (config.hasHalf && !isNew && form.half !== initialHalf && !form.image) {
    errors.half = HALF_NEEDS_IMAGE_ERROR;
  }
  return { ...errors, ...typingErrors(form) };
}

/**
 * links에 넣을 값. 화면의 링크 칸 하나만 바꾸고, 다른 키(github 등)는 그대로 둔다. 빈 칸이면 그 키를 뺀다.
 */
function linksOf(form: ArchiveForm, type: ArchiveType, current: ArchiveItem['links']): string {
  const { linkKey } = ARCHIVE_TYPES[type];
  const others = Object.entries(current ?? {}).filter(([key]) => key !== linkKey);
  const link = form.link.trim();
  return JSON.stringify(Object.fromEntries(link ? [...others, [linkKey, link]] : others));
}

/** 등록 요청 본문. validateForm을 통과한 값만 넘긴다. */
export function createRequestOf(form: ArchiveForm, type: ArchiveType): ArchiveCreateRequest {
  const config = ARCHIVE_TYPES[type];
  return {
    term: Number(form.term.trim()),
    title: form.title.trim(),
    ...(config.hasTeamName ? { team_name: form.teamName.trim() || null } : {}),
    track: form.track || 'ALL',
    links: linksOf(form, type, null),
    content_date: form.contentDate,
    ...(config.hasHalf ? { half: form.half } : {}),
  };
}

/**
 * 수정 요청 본문. 연 뒤 바꾼 칸만 보낸다(보낸 값만 바뀐다). 그사이 다른 운영진이 고친 칸을 옛 값으로 덮지 않기 위해서다.
 * 비운 팀명·날짜는 null로 보내 지운다. 반기는 이미지 저장 위치에만 쓰여 새 이미지를 올릴 때 친 값을 보낸다.
 * 바꾼 칸이 없으면 null이다(이미지만 바꾸면 data 파트 없이 보낸다).
 */
export function updateRequestOf(
  form: ArchiveForm,
  type: ArchiveType,
  item: ArchiveItem,
): ArchiveUpdateRequest | null {
  const config = ARCHIVE_TYPES[type];
  const initial = formOf(item, type);
  const isChanged = (key: keyof Omit<ArchiveForm, 'image' | 'imageUrl'>) =>
    form[key].trim() !== initial[key].trim();
  const request: ArchiveUpdateRequest = {
    ...(isChanged('term') ? { term: Number(form.term.trim()) } : {}),
    ...(isChanged('title') ? { title: form.title.trim() } : {}),
    ...(config.hasTeamName && isChanged('teamName')
      ? { team_name: form.teamName.trim() || null }
      : {}),
    ...(isChanged('track') && form.track ? { track: form.track } : {}),
    ...(isChanged('link') ? { links: linksOf(form, type, item.links) } : {}),
    ...(isChanged('contentDate') ? { content_date: form.contentDate || null } : {}),
    ...(config.hasHalf && form.image && form.half ? { half: form.half } : {}),
  };
  return Object.keys(request).length > 0 ? request : null;
}
