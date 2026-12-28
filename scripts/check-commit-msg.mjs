// 커밋 메시지 검사(lefthook commit-msg). 형식: type: 설명 (#이슈번호)
// 기준: engineering-playbook 결정 0022(type 11종, 소문자만). backend 등 다른 저장소 훅과 같은 규칙
import { readFileSync } from 'node:fs';

const ALLOWED = [
  'feat',
  'fix',
  'docs',
  'style',
  'refactor',
  'test',
  'chore',
  'ci',
  'build',
  'perf',
  'revert',
];

const raw = readFileSync(process.argv[2], 'utf8');
const msg = (raw.split(/\r?\n/)[0] ?? '').trim();

// git이 만드는 메시지는 통과: merge, git revert 기본 메시지, rebase --autosquash용 fixup!·squash!·amend!
const PASS = [
  /^Merge pull request #\d+/,
  /^Merge branch/,
  /^Merge remote-tracking branch/,
  /^Revert "/,
  /^(fixup|squash|amend)! /,
];
const fail = (reason) => {
  console.error(`
❌ 커밋 실패: 커밋 메시지 양식이 올바르지 않습니다.

   양식) type: 커밋 내용 간단 설명 (#이슈번호)
   예시) feat: 출석 내보내기 추가 (#12)
   허용 type (소문자): ${ALLOWED.join(' ')}

   입력한 메시지:
   > ${msg}

   ${reason}
`);
  process.exit(1);
};

// AI 공동 작성자·생성 도구 표기 거부(engineering-playbook conventions/ai-usage.md). merge·revert 커밋도 검사함
// 줄 맨 앞의 표기만 봄. 도구를 언급한 문장, 이름이 같은 사람, git commit -v가 붙이는 diff는 통과
const aiTool =
  '((github|google|openai)[ \\t]+)?(claude|anthropic|openai|codex|chatgpt|copilot|cursor|gemini|antigravity|windsurf|kiro|aider|codeium|tabnine|devin)';
const aiName = `${aiTool}([ \\t-]+((code|ai|agent|assistant|cli|opus|sonnet|haiku|fable)([^a-z<\\n][^<\\n]*)?|[0-9(][^<\\n]*))?[ \\t\\r]*(<|$)`;
const aiMarks = [
  new RegExp(
    `^Co-Authored-By:([ \\t]*${aiName}|.*(\\[bot\\]|<noreply@anthropic\\.com>|<cursoragent@cursor\\.com>))`,
    'im',
  ),
  new RegExp(
    `^(🤖[ \\t]*)?(generated|created|written|assisted)[ \\t]+(with|by)[ \\t]+\\[?${aiTool}([^a-z]|$)`,
    'im',
  ),
  /^Claude-Session:/im,
];
if (aiMarks.some((re) => re.test(raw)))
  fail(
    '→ AI 공동 작성자(Co-Authored-By)나 생성 도구 표기(Generated with 등)가 있습니다. 그 표기를 지워 주세요.',
  );

if (PASS.some((re) => re.test(msg))) process.exit(0);

const m = msg.match(/^([a-zA-Z]+):\s+(.+)$/);
if (!m) fail("→ 'type: 내용' 형태가 아닙니다. type 뒤에 콜론(:)과 공백이 필요합니다.");
const [, type, rest] = m;
if (/[A-Z]/.test(type))
  fail(`→ type '${type}'에 대문자가 있습니다. type은 소문자로 써 주세요. (예: feat)`);
if (!ALLOWED.includes(type)) fail(`→ '${type}'는 허용되지 않은 type입니다.`);
if (!/\(#\d+\)\s*$/.test(rest)) fail("→ 끝에 이슈 번호 '(#숫자)'가 없습니다. 예: ... 추가 (#12)");
if (!rest.replace(/\(#\d+\)\s*$/, '').trim())
  fail('→ 설명이 비어 있습니다. 이슈 번호 앞에 커밋 설명을 적어 주세요.');
