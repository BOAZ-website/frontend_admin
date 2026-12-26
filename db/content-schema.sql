-- 임시 DB 스키마: 콘텐츠(아카이빙, 커리큘럼, FAQ, 수료자 후기).

-- ─────────────────────────── 아카이빙 ───────────────────────────
-- 프로젝트·기술블로그·활동사진. 열 이름은 백엔드 archive 테이블(Archive 엔티티)과 맞춘다.
-- 백엔드는 이미지를 S3에 올리고 그 주소를 image_url에 둔다. 임시 API는 올린 이미지의 data URL이나 public/ 아래 상대 경로를 둔다.
-- 활동 반기(half)는 백엔드도 열이 없고 이미지 저장 위치(activities/{기수}기/{반기}/...)에만 들어간다.
CREATE TABLE archive (
  id           INTEGER PRIMARY KEY,
  category     TEXT    NOT NULL CHECK (category IN ('PROJECT', 'BLOG', 'ACTIVITY')),
  term         INTEGER NOT NULL CHECK (term >= 0),       -- 기수. 0은 7기 이전
  title        TEXT    NOT NULL,
  team_name    TEXT,
  track        TEXT    NOT NULL CHECK (track IN ('ALL', 'ANALYSIS', 'ENGINEERING', 'VISUALIZATION')),
  image_url    TEXT    NOT NULL,
  links        TEXT    NOT NULL,                         -- { 키: 주소 } JSON 객체
  content_date TEXT                                      -- 'YYYY-MM-DD'
);

-- ─────────────────────────── 커리큘럼 ───────────────────────────
-- 부문마다 하나(백엔드 Curriculum 엔티티, UNIQUE(track)). 주차 목록은 JSON 배열로 통째 저장하고, 고치면 전체를 덮어쓴다.
CREATE TABLE curriculum (
  id               INTEGER PRIMARY KEY,
  track            TEXT    NOT NULL UNIQUE CHECK (track IN ('ANALYSIS', 'ENGINEERING', 'VISUALIZATION')),
  curriculum_steps TEXT    NOT NULL                    -- [{ "step": 1, "title": "...", "desc": "..." }]
);

-- ─────────────────────────── FAQ ───────────────────────────
-- 백엔드 Faq 엔티티. 카테고리 안에서 order_num이 겹치면 안 된다(UNIQUE(category, order_num), 겹치면 409 DUPLICATE_ORDER_NUM).
-- 번호는 1부터 빈틈없이 매기지 않아도 된다. 공개 조회는 order_num 순으로 돌려준다.
CREATE TABLE faq (
  id        INTEGER PRIMARY KEY,
  category  TEXT    NOT NULL CHECK (category IN ('RECRUITMENT', 'ACTIVITY', 'ETC')),
  question  TEXT    NOT NULL,
  answer    TEXT    NOT NULL,
  order_num INTEGER NOT NULL CHECK (order_num >= 1),
  UNIQUE (category, order_num)
);

-- ─────────────────────────── 수료자 후기 ───────────────────────────
-- 백엔드 Review 엔티티. 공개 조회는 기수 내림차순이다(같은 기수 안의 순서는 백엔드가 정하지 않아 id 순으로 둔다).
-- 백엔드는 글자 수를 검사하지 않는다(이름 20자·내용 200자는 화면에서만 막는다).
CREATE TABLE review (
  id        INTEGER PRIMARY KEY,
  name      TEXT    NOT NULL,
  track     TEXT    NOT NULL CHECK (track IN ('ANALYSIS', 'VISUALIZATION', 'ENGINEERING')),
  term      INTEGER NOT NULL CHECK (term >= 1),
  content   TEXT    NOT NULL,
  image_url TEXT                                        -- 프로필 사진 주소(선택). 관리자 화면은 쓰지 않는다
);
