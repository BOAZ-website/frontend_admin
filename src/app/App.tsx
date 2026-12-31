import { Activity, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Lock, LogOut, User } from 'lucide-react';

import { EventAttendanceContainer } from '@/pages/attendance-events/ui/EventAttendanceContainer';
import { HostsPage } from '@/pages/attendance-hosts/ui/HostsPage';
import { InputPageContainer } from '@/pages/attendance-input/ui/InputPageContainer';
import { InternalCategoryAttendanceContainer } from '@/pages/attendance-internal-category/ui/InternalCategoryAttendanceContainer';
import { RulesPage } from '@/pages/attendance-rules/ui/RulesPage';
import { ScoresPage } from '@/pages/attendance-scores/ui/ScoresPage';
import type { ArchiveType } from '@/pages/content-archive/model/archiveForm';
import { ArchivingSection } from '@/pages/content-archive/ui/ArchivingSection';
import { CurriculumSection } from '@/pages/content-curriculum/ui/CurriculumSection';
import { FaqSection } from '@/pages/content-faq/ui/FaqSection';
import { ReviewsSection } from '@/pages/content-reviews/ui/ReviewsSection';
import type { TrackType } from '@/pages/recruiting-evaluation/model/types';
import { EvaluationManagePage } from '@/pages/recruiting-evaluation/ui/EvaluationManagePage';
import { RecruitmentManagePage } from '@/pages/recruiting-manage/ui/RecruitmentManagePage';
import { MemberManagementPage } from '@/pages/member-management/ui/MemberManagementPage';
import { AuditLogPage } from '@/pages/system-audit/ui/AuditLogPage';
import { SystemAccountsPage } from '@/pages/system-accounts/ui/SystemAccountsPage';
import { SemesterManagementPage } from '@/pages/system-semesters/ui/SemesterManagementPage';
import { LoginScreen } from '@/widgets/login-modal/ui/LoginScreen';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';
import { isApiError, type ApiError } from '@/shared/api/apiError';
import { PASSWORD_HINT, validatePassword } from '@/shared/lib/inputFormat';
import { FieldError } from '@/shared/ui/field/FieldError';
import { Dialog } from '@/shared/ui/dialog/Dialog';
import { ClearFieldButton } from '@/shared/ui/field/ClearFieldButton';
import { PasswordVisibilityButton } from '@/shared/ui/field/PasswordVisibilityButton';

import { Sidebar } from '@/widgets/sidebar/ui/Sidebar';
import { useAttendanceMeta } from '@/entities/attendance/model/useAttendanceMeta';
import { useCurrentTeams } from '@/entities/study-team/model/useCurrentTeams';
import {
  changeAdminPassword,
  fetchMyAccount,
  fetchMyAccountDetail,
} from '@/entities/admin-account/api/adminAccountApi';
import type { AdminAccount, MyAccount } from '@/entities/admin-account/model/types';
import { GROUP_LEADER_TEAM, SERVICE_OPERATIONS_TEAM } from '@/entities/admin-account/model/teams';
import { trackButtonClassOf } from '@/entities/user/model/trackAccent';
import { trackImageOf } from '@/entities/user/model/trackImage';
import { trackLabelOf } from '@/entities/track/model/track';
import { roleTitleOf } from '@/entities/admin-account/model/roleTitle';
import { logout, restoreSession, withLeaderGroups } from '@/entities/auth/api/authApi';
import type { AuthSession } from '@/entities/auth/model/types';
import type { SemesterDto } from '@/entities/cohort/model/dto';
import type { WeekInfo } from '@/entities/attendance/model/week';
import { useScoreRules } from '@/entities/score-rule/model/useScoreRules';
import type { StudyTeamInfo } from '@/entities/study-team/model/types';
import type { UserRole } from '@/entities/user/model/types';
import type { ActivePage } from '@/shared/config/activePage';
import { isActivePage, PAGE_LABELS } from '@/shared/config/pageLabels';
import { IS_DEV_ACCOUNTS_ENABLED } from '@/shared/config/devAccounts';
import { setAccessToken, setSessionEndedHandler, shouldUseMockApi } from '@/shared/api/client';
import { confirmLeave, DISCARD_INPUT_MESSAGE } from '@/shared/lib/leaveGuard';
import { alertApiError } from '@/shared/lib/alertApiError';
import { errorCodeLine, formatApiError, toLoadFailure } from '@/shared/lib/formatApiError';
import { readStorage, removeStorage, writeStorage } from '@/shared/lib/storage';
import {
  LOGIN_RECORD_KEY,
  TAB_ACCOUNT_KEY,
  TAB_LOGGED_OUT_KEY,
  type LoginRecord,
  accountChangedNotice,
  clearSavedLogin,
  isTabAccountChanged,
  migrateLegacyLogin,
  newLoginId,
  removeLegacyLogin,
  parseLoginRecord,
  serializeLoginRecord,
  shouldRestoreSession,
  restoreNoticeOf,
  shouldClearSessionOnRestoreError,
} from './sessionRestore';
import type { Track } from '@/entities/track/model/track';

import { currentHash } from './legacyPage';

const NO_TEAMS: StudyTeamInfo[] = [];
const NO_SEMESTERS: SemesterDto[] = [];
const NO_TRACKS: Track[] = [];

/** 내 계정 창의 메뉴 줄(비밀번호 변경, 로그아웃). 위에 구분선을 긋고 줄 전체를 누를 수 있다. */
const MY_ACCOUNT_MENU_ROW =
  'flex w-full cursor-pointer items-center gap-3 border-t border-slate-100 py-3 text-sm font-normal text-slate-700 transition-colors hover:text-slate-950';
/** 내 계정 창의 비밀번호 입력칸. 테두리는 세 칸을 묶은 상자가 그린다. */
const MY_PW_INPUT =
  'h-10 w-full bg-transparent py-0 pr-20 pl-3 text-sm text-slate-900 outline-none placeholder:text-slate-500';
/** 새 비밀번호와 확인이 다를 때의 오류. 새 비밀번호를 고치면 이 오류만 지운다(다른 오류는 확인 칸을 고칠 때 지운다). */
const MY_PW_MISMATCH_ERROR = '새 비밀번호와 비밀번호 확인이 일치하지 않습니다.';
/** 내 계정 창의 소속 배지(팀, 부문). */
const MY_ACCOUNT_BADGE =
  'shrink-0 rounded-full border border-slate-200 px-2 text-xs leading-5 font-normal text-slate-500';
const NO_WEEKS: WeekInfo[] = [];

/** 서류 평가 부문 메뉴의 화면 ID. 세 메뉴가 같은 평가 목록을 부문만 바꿔 보여 준다. */
const EVALUATION_TRACK_PAGES: Record<TrackType, ActivePage> = {
  ANALYSIS: 'evaluation-analysis',
  VISUALIZATION: 'evaluation-visualization',
  ENGINEERING: 'evaluation-engineering',
};
const trackOfEvaluationPage = (page: ActivePage): TrackType | undefined =>
  (Object.keys(EVALUATION_TRACK_PAGES) as TrackType[]).find(
    (track) => EVALUATION_TRACK_PAGES[track] === page,
  );

/**
 * 주소(#)의 화면 이름. '#system-accounts/22'처럼 '/' 뒤에 화면 안의 위치(고른 계정 등)를 붙일 수 있어,
 * '/' 앞부분만 화면 이름으로 읽는다.
 */
const pageOfHash = (): string => window.location.hash.replace(/^#/, '').split('/')[0];

/** 주소가 가리키는 화면. 예전 이름이면 주소도 지금 이름으로 고친다. 없는 화면이면 null이다. */
function pageFromHash(): ActivePage | null {
  const hash = `#${currentHash(window.location.hash)}`;
  if (window.location.hash && window.location.hash !== hash) {
    try {
      window.history.replaceState(null, '', hash);
    } catch {
      // 주소 표시줄을 못 바꿔도 화면 전환에는 영향이 없다.
    }
  }
  const [page] = hash.slice(1).split('/');
  return isActivePage(page) ? page : null;
}

const ACTIVE_PAGE_KEY = 'boaz_active_page';

/** 이전 화면 주소(#)를 지운다. */
function clearPageHash(): void {
  if (!window.location.hash) return;
  try {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  } catch {
    // 주소를 바꾸지 못해도 로그인은 계속한다.
  }
}

function getInitialActivePage(): ActivePage {
  const page = pageFromHash();
  if (page) return page;
  const saved = currentHash(readStorage(ACTIVE_PAGE_KEY) ?? '');
  if (isActivePage(saved)) return saved;
  return 'recruiting-posts';
}

/** 로그인 세션의 등급을 화면 진입 역할로 바꾼다. 서비스운영팀 운영진은 콘텐츠 화면으로 들어간다. */
function userRoleOf(session: AuthSession): UserRole {
  if (session.role === 'HOST') return 'HOST';
  if (session.role === 'TEAM')
    return session.teamName === SERVICE_OPERATIONS_TEAM ? 'CONTENT_ADMIN' : 'TEAM';
  return 'SUPER';
}

/**
 * 로그아웃 상태를 남긴다. 저장은 어느 것이든 실패할 수 있어 탭 표식, 공용 기록 지우기(실패하면 로그아웃 값),
 * 이전 버전 키 지우기(로그아웃 때만)를 각각 시도하고,
 * 새로고침 때 세션을 되살릴지는 shouldRestoreSession이 정한다(일부만 성공해도 되살리지 않는다).
 * restoring을 주면(복구 포기) 공용 기록은 그 로그인(아이디와 로그인 고유 값이 같음)의 것일 때만 지운다. 이 탭의 표식은 항상 남긴다.
 */
function clearLoginState(restoring?: LoginRecord | null) {
  writeStorage(TAB_LOGGED_OUT_KEY, 'true', 'session');
  removeStorage(TAB_ACCOUNT_KEY, 'session');
  clearSavedLogin(
    {
      read: () => readStorage(LOGIN_RECORD_KEY),
      remove: () => removeStorage(LOGIN_RECORD_KEY),
      write: (value) => writeStorage(LOGIN_RECORD_KEY, value),
    },
    restoring,
  );
  if (restoring === undefined) removeLegacyLogin({ remove: removeStorage });
}

export default function App() {
  // 점수 규칙의 원본은 DB다. 목록을 API에서 읽고, 규칙 화면에서 바꾸면 다시 읽는다.
  // 점수 계산은 점수 API가 적용 중인 규칙으로 하므로, 출결 화면에 규칙을 내려주지 않는다.
  // 로그인할 때마다 새로 정하는 값(로그인 전·로그아웃 뒤에는 null). 아래 세 조회는 이 값이 바뀔 때 다시 읽는다.
  const [loginKey, setLoginKey] = useState<string | null>(null);
  const {
    rules: scoreRules,
    error: scoreRulesError,
    isLoading: isScoreRulesLoading,
    reload: reloadScoreRules,
  } = useScoreRules(loginKey);

  const [activePage, setActivePage] = useState<ActivePage>(getInitialActivePage);
  // 사이드바 메뉴를 누른 횟수. 바뀌면 행사 출결·서류 평가 화면이 상세를 닫고 목록으로 돌아간다.
  const [listRequest, setListRequest] = useState(0);

  useEffect(() => {
    // 뒤로·앞으로 가기나 주소 입력으로 화면이 바뀔 때도 사이드바처럼 저장하지 않은 입력을 먼저 묻는다.
    const handleHashChange = (event: HashChangeEvent) => {
      const page = pageFromHash();
      if (!page || page === activePage) return;
      // 예전 이름이면 pageFromHash가 고친 주소다. '/' 뒤의 위치(고른 계정 등)까지 그대로 연다.
      const targetUrl = window.location.href;
      let hasMoved = false;
      const goToPage = () => {
        hasMoved = true;
        if (window.location.href !== targetUrl) window.history.pushState(null, '', targetUrl);
        setActivePage(page);
      };
      if (confirmLeave(goToPage)) goToPage();
      // 주소는 이미 바뀌었으므로, 머물면 보던 화면의 주소로 되돌린다.
      else if (!hasMoved) window.history.pushState(null, '', event.oldURL);
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [activePage]);

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => {
    const saved = readStorage('boaz_sidebar_open_v2');
    return saved !== null ? saved === 'true' : true;
  });

  const toggleSidebar = () => {
    setSidebarOpen((prev) => {
      const next = !prev;
      writeStorage('boaz_sidebar_open_v2', String(next));
      return next;
    });
  };

  // Notion-style Ctrl+\ (or Cmd+\) shortcut to toggle sidebar
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === '\\') {
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
  // 각 출결 탭은 열릴 때 자기 데이터를 API로 읽는다. App은 로그인한 HOST의 담당 팀을 찾는 데 쓰는
  // 현재 반기의 스터디·ADV 팀만 API로 읽고, 다른 탭에서 저장하면 다시 읽는다.
  const {
    teams: currentTeams,
    error: teamDbError,
    isInitialLoading: isTeamsInitialLoading,
    reload: refreshTeamState,
  } = useCurrentTeams(loginKey);
  // 반기(현재·다음 반기, 반기 표기, ADV 기수)와 주차 진행 상태는 화면이 계산하지 않고 반기 API에서 받는다.
  const {
    meta: attendanceMeta,
    error: attendanceMetaError,
    reload: reloadAttendanceMeta,
  } = useAttendanceMeta(loginKey);
  const semesters = attendanceMeta?.semesters ?? NO_SEMESTERS;
  const currentSemester = attendanceMeta?.currentSemester ?? null;
  const nextSemester = attendanceMeta?.nextSemester ?? null;
  // 반기 선택 목록은 반기 관리 목록과 같다(같은 반기 API). 출결 기록이 없는 반기도 보인다.
  // 준비 반기는 아직 시작하지 않아 출결 화면에는 넣지 않는다(반기 API가 빼고 준다).
  const semesterCohorts = useMemo(() => semesters.map((semester) => semester.cohort), [semesters]);
  const currentCohort = currentSemester?.cohort ?? null;
  // ADV 팀의 기수는 회원 기수다. 반기마다 ADV를 진행하는 기수(advTerm)가 정해져 있다.
  const advCohorts = useMemo(
    () => semesters.flatMap((semester) => (semester.advTerm === null ? [] : [semester.advTerm])),
    [semesters],
  );
  const advCurrentCohort = currentSemester?.advTerm ?? null;
  /** 활동 기수 → 반기 표기, ADV 기수 → 그 기수가 ADV를 진행하는 반기 표기 */
  // 반기 선택 목록(semesters)에는 다음 반기가 없으므로, 출결 생성 창이 쓰는 다음 반기 표기를 함께 넣는다.
  const labeledSemesters = useMemo(
    () => (nextSemester ? [...semesters, nextSemester] : semesters),
    [semesters, nextSemester],
  );
  const cohortLabels = useMemo(
    () =>
      Object.fromEntries(labeledSemesters.map((semester) => [semester.cohort, semester.semester])),
    [labeledSemesters],
  );
  const advCohortLabels = useMemo(
    () =>
      Object.fromEntries(
        labeledSemesters.flatMap((semester) =>
          semester.advTerm === null ? [] : [[semester.advTerm, semester.semester]],
        ),
      ),
    [labeledSemesters],
  );
  const advTeams = currentTeams ?? NO_TEAMS;
  const tracks = attendanceMeta?.tracks ?? NO_TRACKS;
  // 반기 관리 화면에서 반기를 시작하거나 일정을 바꾸면, 출결 화면이 함께 쓰는 반기·HOST 계정·팀을 다시 읽는다.
  function handleSemesterChanged(): void {
    reloadAttendanceMeta();
    refreshTeamState();
  }
  // 현재 반기의 주차와 진행 상태(semester_weeks). 화면이 쓰는 주차 모양(WeekInfo)으로만 바꾼다.
  const weeks = useMemo<WeekInfo[]>(
    () =>
      attendanceMeta?.weeks.map((week) => ({
        id: `w${week.weekNum}`,
        weekNum: week.weekNum,
        period: week.period,
        label: week.label,
        status: week.status,
      })) ?? NO_WEEKS,
    [attendanceMeta],
  );
  /** 반기 조회에 의존하는 출결 화면 자리. 실패, 불러오는 중, 성공(null) 가운데 하나만 그린다. */
  const semesterNotice = attendanceMetaError ? (
    <LoadFailureNotice
      failure={toLoadFailure(attendanceMetaError)}
      onRetry={reloadAttendanceMeta}
      title="반기 정보를 불러오지 못했습니다."
    />
  ) : !attendanceMeta ? (
    <p role="status" className="py-8 text-center text-xs text-slate-400">
      반기 정보를 불러오는 중입니다.
    </p>
  ) : null;
  /** 팀 조회(담당 팀 찾기)에도 의존하는 출결 입력 화면 자리. 반기 안내가 없을 때만 팀 안내를 낸다. */
  const inputDependencyNotice =
    semesterNotice ??
    (teamDbError ? (
      <LoadFailureNotice
        failure={toLoadFailure(teamDbError)}
        onRetry={refreshTeamState}
        title="팀 정보를 불러오지 못했습니다."
      />
    ) : !currentTeams ? (
      <p role="status" className="py-8 text-center text-xs text-slate-400">
        팀 정보를 불러오는 중입니다.
      </p>
    ) : null);
  /** 반기 정보는 읽었지만 이 화면이 쓰는 진행 반기가 없을 때 안내. */
  const noSemesterNotice = (
    <p className="py-8 text-center text-xs text-slate-400">진행 중인 반기가 없습니다.</p>
  );
  // 개발 모드의 로그인 세션은 임시 API(DB의 admin)가 원본이다. 운영진 계정과 HOST 계정이 같은 표에 있다. 세션이 없으면 로그인 창만 보여 준다.
  // 브라우저에는 아이디와 로그인 고유 값만 남긴다(sessionRestore의 LoginRecord). 비밀번호는 저장하지 않는다.
  // 새로고침하면 임시 API는 저장한 아이디로, 실제 서버는 Refresh Token 쿠키로 세션을 되살린다.
  // 서버 주소가 없는 배포 빌드는 로그인할 수 없다.
  const [session, setSession] = useState<AuthSession | null>(null);
  /** 가장 최근 세션. 비동기 응답이 돌아왔을 때 요청 때의 세션과 같은지 비교하는 데 쓴다. */
  const sessionRef = useRef(session);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);
  // 복구를 시작할 때 읽은 로그인 기록. 복구를 포기할 때 그 사이 다른 탭에서 다시 로그인한 기록을 지우지 않는 데 쓴다.
  // 로그인하면 그 기록으로 바꾸고, 복구를 포기하거나 로그인이 만료돼도 남긴다. 같은 계정으로 다시 로그인하면 보던 화면을, 다른 계정이면 첫 화면을 연다.
  const [returningRecord, setReturningRecord] = useState(() => {
    migrateLegacyLogin({ read: readStorage, remove: removeStorage, write: writeStorage });
    const record = parseLoginRecord(readStorage(LOGIN_RECORD_KEY));
    return shouldRestoreSession({
      record,
      tabLoggedOut: readStorage(TAB_LOGGED_OUT_KEY, 'session'),
    })
      ? record
      : null;
  });
  const returningUsername = returningRecord?.username ?? null;
  const [isRestoringSession, setIsRestoringSession] = useState(
    () => returningUsername !== null && (IS_DEV_ACCOUNTS_ENABLED || !shouldUseMockApi()),
  );
  const [restoreError, setRestoreError] = useState<unknown>(null);
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  /** 로그인은 됐지만 담당 그룹을 읽지 못한 HOST. 다시 시도하면 세션 복구 대신 담당 그룹만 다시 읽는다. */
  const [pendingLogin, setPendingLogin] = useState<{
    session: AuthSession;
    record: LoginRecord;
  } | null>(null);
  /** 복구하지 못하고 로그인 화면으로 온 사유. 로그인에 성공하면 지운다. */
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!session) return;
    writeStorage(ACTIVE_PAGE_KEY, activePage);
    try {
      if (pageOfHash() !== activePage) {
        window.history.replaceState(null, '', `#${activePage}`);
      }
    } catch {
      // 주소 표시줄을 못 바꿔도 화면 전환에는 영향이 없다.
    }
  }, [session, activePage]);
  /** 로그인한 계정이 맡은 그룹(세션의 leaderTeamIds) 중 ADV 팀. ADV 출결 입력 탭이 이 팀을 연다. */
  const hostAdvTeam =
    session?.leaderTeamIds.find((id) => advTeams.some((team) => team.id === id)) ?? '';

  /** 방금 로그인했거나 새로고침으로 계정이 바뀐 HOST의 담당 팀 id. 팀을 읽으면 한 번만 진입 화면을 정하고 비운다. */
  const hostLandingTeamRef = useRef<string | null>(null);
  useEffect(() => {
    const teamId = hostLandingTeamRef.current;
    if (teamId === null || currentTeams === null) return;
    hostLandingTeamRef.current = null;
    if (currentTeams.some((team) => team.id === teamId)) {
      setActivePage((page) => (page === 'att-input-study' ? 'att-input-adv' : page));
    }
  }, [currentTeams]);

  /** 이전 화면 주소를 지우고 그 계정의 역할에 맞는 첫 화면을 연다. */
  function openFirstPage(next: AuthSession) {
    clearPageHash();
    const role = userRoleOf(next);
    if (role === 'HOST') {
      // 담당 팀이 ADV인지는 팀을 읽은 뒤에 안다. 먼저 스터디 입력을 열고 위 effect가 ADV 입력으로 옮긴다.
      hostLandingTeamRef.current = next.leaderTeamIds[0] ?? null;
      setActivePage('att-input-study');
    } else if (role === 'CONTENT_ADMIN') {
      setActivePage('content-archive-project');
    } else if (role === 'SUPER') {
      setActivePage('recruiting');
    } else {
      setActivePage('att-study');
    }
  }

  useEffect(() => {
    if (!isRestoringSession) return;
    let isCancelled = false;
    // 되살리기로 정한 때(shouldRestoreSession)는 저장한 아이디가 있다. 못 읽으면 되살리지 않고 로그인 창으로 둔다.
    // 다시 시도할 때 저장소를 다시 읽지 않는다. 그 사이 다른 탭에서 로그인한 계정으로 바뀌지 않게 처음 아이디로 복구한다.
    const savedRecord = returningRecord;
    if (!savedRecord) {
      setIsRestoringSession(false);
      return;
    }
    restoreSession(savedRecord.username)
      .then((restored) => {
        if (isCancelled) return;
        const isAccountChanged = isTabAccountChanged(
          readStorage(TAB_ACCOUNT_KEY, 'session'),
          restored.accountId,
        );
        // 알리기 전에 기록해 다음 새로고침에서 되풀이하지 않는다.
        writeStorage(TAB_ACCOUNT_KEY, String(restored.accountId), 'session');
        setSession(restored);
        setLoginKey(newLoginId());
        // 담당 그룹을 읽지 못한 채(keepPendingLogin) 새로고침했으면 저장한 화면이 없다.
        const hasSavedPage = readStorage(ACTIVE_PAGE_KEY) !== null || isActivePage(pageOfHash());
        if (isAccountChanged || !hasSavedPage) openFirstPage(restored);
        if (isAccountChanged) window.alert(accountChangedNotice(restored));
      })
      .catch((error: unknown) => {
        if (isCancelled) return;
        // 실제 서버의 쿠키 만료·권한 회수, 임시 API의 계정 거절만 로그인 기록을 정리한다.
        // 네트워크·시간 초과·5xx는 쿠키나 저장한 로그인 상태를 지우지 않고 재시도한다.
        if (shouldClearSessionOnRestoreError(error)) {
          clearLoginState(savedRecord);
          setLoginNotice(restoreNoticeOf(error));
        } else {
          setRestoreError(error);
        }
      })
      .finally(() => {
        if (!isCancelled) setIsRestoringSession(false);
      });
    return () => {
      isCancelled = true;
    };
    // 처음과 사용자가 다시 시도할 때만 복구한다. 로그인·로그아웃은 아래에서 처리한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restoreAttempt]);

  /** 로그인이 끝났다고 이미 물어본 세션. */
  const askedSessionRef = useRef<AuthSession | null>(null);

  /** 로그아웃 요청을 기다리는 중인지. 겹쳐 누른 요청이 늦게 끝나 다시 로그인한 세션을 닫지 않게 한다. */
  const isLoggingOutRef = useRef(false);

  async function handleLogout() {
    if (isLoggingOutRef.current || !window.confirm('로그아웃할까요?')) return;
    isLoggingOutRef.current = true;
    try {
      await logout();
    } catch (error) {
      // 서버의 로그인 정보가 남아 있을 수 있어 로그인 상태로 두고 다시 시도하게 한다.
      window.alert(
        `로그아웃을 마치지 못했습니다. 잠시 후 다시 시도해 주세요.\n\n오류: ${errorCodeLine(error) ?? '알 수 없음'}`,
      );
      return;
    } finally {
      isLoggingOutRef.current = false;
    }
    closeSignedOutSession();
  }

  /** 서버의 로그인이 이미 끝난 뒤(비밀번호 변경, 본인 계정 삭제) 확인 없이 로그아웃한다. */
  async function signOut() {
    try {
      await logout();
    } catch {
      // 갱신할 수 있는 로그인은 서버에 남아 있지 않으므로 로그아웃 요청이 실패해도 로그인 창으로 보낸다.
    }
    closeSignedOutSession();
  }

  function closeSignedOutSession() {
    setReturningRecord(null);
    try {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch {
      // 주소를 바꾸지 못해도 세션은 종료된다.
    }
    // 다른 탭에서 다른 계정으로 로그인했으면 그 계정의 기록은 지우지 않는다.
    const saved = parseLoginRecord(readStorage(LOGIN_RECORD_KEY));
    clearLoginState(saved && saved.username !== session?.username ? null : undefined);
    closeSession();
  }

  /**
   * 열린 탭에서 로그인을 갱신할 수 없게 됐을 때 로그인 화면으로 갈지 묻는다. 한 로그인에 한 번만 묻는다.
   * 주소와 returningRecord는 남겨, 같은 계정으로 다시 로그인하면 보던 화면을 연다.
   */
  function handleSessionEnded(error: ApiError) {
    if (!session || askedSessionRef.current === session) return;
    askedSessionRef.current = session;
    const notice = restoreNoticeOf(error) ?? '로그인이 만료되었습니다. 다시 로그인해 주세요.';
    if (
      !window.confirm(
        `${notice}\n로그인 화면으로 갈까요? 저장하지 않은 내용은 사라집니다.\n취소하면 이 화면에 남습니다. 필요한 내용을 복사한 뒤 로그아웃하고 다시 로그인해 주세요.`,
      )
    ) {
      return;
    }
    clearLoginState(returningRecord);
    setLoginNotice(notice);
    closeSession();
  }
  useEffect(() => {
    setSessionEndedHandler(handleSessionEnded);
    return () => setSessionEndedHandler(null);
  });

  /** 화면의 세션과 계정 정보를 비워 로그인 화면을 연다. */
  function closeSession() {
    setAccessToken(null);
    setSession(null);
    setLoginKey(null);
    hostLandingTeamRef.current = null;
    closeMyProfile();
    setMyAccount(undefined);
    setMyDetail(null);
    hasMyAccountRef.current = false;
  }

  const [showMyProfileModal, setShowMyProfileModal] = useState(false);
  const [myCurrentPw, setMyCurrentPw] = useState('');
  const [myNewPw, setMyNewPw] = useState('');
  const [myConfirmPw, setMyConfirmPw] = useState('');
  /** 글자로 보이게 켠 비밀번호 칸의 id. 칸마다 따로 켜고 끈다. */
  const [visibleMyPwIds, setVisibleMyPwIds] = useState<string[]>([]);
  /** 서버가 거절한 오류(API 오류). 입력 검사 오류는 칸별로 myPwFieldErrors에 둔다. */
  const [myPwError, setMyPwError] = useState('');
  /** 서버 오류가 난 칸의 id(aria-invalid·빨간 표시). myPwError가 비어 있으면 쓰지 않으므로 오류를 지울 때 함께 비우지 않는다. */
  const [myPwInvalidIds, setMyPwInvalidIds] = useState<string[]>([]);
  /** 저장을 눌렀을 때 화면이 찾은 입력 오류(칸 id → 문구). 그 칸을 고칠 때만 지운다. */
  const [myPwFieldErrors, setMyPwFieldErrors] = useState<Partial<Record<string, string>>>({});
  const [isSavingMyPw, setIsSavingMyPw] = useState(false);
  /** 내 계정 창의 비밀번호 변경 칸을 펼쳤는지. 처음에는 접어 두고 "비밀번호 변경" 글자 버튼으로 연다. */
  const [isMyPwOpen, setIsMyPwOpen] = useState(false);
  /** 비밀번호 변경 펼침 버튼. 취소로 접으면 포커스를 이 버튼으로 돌린다. */
  const myPwToggleRef = useRef<HTMLButtonElement>(null);
  /**
   * 내 계정 창을 열 때 읽는 내 계정(GET /api/v1/admin/accounts/me). 읽는 중이면 undefined, 못 읽으면 null.
   * 권한과 표시 이름을 여기서 얻는다(HOST 계정도 읽는다). 못 읽으면 null이며, 읽기 실패는 myAccountError가 따로 알린다.
   * 창을 닫을 때 undefined로 되돌려, 다른 계정으로 다시 로그인해 열어도 이전 계정의 값이 보이지 않게 한다.
   */
  const [myAccount, setMyAccount] = useState<MyAccount | null | undefined>(undefined);
  /** 내 계정 상세(ADMIN-03). 부문·기수(프로필 그림)를 여기서 얻는다. 못 읽으면(HOST 계정 등) null이다. */
  const [myDetail, setMyDetail] = useState<AdminAccount | null>(null);
  /** 내 계정을 읽지 못한 오류. 있으면 알림과 다시 시도 버튼을 보인다. */
  const [myAccountError, setMyAccountError] = useState<unknown>(null);
  /** 다시 시도 버튼을 누를 때마다 늘려 읽기 effect를 다시 돌린다. */
  const [myAccountRetry, setMyAccountRetry] = useState(0);
  const myPermissions =
    myAccount === undefined ? undefined : (myAccount?.effective_permissions ?? null);
  const myTrackImage = trackImageOf(myDetail?.track);
  /** 비밀번호 "변경" 버튼 색. 프로필 캐릭터처럼 부문마다 다르다. */
  const myTrackButtonClass = trackButtonClassOf(myDetail?.track);
  /** 상단바·내 계정 창의 이름. /me의 표시 이름(동명이인 구분값 포함)이고, 읽기 전이나 /me를 못 읽으면 로그인 이름이다. */
  const displayName = myAccount?.display_name ?? session?.name ?? '';
  const hasMyPwFieldError = Object.values(myPwFieldErrors).some(Boolean);
  /** 이름 옆 소속(서비스운영팀, 기획팀, 그룹 리더 등). 등급 코드 대신 보인다. */
  const myTitle = session ? roleTitleOf(session) : null;
  // 로그인하면 한 번 읽어 상단바 이름 앞 부문 캐릭터에 쓰고, 내 계정 창을 열 때마다 다시 읽는다.
  const sessionAccountId = session?.accountId;
  // 한 번 읽은 뒤에는 창을 닫을 때 다시 읽지 않는다. 로그아웃하면 지운다(signOut).
  const hasMyAccountRef = useRef(false);
  useEffect(() => {
    if (sessionAccountId === undefined) return;
    if (!showMyProfileModal && hasMyAccountRef.current) return;
    let isCancelled = false;
    setMyAccountError(null);
    fetchMyAccount()
      .then(async (me) => {
        // 상세를 못 읽어도 권한·이름은 /me로 보인다. 부문 그림만 빠지고, 권한 없음(403)이 아니면 알린다.
        // HOST 계정은 본인 상세도 읽을 권한이 없어(ADMIN-03 403) 요청하지 않는다.
        let detail: AdminAccount | null = null;
        let detailError: unknown = null;
        if (me.team_name !== GROUP_LEADER_TEAM) {
          try {
            detail = await fetchMyAccountDetail(me.admin_id);
          } catch (error) {
            detailError = error;
          }
        }
        if (isCancelled) return;
        hasMyAccountRef.current = true;
        setMyAccount(me);
        setMyDetail(detail);
        setMyAccountError(detailError);
      })
      .catch((error: unknown) => {
        // 권한을 못 읽으면 계정 정보는 숨기고, 비밀번호 변경 가능 여부는 서버 판정에 맡긴다.
        if (!isCancelled) {
          setMyAccount(null);
          setMyAccountError(error);
        }
      });
    return () => {
      isCancelled = true;
    };
  }, [sessionAccountId, showMyProfileModal, myAccountRetry]);
  /**
   * 본인 비밀번호 변경은 "본인 계정 정보 수정" 또는 "타 계정 정보 수정" 권한(백엔드 ADMIN-06).
   * 읽는 중에는 칸을 숨기고, 권한을 못 읽었으면 칸을 보이고 서버 판정에 맡긴다.
   */
  const canWriteSelf =
    myPermissions !== undefined &&
    (myPermissions === null ||
      myPermissions.includes('ADMIN_ACCOUNT_SELF_WRITE') ||
      myPermissions.includes('ADMIN_ACCOUNT_WRITE'));
  /** 이름·아이디·소속 영역은 "본인 계정 정보 조회" 권한이 있을 때만 보인다. */
  const canReadSelf = myPermissions?.includes('ADMIN_ACCOUNT_SELF_READ') ?? false;
  // 내 계정을 읽기 전·실패(null)에는 다른 권한 검사(canWriteSelf)처럼 버튼을 숨기지 않는다. 서버가 403으로 막는다.
  const canWriteGroups =
    myPermissions === undefined ||
    myPermissions === null ||
    myPermissions.includes('ATTENDANCE_GROUP_WRITE');

  /** 새로고침해도 되살아나게 로그인 기록을 남긴다. */
  function saveLogin(next: AuthSession): LoginRecord {
    // 탭 표식을 못 지우면 재로그인 뒤 새로고침에서 복원되지 않고 다시 로그인한다. 안전한 쪽이라 의도한 동작이다.
    removeStorage(TAB_LOGGED_OUT_KEY, 'session');
    writeStorage(TAB_ACCOUNT_KEY, String(next.accountId), 'session');
    const record = { username: next.username, loginId: newLoginId() };
    writeStorage(LOGIN_RECORD_KEY, serializeLoginRecord(record));
    return record;
  }

  /** 로그인한 뒤 보던 화면(같은 계정)이나 주소의 화면을 그대로 여는지. 아니면 첫 화면을 연다. */
  const keepsPage = (next: AuthSession): boolean =>
    returningUsername === next.username ||
    (returningUsername === null && isActivePage(pageOfHash()));

  function openSession(next: AuthSession, record: LoginRecord) {
    setSession(next);
    setLoginKey(newLoginId());
    setLoginNotice(null);
    setPendingLogin(null);
    setReturningRecord(record);
    if (!keepsPage(next)) openFirstPage(next);
  }

  /** 담당 그룹을 읽지 못한 로그인을 남기고 다시 시도 화면을 연다. 여기서 새로고침해도 이전 계정의 화면이 열리지 않게 한다. */
  function keepPendingLogin(next: AuthSession, error: unknown) {
    if (!keepsPage(next)) {
      clearPageHash();
      removeStorage(ACTIVE_PAGE_KEY);
    }
    setPendingLogin({ session: next, record: saveLogin(next) });
    setRestoreError(error);
  }

  /** 로그인 창이 기다리는 동안 담당 그룹까지 읽고 화면을 연다. 401은 로그인 창이 오류로 보인다. */
  async function handleLoginSuccess(next: AuthSession): Promise<void> {
    let ready: AuthSession;
    try {
      ready = await withLeaderGroups(next);
    } catch (error) {
      if (shouldClearSessionOnRestoreError(error)) throw error;
      keepPendingLogin(next, error);
      return;
    }
    openSession(ready, saveLogin(ready));
  }

  /** 다시 시도 화면에서 담당 그룹만 다시 읽는다. */
  async function retryPendingLogin({ session: next, record }: NonNullable<typeof pendingLogin>) {
    try {
      openSession(await withLeaderGroups(next), record);
    } catch (error) {
      if (shouldClearSessionOnRestoreError(error)) {
        clearLoginState(record);
        setPendingLogin(null);
        setLoginNotice(restoreNoticeOf(error));
      } else {
        setRestoreError(error);
      }
    }
    setIsRestoringSession(false);
  }

  /** 비밀번호 변경 칸을 접고 입력을 비운다(내 계정 창의 "비밀번호 변경" 접기·취소). */
  function collapseMyPassword() {
    setIsMyPwOpen(false);
    setMyCurrentPw('');
    setMyNewPw('');
    setMyConfirmPw('');
    setMyPwError('');
    setMyPwFieldErrors({});
    setVisibleMyPwIds([]);
  }

  /** 바닥글의 취소: 비밀번호 칸을 접고, 키보드 사용자가 제자리에 있도록 펼침 버튼으로 포커스를 돌린다. */
  function cancelMyPassword() {
    // 저장 요청은 이미 보냈으므로 접어도 취소되지 않는다. 결과가 나올 때까지 막는다.
    if (isSavingMyPw) return;
    collapseMyPassword();
    window.setTimeout(() => myPwToggleRef.current?.focus());
  }

  /** 내 계정 창을 연다. 앞서 계정 정보를 못 읽었으면(null) 다시 읽는 동안 비밀번호 변경 칸을 숨기도록 "읽는 중"으로 되돌린다. */
  function openMyProfile() {
    if (myAccount === null) setMyAccount(undefined);
    setShowMyProfileModal(true);
  }

  function closeMyProfile() {
    setShowMyProfileModal(false);
    // 상단바의 부문 캐릭터가 계속 쓰므로 계정 정보는 지우지 않는다.
    setMyAccountError(null);
    collapseMyPassword();
  }

  /** 닫기 버튼·Escape·바깥 누르기. 입력한 비밀번호가 있으면 먼저 확인한다(R12-14). 저장 중에는 닫지 않는다(닫아도 변경은 취소되지 않음). */
  function requestCloseMyProfile() {
    if (isSavingMyPw) return;
    const hasInput = myCurrentPw !== '' || myNewPw !== '' || myConfirmPw !== '';
    if (hasInput && !window.confirm(DISCARD_INPUT_MESSAGE)) return;
    closeMyProfile();
  }

  /**
   * 본인 비밀번호를 바꾼다(운영진·HOST 계정). 현재 비밀번호는 서버가 확인한다.
   * 바꾸면 백엔드가 그 계정의 로그인(리프레시 토큰)을 지우므로(ADMIN-06), 알린 뒤 로그아웃해 다시 로그인하게 한다.
   */
  async function handleSaveMyPassword() {
    setMyPwError('');
    if (!session) return;
    const requestSession = session;
    // 현재 비밀번호는 빈 값만 막고(예전 비밀번호는 규칙 이전의 것일 수 있다), 새 비밀번호는 규칙까지 검사한다.
    // 비밀번호는 앞뒤 공백도 그대로 검사하고 보낸다.
    const found: Partial<Record<string, string>> = {};
    if (!myCurrentPw) found['my-current-pw'] = '현재 비밀번호를 입력해 주세요.';
    if (!myNewPw) found['my-new-pw'] = '새 비밀번호를 입력해 주세요.';
    else {
      const ruleError = validatePassword(myNewPw);
      if (ruleError) found['my-new-pw'] = ruleError;
    }
    if (!myConfirmPw) found['my-confirm-pw'] = '새 비밀번호 확인을 입력해 주세요.';
    else if (myNewPw !== myConfirmPw) {
      found['my-confirm-pw'] = MY_PW_MISMATCH_ERROR;
    }
    setMyPwFieldErrors(found);
    const firstInvalidId = ['my-current-pw', 'my-new-pw', 'my-confirm-pw'].find((id) => found[id]);
    if (firstInvalidId) {
      document.getElementById(firstInvalidId)?.focus();
      return;
    }
    setIsSavingMyPw(true);
    try {
      await changeAdminPassword(requestSession.accountId, {
        current_password: myCurrentPw,
        new_password: myNewPw,
      });
    } catch (error) {
      setIsSavingMyPw(false);
      if (sessionRef.current !== requestSession) return;
      setMyPwInvalidIds(
        isApiError(error, { code: 'INVALID_CURRENT_PASSWORD' }) ? ['my-current-pw'] : [],
      );
      // 현재 비밀번호·입력값을 거절한 것만 창 안에 보이고(#93 예외), 그 밖의 실패는 알림창으로 알린다.
      if (
        isApiError(error, { code: 'INVALID_CURRENT_PASSWORD' }) ||
        isApiError(error, { code: 'INVALID_INPUT_VALUE' })
      ) {
        setMyPwError(formatApiError(error));
      } else {
        alertApiError(error);
      }
      document.getElementById('my-current-pw')?.focus();
      return;
    }
    setIsSavingMyPw(false);
    // 응답을 기다리는 사이 세션이 바뀌었으면(로그아웃·다른 계정 로그인) 알림·로그아웃·닫기를 하지 않는다.
    if (sessionRef.current !== requestSession) return;
    closeMyProfile();
    window.alert('비밀번호를 바꿨습니다. 새 비밀번호로 다시 로그인해 주세요.');
    await signOut();
  }

  const isRecruiting = Boolean(activePage?.startsWith('recruiting'));
  const isEvaluation = Boolean(activePage?.startsWith('evaluation'));
  const isContentPage = Boolean(activePage?.startsWith('content'));
  const isAttendancePage = Boolean(activePage?.startsWith('att-'));
  // 아카이빙 세 종류는 한 화면을 같이 쓴다. 종류를 바꿔도 다시 만들지 않아 깜빡이지 않는다.
  const archiveType: ArchiveType | null =
    activePage === 'content-archive-blog'
      ? 'blog'
      : activePage === 'content-archive-photo'
        ? 'photo'
        : activePage === 'content-archive-project' || activePage === 'content'
          ? 'project'
          : null;
  const isSystemPage = Boolean(activePage?.startsWith('system'));

  if (restoreError) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LoadFailureNotice
          failure={toLoadFailure(restoreError)}
          title="로그인 상태를 확인하지 못했습니다."
          secondaryAction={{
            label: '로그인 화면으로',
            onClick: () => {
              clearLoginState(pendingLogin?.record ?? returningRecord);
              setAccessToken(null);
              setPendingLogin(null);
              setRestoreError(null);
              setIsRestoringSession(false);
            },
          }}
          onRetry={() => {
            setRestoreError(null);
            setIsRestoringSession(true);
            if (pendingLogin) void retryPendingLogin(pendingLogin);
            else setRestoreAttempt((attempt) => attempt + 1);
          }}
        />
      </div>
    );
  }

  if (isRestoringSession || isTeamsInitialLoading) {
    return (
      // 금방 끝나는 로딩에서 글자가 잠깐 비쳤다 사라지며 깜빡이지 않게, 0.4초 뒤에 서서히 보인다.
      <div className="flex h-screen items-center justify-center text-sm text-slate-500">
        <span className="appear-fade [animation-delay:400ms]">데이터를 불러오는 중...</span>
      </div>
    );
  }

  // 로그인 전·로그아웃 뒤에는 어떤 화면도 열지 않고 로그인 화면만 둔다.
  if (!session) return <LoginScreen onLoginSuccess={handleLoginSuccess} notice={loginNotice} />;
  const currentRole = userRoleOf(session);
  const handlePageChange = (page: ActivePage) => {
    // 이미 열려 있는 행사 출결·서류 평가 메뉴를 다시 누르면 목록으로 돌아가게 알린다.
    const isListPage = page === 'att-events' || page.startsWith('evaluation');
    if (page === activePage && !isListPage) return;
    const goToPage = () => {
      setListRequest((count) => count + 1);
      if (pageOfHash() !== page) {
        try {
          window.history.pushState(null, '', `#${page}`);
        } catch {
          // 화면 전환은 주소를 기록하지 못해도 계속한다.
        }
      }
      setActivePage(page);
    };
    // 저장하지 않은 수정 내용이 있는 화면이면 옮기기 전에 묻는다(취소하면 머문다).
    // 저장 결과를 기다리는 화면(서류 평가)은 저장에 성공한 뒤 goToPage를 부른다.
    if (confirmLeave(goToPage)) goToPage();
  };

  return (
    <div className="flex h-screen overflow-hidden bg-[#f8fafc]">
      <Sidebar
        activePage={activePage}
        onChange={handlePageChange}
        open={sidebarOpen}
        onToggle={toggleSidebar}
        currentRole={currentRole}
      />

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[#f8fafc]">
        {/* Topbar. 사이드바를 접으면 왼쪽 위에 ☰가 고정되므로(Sidebar) 그만큼 비우고 화면 경로를 보인다(E6). */}
        <header
          className={`h-14 shrink-0 flex items-center justify-between gap-4 pr-6 bg-white border-b border-slate-200/80 select-none z-10 ${
            sidebarOpen ? 'pl-6' : 'pl-14'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {!sidebarOpen && (
              <div className="flex items-center gap-2 text-xs">
                {isRecruiting && (
                  <>
                    <span className="font-normal text-slate-500">리크루팅</span>
                    <ChevronRight size={12} className="text-slate-500 stroke-[2]" />
                  </>
                )}
                {isEvaluation && (
                  <>
                    <span className="font-normal text-slate-500">서류 평가</span>
                    <ChevronRight size={12} className="text-slate-500 stroke-[2]" />
                  </>
                )}
                {isContentPage && (
                  <>
                    <span className="font-normal text-slate-500">콘텐츠 관리</span>
                    <ChevronRight size={12} className="text-slate-500 stroke-[2]" />
                  </>
                )}
                {isAttendancePage && (
                  <>
                    <span className="font-normal text-slate-500">출결 관리</span>
                    <ChevronRight size={12} className="text-slate-500 stroke-[2]" />
                  </>
                )}
                {isSystemPage && (
                  <>
                    <span className="font-normal text-slate-500">시스템 및 계정</span>
                    <ChevronRight size={12} className="text-slate-500 stroke-[2]" />
                  </>
                )}
                <span className="text-slate-900 font-semibold tracking-tight">
                  {PAGE_LABELS[activePage] || '관리자 콘솔'}
                </span>
              </div>
            )}
          </div>

          {/* 이름 앞에 본인 부문 캐릭터를 둔다(서류 평가 앱과 같음). 부문이 없으면 사람 아이콘. 이름을 누르면 내 계정 창이 열린다. */}
          <div className="flex shrink-0 items-center gap-2 select-none">
            <button
              type="button"
              onClick={openMyProfile}
              className="flex cursor-pointer items-center gap-2 rounded-sm text-lg font-bold text-slate-900 transition-colors hover:text-slate-700"
              title="내 계정 정보"
            >
              {myTrackImage ? (
                <img
                  src={myTrackImage}
                  alt=""
                  width={26}
                  height={26}
                  className="size-[26px] rounded-full border border-slate-100/80 bg-white object-contain p-[2px] shadow-2xs"
                />
              ) : (
                <User size={18} className="text-slate-700" aria-hidden="true" />
              )}
              <span>{displayName}</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="cursor-pointer rounded-sm px-1 text-sm text-slate-600 transition-colors hover:text-slate-900 focus-visible:bg-slate-100/70 focus-visible:ring-1! focus-visible:ring-slate-400"
            >
              로그아웃
            </button>
          </div>
        </header>

        {/* Content Main Body */}
        <main className="flex-1 overflow-y-auto overscroll-y-none px-8 py-7">
          {/* 1. Recruiting Management */}
          {isRecruiting && (
            <RecruitmentManagePage
              initialTab={
                activePage === 'recruiting-questions'
                  ? 'questions'
                  : activePage === 'recruiting-preview'
                    ? 'preview'
                    : activePage === 'recruiting-csv'
                      ? 'csv'
                      : activePage === 'recruiting-leads'
                        ? 'leads'
                        : 'posts'
              }
            />
          )}

          {/* 2. Evaluation Management */}
          {isEvaluation && (
            <EvaluationManagePage
              listRequest={listRequest}
              initialTab={
                trackOfEvaluationPage(activePage)
                  ? 'my'
                  : activePage === 'evaluation-promote'
                    ? 'promotions'
                    : 'applicants'
              }
              track={trackOfEvaluationPage(activePage) ?? 'ANALYSIS'}
              onOpenTrack={(track) => setActivePage(EVALUATION_TRACK_PAGES[track])}
            />
          )}

          {/* 3. Content Management */}
          {archiveType && <ArchivingSection type={archiveType} />}
          {activePage === 'content-faq' && <FaqSection />}
          {activePage === 'content-curriculum' && <CurriculumSection />}
          {activePage === 'content-reviews' && <ReviewsSection />}

          {/* 4. Attendance Management */}
          <Activity mode={activePage === 'att-session' ? 'visible' : 'hidden'}>
            {semesterNotice ??
              (currentCohort === null ? (
                noSemesterNotice
              ) : (
                <InternalCategoryAttendanceContainer
                  category="SESSION"
                  semesters={semesters}
                  weeks={weeks}
                  cohorts={semesterCohorts}
                  currentCohort={currentCohort}
                  cohortLabels={cohortLabels}
                  tracks={tracks}
                  onDataChanged={refreshTeamState}
                />
              ))}
          </Activity>
          <Activity mode={activePage === 'att-adv' ? 'visible' : 'hidden'}>
            {semesterNotice ??
              (advCurrentCohort === null ? (
                noSemesterNotice
              ) : (
                <InternalCategoryAttendanceContainer
                  category="ADV"
                  semesters={semesters}
                  weeks={weeks}
                  cohorts={advCohorts}
                  currentCohort={advCurrentCohort}
                  cohortLabels={advCohortLabels}
                  tracks={tracks}
                  canWriteGroups={canWriteGroups}
                  onDataChanged={refreshTeamState}
                />
              ))}
          </Activity>
          <Activity mode={activePage === 'att-study' ? 'visible' : 'hidden'}>
            {semesterNotice ??
              (currentCohort === null ? (
                noSemesterNotice
              ) : (
                <InternalCategoryAttendanceContainer
                  category="STUDY"
                  semesters={semesters}
                  weeks={weeks}
                  cohorts={semesterCohorts}
                  currentCohort={currentCohort}
                  cohortLabels={cohortLabels}
                  tracks={tracks}
                  canWriteGroups={canWriteGroups}
                  canWriteStudy={myPermissions?.includes('ATTENDANCE_STUDY_WRITE') ?? false}
                  onDataChanged={refreshTeamState}
                />
              ))}
          </Activity>
          {activePage === 'att-events' &&
            (semesterNotice ??
              (currentCohort === null ? (
                noSemesterNotice
              ) : (
                <EventAttendanceContainer
                  cohorts={semesterCohorts}
                  currentCohort={currentCohort}
                  cohortLabels={cohortLabels}
                  listRequest={listRequest}
                />
              )))}
          <Activity mode={activePage === 'att-scores' ? 'visible' : 'hidden'}>
            <ScoresPage semesters={semesters} currentCohort={currentCohort} />
          </Activity>
          {(activePage === 'att-input' ||
            activePage === 'att-input-adv' ||
            activePage === 'att-input-study') &&
            (inputDependencyNotice ?? (
              <InputPageContainer
                key={activePage}
                pageTitle={
                  activePage === 'att-input-study' ? '스터디 출결 입력' : 'ADV Term 출결 입력'
                }
                canWriteStudyEntry={
                  myPermissions?.includes('ATTENDANCE_STUDY_ENTRY_OWN_GROUP_WRITE') ?? false
                }
                currentHostTeam={hostAdvTeam}
                currentRole={currentRole}
                weeks={weeks}
                currentWeekNum={currentSemester?.currentWeekNum ?? null}
                currentPeriod={currentSemester?.currentPeriod ?? null}
                advLeaderEntryFromWeek={currentSemester?.advLeaderEntryFromWeek ?? null}
                currentCohort={currentCohort}
                onDataChanged={refreshTeamState}
              />
            ))}
          {activePage === 'att-hosts' && <HostsPage onDataChanged={refreshTeamState} />}
          {activePage === 'att-rules' && (
            <RulesPage
              rules={scoreRules}
              error={scoreRulesError}
              isLoading={isScoreRulesLoading}
              onRulesChanged={reloadScoreRules}
            />
          )}

          {/* 5. System Section */}
          {activePage === 'system-members' && <MemberManagementPage />}
          {activePage === 'system-audit' && (
            <AuditLogPage
              onOpenMember={(userId) => {
                // 동아리원 관리는 주소 '#system-members/member/<회원 id>'로 그 사람의 행을 찾아 보여 준다.
                window.history.replaceState(
                  null,
                  '',
                  `#system-members/member/${encodeURIComponent(userId)}`,
                );
                setActivePage('system-members');
              }}
              onOpenPermissions={(userId) => {
                // 권한 관리 화면은 주소 '#system-accounts/<회원 id>'로 그 사람의 권한 편집 창을 연 채 시작한다.
                window.history.replaceState(
                  null,
                  '',
                  `#system-accounts/${encodeURIComponent(userId)}`,
                );
                setActivePage('system-accounts');
              }}
            />
          )}
          {(activePage === 'system' || activePage === 'system-accounts') && (
            <SystemAccountsPage onSelfDeleted={() => void signOut()} />
          )}
          {activePage === 'system-semesters' && (
            <SemesterManagementPage onSemesterChanged={handleSemesterChanged} />
          )}
        </main>
      </div>

      {/* 내 계정 정보와 비밀번호 변경 */}
      {showMyProfileModal && session && (
        <Dialog
          // 제목 "내 계정"은 화면에 보이지 않게 두고 창 이름(화면 읽기 프로그램)으로만 쓴다. 계정 정보가 창 맨 위에 온다.
          title={<span className="sr-only">내 계정</span>}
          width="md"
          headerDivider={false}
          onClose={requestCloseMyProfile}
          closeLabel="내 계정 창 닫기"
        >
          {/* 위에 누구인지(사진·이름·아이디·소속 배지), 아래에 메뉴 줄(비밀번호 변경·로그아웃). */}
          {/* 보이는 제목이 없어 빈 머리글 줄(닫기 버튼 높이)만큼 위로 당긴다. 오른쪽은 닫기 버튼 자리를 비운다. */}
          <div className={canReadSelf && !myAccountError ? '-mt-14' : undefined}>
            {Boolean(myAccountError) && (
              <div
                role="alert"
                className="mb-3 flex items-center justify-between gap-3 rounded-sm bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                <span>
                  내 계정 정보를 불러오지 못했습니다.
                  <span className="block">{errorCodeLine(myAccountError)}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setMyAccountRetry((count) => count + 1)}
                  className="shrink-0 cursor-pointer rounded-sm px-2 py-1 font-semibold underline hover:bg-red-100"
                >
                  다시 시도
                </button>
              </div>
            )}
            {canReadSelf && (
              <div className="flex items-center gap-4 pr-10 pb-4">
                {/* 부문이 있으면 무조건 그 부문 캐릭터(분석·시각화·엔지니어링, trackImage.ts), 부문을 모르면(HOST 등) 이름 첫 글자. 장식이라 alt를 비운다. */}
                {myTrackImage ? (
                  <img
                    src={myTrackImage}
                    alt=""
                    width={56}
                    height={56}
                    className="size-14 shrink-0 rounded-full border border-slate-200 bg-white object-contain p-2"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="flex size-14 shrink-0 items-center justify-center rounded-full bg-slate-100 text-lg font-semibold text-slate-600"
                  >
                    {/* 계정을 읽는 동안은 비워 둔다. 부문이 있으면 곧 캐릭터로 바뀌므로 첫 글자를 잠깐 보이지 않게 한다. */}
                    {myAccount !== undefined && displayName.slice(0, 1)}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  {/* 첫 줄은 이름과 소속 배지(팀·부문), 둘째 줄은 아이디. */}
                  <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
                    <span className="mr-1.5 truncate text-lg font-bold text-slate-900">
                      {displayName}
                    </span>
                    {myTitle && <span className={MY_ACCOUNT_BADGE}>{myTitle}</span>}
                    {myDetail?.track && (
                      <span className={MY_ACCOUNT_BADGE}>
                        {trackLabelOf(myDetail.track, myDetail.term)}
                      </span>
                    )}
                  </p>
                  <p className="mt-1 truncate text-xs text-slate-500">{session.username}</p>
                </div>
              </div>
            )}

            {/* 메뉴 줄. 줄마다 위에 구분선을 긋는다. */}
            {/* HOST 계정도 admin 표에 있어 운영진 계정과 같은 API로 본인 비밀번호를 바꾼다. */}
            {!canWriteSelf && myPermissions !== undefined && (
              <p className="flex items-center gap-3 border-t border-slate-100 py-3 text-sm text-slate-400">
                <Lock size={16} aria-hidden="true" />
                본인 비밀번호를 바꿀 권한이 없습니다.
              </p>
            )}
            {canWriteSelf && (
              <button
                ref={myPwToggleRef}
                type="button"
                onClick={() => (isMyPwOpen ? cancelMyPassword() : setIsMyPwOpen(true))}
                aria-expanded={isMyPwOpen}
                aria-controls="my-password-form"
                className={MY_ACCOUNT_MENU_ROW}
              >
                <Lock size={16} aria-hidden="true" className="text-slate-500" />
                <span className="flex-1 text-left">비밀번호 변경</span>
                {/* 펼치면 화살표가 아래를 향한다. */}
                <ChevronRight
                  size={16}
                  aria-hidden="true"
                  className={`text-slate-400 transition-transform ${isMyPwOpen ? 'rotate-90' : ''}`}
                />
              </button>
            )}
            {isMyPwOpen && (
              // 펼친 입력칸은 "비밀번호 변경" 글자 시작에 맞춰 들여 써서 그 줄에 딸린 것으로 보이게 한다.
              <div className="ml-7 pb-4">
                <form
                  id="my-password-form"
                  noValidate
                  className="space-y-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void handleSaveMyPassword();
                  }}
                >
                  {/* 세 칸을 테두리 하나로 묶고 가로선으로 나눈다. 칸 이름은 안내 글자(placeholder)로 보이고, 화면 읽기용 라벨은 숨긴다. */}
                  <div
                    className={`divide-y divide-slate-200 overflow-hidden rounded-sm border bg-white transition-colors ${hasMyPwFieldError || (myPwError && myPwInvalidIds.length > 0) ? 'border-red-600' : 'border-slate-500 focus-within:border-slate-700'}`}
                  >
                    {[
                      {
                        id: 'my-current-pw',
                        label: '현재 비밀번호',
                        value: myCurrentPw,
                        onChange: setMyCurrentPw,
                        autoComplete: 'current-password',
                        hint: false,
                      },
                      {
                        id: 'my-new-pw',
                        label: '새 비밀번호',
                        value: myNewPw,
                        onChange: setMyNewPw,
                        // 'new-password'면 크롬이 누르자마자 비밀번호 생성을 띄운다. 끄려고 off를 쓴다.
                        autoComplete: 'off',
                        // 백엔드 ADMIN-06의 비밀번호 규칙 안내(상자 아래 문구)를 이 칸에 연결한다.
                        hint: true,
                      },
                      {
                        id: 'my-confirm-pw',
                        label: '새 비밀번호 확인',
                        value: myConfirmPw,
                        onChange: setMyConfirmPw,
                        autoComplete: 'off',
                        hint: false,
                      },
                    ].map((field) => (
                      // 칸마다 오른쪽 끝에 보기·지우기 버튼을 둔다(로그인 창과 같다).
                      // 오류가 난 칸은 옅은 빨간 바탕과 왼쪽 빨간 줄로 표시한다(바탕만으로는 흰 바탕과 잘 구분되지 않는다).
                      <div
                        key={field.id}
                        className={`relative ${myPwFieldErrors[field.id] || (myPwError && myPwInvalidIds.includes(field.id)) ? 'bg-red-50 shadow-[inset_3px_0_0_var(--color-red-500)]' : ''}`}
                      >
                        <label htmlFor={field.id} className="sr-only">
                          {field.label}
                        </label>
                        <div className="relative">
                          <input
                            id={field.id}
                            type={visibleMyPwIds.includes(field.id) ? 'text' : 'password'}
                            autoComplete={field.autoComplete}
                            value={field.value}
                            onChange={(event) => {
                              field.onChange(event.target.value);
                              // 그 칸을 고칠 때만 그 칸의 오류를 지운다. 칸에 포커스만 가서는 지우지 않아,
                              // 화면 낭독기 사용자가 칸으로 돌아왔을 때 오류를 다시 들을 수 있다.
                              setMyPwError('');
                              setMyPwFieldErrors((prev) => ({
                                ...prev,
                                [field.id]: undefined,
                                // 새 비밀번호를 고치면 예전 값과 비교한 "일치하지 않음" 오류는 낡은 것이라 함께 지운다.
                                ...(field.id === 'my-new-pw' &&
                                prev['my-confirm-pw'] === MY_PW_MISMATCH_ERROR
                                  ? { 'my-confirm-pw': undefined }
                                  : {}),
                              }));
                            }}
                            aria-invalid={
                              Boolean(myPwFieldErrors[field.id]) ||
                              (myPwError !== '' && myPwInvalidIds.includes(field.id))
                            }
                            placeholder={field.label}
                            aria-describedby={
                              [
                                field.hint && 'my-new-pw-hint',
                                myPwFieldErrors[field.id] && `${field.id}-error`,
                                myPwError && myPwInvalidIds.includes(field.id) && 'my-pw-error',
                              ]
                                .filter(Boolean)
                                .join(' ') || undefined
                            }
                            // 펼치자마자 현재 비밀번호를 입력하게 첫 칸에 포커스를 둔다.
                            autoFocus={field.id === 'my-current-pw'}
                            className={MY_PW_INPUT}
                          />
                          <div className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center">
                            <PasswordVisibilityButton
                              isVisible={visibleMyPwIds.includes(field.id)}
                              onToggle={() =>
                                setVisibleMyPwIds((ids) =>
                                  ids.includes(field.id)
                                    ? ids.filter((id) => id !== field.id)
                                    : [...ids, field.id],
                                )
                              }
                              controls={field.id}
                              label={field.label}
                            />
                            {field.value && (
                              <ClearFieldButton
                                label={`${field.label} 지우기`}
                                onClear={() => {
                                  field.onChange('');
                                  document.getElementById(field.id)?.focus();
                                }}
                              />
                            )}
                          </div>
                        </div>
                        {myPwFieldErrors[field.id] && (
                          <div className="px-3 pb-1.5">
                            <FieldError
                              id={`${field.id}-error`}
                              error={myPwFieldErrors[field.id]}
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  {/* 칸별 입력 오류는 각 칸 아래(위 상자 안)에 보인다. 여기는 평소 비밀번호 규칙 안내이고,
                      서버가 비밀번호·입력값을 거절한 오류(#93 예외)가 나면 같은 자리에 그 문구를 보인다. */}
                  {/* 두 문구를 한 격자 칸에 겹쳐 둔다. 오류 영역(role="alert")이 늘 있어야 화면 낭독기가 바뀐 내용을 읽고,
                      새 비밀번호 칸의 aria-describedby도 사라지지 않는 안내를 가리킨다. 칸 높이는 더 긴 쪽을 따라 아래 버튼을 덮지 않는다. */}
                  <div className="grid">
                    <p
                      id="my-new-pw-hint"
                      className={`[grid-area:1/1] text-xs leading-4 break-keep text-slate-500 ${myPwError ? 'invisible' : ''}`}
                    >
                      {PASSWORD_HINT}
                    </p>
                    <div role="alert" className="[grid-area:1/1] break-keep">
                      <p
                        id="my-pw-error"
                        className="text-xs leading-4 whitespace-pre-line text-red-600"
                      >
                        {myPwError}
                      </p>
                    </div>
                  </div>
                  {/* 취소·변경 두 버튼이 위 묶음 상자와 같은 폭을 반씩 나눈다. */}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={cancelMyPassword}
                      disabled={isSavingMyPw}
                      className="h-10 cursor-pointer rounded-sm bg-slate-100 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      취소
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingMyPw}
                      aria-busy={isSavingMyPw}
                      className={`h-10 cursor-pointer rounded-sm text-sm font-bold transition-colors ${myTrackButtonClass} disabled:cursor-not-allowed disabled:opacity-50`}
                    >
                      {isSavingMyPw ? '변경 중…' : '변경'}
                    </button>
                  </div>
                </form>
              </div>
            )}
            {/* 로그아웃(POST /api/v1/auth/admin/logout). 화면 위 로그아웃과 같다. */}
            <button
              type="button"
              onClick={() => void handleLogout()}
              className={MY_ACCOUNT_MENU_ROW}
            >
              <LogOut size={16} aria-hidden="true" className="text-slate-500" />
              <span className="flex-1 text-left">로그아웃</span>
            </button>
          </div>
        </Dialog>
      )}

      {/* Login Modal */}
    </div>
  );
}
