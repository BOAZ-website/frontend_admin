/**
 * 업무상 "오늘"을 clock.ts 한 곳에서만 계산하고, 개발용 기준 날짜 코드가 운영 빌드로 새지 않게 소스를 검사한다.
 * 새 곳에서 "지금 날짜"를 읽는 코드를 쓰면 이 시험이 실패한다. 업무상 오늘이면 todayKst()로 바꾸고,
 * 입력 상한·기록 시각·파일명이면 아래 허용 목록에 파일을 더한다.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import test from 'node:test';

const ROOT = join(import.meta.dirname, '..');
const SRC = join(ROOT, 'src');

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return filesUnder(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const sources = filesUnder(SRC).map((path) => ({
  file: relative(ROOT, path).split(sep).join('/'),
  text: readFileSync(path, 'utf8'),
}));

const filesMatching = (pattern: RegExp, except: string[] = []) =>
  sources
    .filter(({ file, text }) => !except.includes(file) && pattern.test(text))
    .map(({ file }) => file);

test('개발 기준 날짜의 저장 키는 clock.ts 한 곳에만 있다', () => {
  assert.deepEqual(filesMatching(/boaz_dev_today/), ['src/shared/lib/clock.ts']);
});

test('DevClockPanel은 main.tsx의 동적 import로만 가져온다', () => {
  assert.deepEqual(filesMatching(/from\s+['"][^'"]*DevClockPanel['"]/), []);
  assert.deepEqual(filesMatching(/import\(\s*['"][^'"]*DevClockPanel['"]\s*\)/), [
    'src/app/main.tsx',
  ]);
});

test('업무상 오늘을 따로 계산하는 옛 방식이 다시 생기지 않는다', () => {
  const pattern =
    /toLocaleDateString\(\s*'sv-SE'|kstDateTime\(\)\.slice\(\s*0\s*,\s*10\s*\)|todayInSeoul|getTodayString/;
  assert.deepEqual(filesMatching(pattern, ['src/shared/lib/date.ts']), []);
});

test('지금 날짜를 읽는 코드는 입력 상한·기록 시각·파일명으로 분류한 파일에만 있다', () => {
  const allowed = [
    // 입력 상한
    'src/pages/content-archive/ui/ArchiveEditorDialog.tsx',
    'src/shared/api/mock/routes/archiveRoutes.ts',
    'src/shared/api/mock/routes/clubMemberRoutes.ts',
    // 기록 시각(생성일)
    'src/pages/attendance-events/ui/EventAttendanceManagePage.tsx',
    'src/entities/study-team/model/db.ts',
    // 감사 기록 시각을 거르는 칸
    'src/pages/system-audit/ui/DateFilter.tsx',
    // 내려받는 파일 이름
    'src/pages/attendance-scores/ui/ScoresPage.tsx',
    'src/pages/recruiting-manage/ui/RecruitmentManagePage.tsx',
  ];
  const pattern =
    /isoDateOf\(new Date\(\)\)|isoOfLocalDate\(new Date\(\)\)|new Date\(\)\.toISOString\(\)\.slice\(0, ?10\)/;
  const found = filesMatching(pattern);
  assert.deepEqual(
    found.filter((file) => !allowed.includes(file)),
    [],
  );
});
