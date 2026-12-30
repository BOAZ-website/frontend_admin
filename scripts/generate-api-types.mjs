/**
 * 백엔드 `dev`의 OpenAPI 문서로 src/shared/api/schema.d.ts를 만든다.
 * 백엔드 저장소를 임시 폴더에 풀어 DB 없이 실행하고, 문서만 받은 뒤 끝낸다. 백엔드 작업 폴더는 바꾸지 않는다.
 *
 * 사용: npm run generate:types [-- 백엔드 저장소 경로(기본 ../backend) 커밋이나 브랜치(기본 origin/dev)]
 * 필요: JDK 21을 가리키는 JAVA_HOME. origin/dev는 먼저 `git -C ../backend fetch origin`으로 받는다.
 */
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const OUTPUT = 'src/shared/api/schema.d.ts';
const START_TIMEOUT_MS = 120_000;

const [backendPath = '../backend', ref = 'origin/dev'] = process.argv.slice(2);
const backend = resolve(backendPath);
const { JAVA_HOME } = process.env;
if (!JAVA_HOME) throw new Error('JAVA_HOME에 JDK 21 경로를 넣어 주세요.');

const run = (command, args, options) =>
  execFileSync(command, args, { stdio: ['ignore', 'inherit', 'inherit'], ...options });

/** 비어 있는 포트. 다른 서버의 문서를 잘못 읽지 않게 고정 포트를 쓰지 않는다. */
const freePort = () =>
  new Promise((done, fail) => {
    const server = createServer().once('error', fail);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });

/** 서버가 뜰 때까지 기다렸다가 OpenAPI 문서를 받는다. 서버가 먼저 끝나면 바로 실패한다. */
async function fetchDocument(server, port) {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error('백엔드가 시작하지 못했습니다.');
    try {
      const signal = AbortSignal.timeout(deadline - Date.now());
      const response = await fetch(`http://127.0.0.1:${port}/api-docs`, { signal });
      if (response.ok) return await response.text();
    } catch {
      // 아직 뜨지 않았거나 응답이 멈췄다. 제한 시간까지 다시 시도한다.
    }
    await sleep(500);
  }
  throw new Error('백엔드가 제한 시간 안에 시작하지 않았습니다.');
}

const commit = execFileSync('git', ['-C', backend, 'rev-parse', '--verify', `${ref}^{commit}`], {
  encoding: 'utf8',
}).trim();
const work = mkdtempSync(join(tmpdir(), 'boaz-api-types-'));
let server;
process.once('exit', () => {
  server?.kill();
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});
// 중간에 끊어도 위 정리를 거치게 한다.
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => process.exit(1));

run('git', ['-C', backend, 'archive', '-o', join(work, 'backend.tar'), commit]);
run('tar', ['-xf', 'backend.tar'], { cwd: work });
run('./gradlew', ['-q', '--no-daemon', 'bootJar', '-x', 'test'], { cwd: work });
const jar = readdirSync(join(work, 'build/libs')).find((name) => !name.endsWith('-plain.jar'));

const port = await freePort();
const unused = 'unused';
server = spawn(join(JAVA_HOME, 'bin/java'), ['-jar', join('build/libs', jar)], {
  cwd: work,
  stdio: ['ignore', 'ignore', 'inherit'],
  // 문서만 만들므로 DB와 외부 서비스에 접속하지 않는다. 시작할 때 필요한 값은 임시로 채운다.
  env: {
    PATH: process.env.PATH,
    SPRING_PROFILES_ACTIVE: 'local',
    SERVER_ADDRESS: '127.0.0.1',
    SERVER_PORT: String(port),
    SPRING_SQL_INIT_MODE: 'never',
    SPRING_JPA_HIBERNATE_DDL_AUTO: 'none',
    SPRING_JPA_PROPERTIES_HIBERNATE_BOOT_ALLOW_JDBC_METADATA_ACCESS: 'false',
    JWT_SECRET: randomBytes(48).toString('hex'),
    GOOGLE_CLIENT_ID: unused,
    GOOGLE_CLIENT_SECRET: unused,
    S3_ARCHIVING_BUCKET_NAME: unused,
    S3_ATTENDANCE_BUCKET_NAME: unused,
    S3_RECRUITMENT_BUCKET_NAME: unused,
  },
});
// 예시 값에는 비밀번호 같은 문자열이 있고 타입에는 필요 없어 뺀다.
const document = JSON.parse(await fetchDocument(server, port), (key, value) =>
  key === 'example' ? undefined : value,
);
writeFileSync(join(work, 'openapi.json'), JSON.stringify(document));

// openapi-typescript 7은 TypeScript 5만 지원해, 이 저장소의 TypeScript 6과 따로 실행한다.
const types = join(work, 'schema.d.ts');
run('npx', [
  '--yes',
  '--package=openapi-typescript@7.13.0',
  '--package=typescript@5.9.3',
  'openapi-typescript',
  join(work, 'openapi.json'),
  '--alphabetize', // 백엔드가 필드 순서를 실행마다 다르게 내보내 이름순으로 맞춘다.
  '-o',
  types,
]);
const header = `/** 백엔드 ${commit} 기준. 직접 고치지 않고 \`npm run generate:types\`로 다시 만든다. */\n`;
// 포맷까지 성공한 결과로만 기존 파일을 바꾼다.
const formatted = execFileSync('npx', ['prettier', '--stdin-filepath', OUTPUT], {
  input: header + readFileSync(types, 'utf8'),
  encoding: 'utf8',
  stdio: ['pipe', 'pipe', 'inherit'],
});
writeFileSync(OUTPUT, formatted);
console.log(`백엔드 ${commit} 기준으로 ${OUTPUT}을 만들었습니다.`);
server.kill();
