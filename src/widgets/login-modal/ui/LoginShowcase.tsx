import { ArrowUpRight } from 'lucide-react';

import analysisCharacter from '@/shared/assets/characters/ana_bt.webp';
import engineeringCharacter from '@/shared/assets/characters/eng_bt.webp';
import visualizationCharacter from '@/shared/assets/characters/vis_bt.webp';

/** 공식 홈페이지 슬로건에서 BOAZ를 이루는 글자만 칠하는 그라데이션. 로그인 버튼 파랑(sky-700)을 가운데에 두고 한 단계씩 진하고 밝게 이어진다. */
const SLOGAN_KEY = 'bg-linear-to-br from-sky-800 to-sky-600 bg-clip-text text-transparent';

/** 슬로건 아래에 두는 동아리 기록. 공식 홈페이지 "About BOAZ"의 숫자를 따른다. */
const BOAZ_STATS = [
  { label: 'SINCE', value: '2013' },
  { label: 'PEOPLE', value: '+800' },
  { label: 'AWARD', value: '+120' },
] as const;

/**
 * 로그인 화면 왼쪽 면. 홈페이지 슬로건과 캐릭터, 동아리 기록, 공식 사이트 링크를 둔다.
 * 넓은 화면(lg 이상)에서만 보인다.
 * 바탕은 캐릭터 세 색(보라, 노랑, 파랑)을 각 캐릭터가 있는 자리에 옅게 번지게 한다.
 */
export function LoginShowcase() {
  return (
    <div className="hidden w-1/2 flex-col items-center justify-center pt-24 bg-[#f4f3fb] bg-[radial-gradient(circle_at_74%_50%,#e3eefc_0,transparent_45%),radial-gradient(circle_at_51%_19%,#ebe4fb_0,transparent_45%),radial-gradient(circle_at_28%_40%,#fcf7ea_0,transparent_45%)] lg:flex">
      {/* 꾸밈 그림이라 화면 읽기 프로그램에는 알리지 않는다. 캐릭터 위치는 글자 크기(em) 기준이라 슬로건과 함께 커지고 작아진다. */}
      <div
        aria-hidden="true"
        className="relative mt-[0.2em] flex flex-col items-start gap-[0.08em] text-[clamp(56px,5.5vw,88px)] leading-none font-extrabold tracking-[-0.02em] text-sky-950"
      >
        <span className="whitespace-nowrap">
          <span className={SLOGAN_KEY}>B</span>IGDATA
        </span>
        <span className="pl-[1.85em] whitespace-nowrap">
          IS <span className={SLOGAN_KEY}>O</span>UR
        </span>
        <span className="pl-[0.75em] whitespace-nowrap">
          <span className={SLOGAN_KEY}>A</span> TO <span className={SLOGAN_KEY}>Z</span>
        </span>
        <img
          src={analysisCharacter}
          alt=""
          width={1000}
          height={1000}
          className="float-bob absolute top-[-1.45em] left-[1.9em] w-[1.5em] [animation-delay:-1.1s]"
        />
        <img
          src={visualizationCharacter}
          alt=""
          width={1000}
          height={1000}
          className="float-bob absolute top-[0.95em] left-[-0.15em] w-[1.4em] [animation-delay:-0.4s]"
        />
        <img
          src={engineeringCharacter}
          alt=""
          width={1000}
          height={1000}
          className="float-bob absolute top-[2.05em] left-[4em] w-[1.4em] [animation-delay:-2.2s]"
        />
      </div>
      <dl aria-label="BOAZ 기록" className="mt-20 w-[320px]">
        {BOAZ_STATS.map((stat, i) => (
          <div
            key={stat.label}
            style={{ animationDelay: `${300 + i * 150}ms` }}
            className="rise-in flex items-end justify-between border-b border-sky-950/15 pt-3"
          >
            <dt className="pb-1.5 text-xs font-semibold tracking-[-0.02em] text-sky-950/70">
              {stat.label}
            </dt>
            <dd className="text-[32px] leading-[0.85] font-extrabold tracking-[-0.02em] text-sky-950">
              {stat.value}
            </dd>
          </div>
        ))}
      </dl>
      <a
        href="https://www.bigdataboaz.com"
        target="_blank"
        rel="noopener noreferrer"
        className="mt-20 inline-flex w-[320px] translate-x-12 xl:translate-x-32 translate-y-5 items-center justify-end gap-1.5 text-sm font-medium text-sky-950/75 transition-colors hover:text-sky-950 hover:underline underline-offset-4 focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-700"
      >
        BOAZ 공식 사이트
        <ArrowUpRight aria-hidden="true" className="size-4" />
        <span className="sr-only">(새 탭에서 열림)</span>
      </a>
    </div>
  );
}
