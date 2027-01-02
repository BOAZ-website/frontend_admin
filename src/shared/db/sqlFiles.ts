/**
 * 임시 DB를 만드는 SQL 파일(db/)과 읽는 순서. 앱(database.ts, devDatabase.ts)과 테스트(tests/dbSql.ts)가 같은 목록을 쓴다.
 * 뒤 영역이 앞 영역의 표를 가리키고, 시드는 앞 파일이 넣은 행을 읽어 자동 번호와 트리거 결과를 정하므로 순서를 바꾸지 않는다.
 * 행사 DB(event-*.sql)는 유저 DB 테이블과 외래 키 없이 만들어 마지막에 둔다.
 */
export const SCHEMA_FILES = [
  'season-schema.sql',
  'member-schema.sql',
  'score-rule-schema.sql',
  'group-schema.sql',
  'admin-schema.sql',
  'attendance-schema.sql',
  'study-schema.sql',
  'recruiting-schema.sql',
  'content-schema.sql',
  'audit-log-schema.sql',
  'event-schema.sql',
] as const;

export const SEED_FILES = [
  'season-seed.sql',
  'member-seed.sql',
  'score-rule-seed.sql',
  'group-seed.sql',
  'admin-seed.sql',
  'attendance-seed.sql',
  'study-seed.sql',
  'adv-attendance-seed.sql',
  'recruiting-seed.sql',
  'content-seed.sql',
  'audit-log-seed.sql',
  'event-seed.sql',
] as const;

/** 개발용 시드(개발용 계정, 반기 예시). 기본 시드를 모두 넣은 뒤 실행한다. */
export const DEV_SEED_FILES = [
  'season-seed-dev.sql',
  'member-seed-dev.sql',
  'score-rule-seed-dev.sql',
  'group-seed-dev.sql',
  'admin-seed-dev.sql',
  'attendance-seed-dev.sql',
  'study-seed-dev.sql',
  'adv-attendance-seed-dev.sql',
] as const;

/** 파일 이름 목록 순서대로 SQL을 이어 붙인다. 목록에 있는데 읽지 못한 파일이 있으면 던진다. */
export function joinSqlFiles(
  names: readonly string[],
  read: (name: string) => string | undefined,
): string {
  return names
    .map((name) => {
      const sql = read(name);
      if (sql === undefined) throw new Error(`db/${name} 파일을 읽지 못했습니다.`);
      return sql;
    })
    .join('\n');
}
