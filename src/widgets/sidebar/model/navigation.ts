import { getCurrentTrackLabel } from '@/entities/track/model/track';
import type { UserRole } from '@/entities/user/model/types';

const SIDEBAR_NAV = [
  {
    id: 'content',
    label: '콘텐츠 관리',
    permission: 'CONTENT_MANAGE',
    groups: [
      {
        title: '아카이빙',
        pages: [
          { id: 'content-archive-project', label: '프로젝트' },
          { id: 'content-archive-blog', label: '기술블로그' },
          { id: 'content-archive-photo', label: '활동사진' },
        ],
      },
      {
        title: '소개 및 안내',
        pages: [
          { id: 'content-curriculum', label: '커리큘럼' },
          { id: 'content-faq', label: 'FAQ' },
          { id: 'content-reviews', label: '수료자 후기' },
        ],
      },
    ],
  },
  {
    id: 'recruiting',
    label: '리크루팅 공고',
    permission: 'RECRUITMENT_MANAGE',
    groups: [
      {
        title: '공고 및 문항',
        pages: [
          { id: 'recruiting-posts', label: '모집 공고' },
          { id: 'recruiting-questions', label: '지원서 문항' },
          { id: 'recruiting-preview', label: '지원서 미리보기' },
        ],
      },
      {
        title: '지원자 데이터',
        pages: [
          { id: 'recruiting-csv', label: '지원서 내보내기' },
          { id: 'recruiting-leads', label: '사전 알림 명단' },
        ],
      },
    ],
  },
  {
    id: 'evaluation',
    label: '서류 평가 관리',
    permission: 'EVALUATION',
    groups: [
      { title: '평가 현황', pages: [{ id: 'evaluation-applicants', label: '전체 지원 현황' }] },
      {
        title: '서류 평가',
        pages: [
          { id: 'evaluation-analysis', label: getCurrentTrackLabel('ANALYSIS') },
          { id: 'evaluation-visualization', label: '시각화' },
          { id: 'evaluation-engineering', label: '엔지니어링' },
        ],
      },
      { title: '부원 등록', pages: [{ id: 'evaluation-promote', label: '합격자 부원 등록' }] },
    ],
  },
  {
    id: 'attendance',
    label: '출결 및 점수 시스템',
    permission: 'ATTENDANCE_*',
    groups: [
      {
        title: '출결 관리',
        pages: [
          { id: 'att-session', label: 'BASE Term 출결 관리' },
          { id: 'att-adv', label: 'ADV Term 출결 관리' },
          { id: 'att-study', label: '스터디 출결 관리' },
          { id: 'att-events', label: '행사 출결 관리' },
          { id: 'att-scores', label: '출결 점수 집계' },
        ],
      },
      {
        title: '출결 입력',
        pages: [
          { id: 'att-input-adv', label: 'ADV Term 출결 입력' },
          { id: 'att-input-study', label: '스터디 출결 입력' },
        ],
      },
      {
        title: '설정',
        pages: [
          { id: 'att-hosts', label: '그룹 계정 관리' },
          { id: 'att-rules', label: '출결 규정 관리' },
        ],
      },
    ],
  },
  {
    id: 'system',
    label: '시스템 및 계정',
    permission: 'ACCOUNT_MANAGE',
    groups: [
      {
        title: '계정 및 권한',
        pages: [
          { id: 'system-members', label: '동아리원 명단' },
          { id: 'system-accounts', label: '권한 관리' },
        ],
      },
      {
        title: '운영',
        pages: [{ id: 'system-semesters', label: '반기 관리' }],
      },
      {
        title: '보안',
        pages: [{ id: 'system-audit', label: '감사 로그' }],
      },
    ],
  },
];

export function navigationForRole(currentRole: UserRole) {
  return SIDEBAR_NAV.filter((section) => {
    if (currentRole === 'HOST') {
      return section.id === 'attendance';
    }
    if (currentRole === 'CONTENT_ADMIN') {
      return section.id === 'content';
    }
    return true;
  }).map((section) => {
    if (currentRole === 'HOST' && section.id === 'attendance') {
      return {
        ...section,
        groups: section.groups.filter((g) => g.title === '출결 입력'),
      };
    }
    return section;
  });
}
