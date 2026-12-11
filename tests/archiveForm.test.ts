import assert from 'node:assert/strict';
import test from 'node:test';

import { halfOfImageUrl } from '../src/entities/archive/model/rules';
import type { ArchiveItem } from '../src/entities/archive/model/types';
import {
  EMPTY_FORM,
  createRequestOf,
  formOf,
  imageFileError,
  isFormChanged,
  trackEditOptions,
  typingErrors,
  updateRequestOf,
  validateForm,
  type ArchiveForm,
} from '../src/pages/content-archive/model/archiveForm';

// 아카이빙 수정 창의 입력값 검사와 요청 본문. 규칙은 백엔드 ArchiveCreateRequest·ArchiveAdminService를 따른다.

const TODAY = '2026-12-11';
const filled: ArchiveForm = {
  ...EMPTY_FORM,
  title: ' 새 프로젝트 ',
  teamName: '',
  term: '0',
  track: 'ANALYSIS',
  contentDate: '2026-12-11',
  link: 'https://slideshare.net/boaz/new',
  imageUrl: 'blob:preview',
};
const project: ArchiveItem = {
  id: 7,
  term: 21,
  title: '기존 프로젝트',
  team_name: '팀',
  track: 'ENGINEERING',
  image_url: 'images/a.jpg',
  links: { github: 'https://github.com/boaz', slideshare: 'https://slideshare.net/boaz/old' },
  content_date: '2026-07-28',
};

test('a new empty form reports every required field', () => {
  const errors = validateForm(EMPTY_FORM, 'photo', { isNew: true, today: TODAY });
  assert.deepEqual(Object.keys(errors).sort(), [
    'contentDate',
    'half',
    'image',
    'term',
    'title',
    'track',
  ]);
});

test('term 0 (before the 7th cohort) is accepted and non-digits are rejected', () => {
  assert.deepEqual(validateForm(filled, 'project', { isNew: true, today: TODAY }), {});
  const errors = validateForm({ ...filled, term: '2a' }, 'project', { isNew: true, today: TODAY });
  assert.equal(errors.term, '숫자만 입력해 주세요.');
});

test('a future date and a malformed link or half are rejected', () => {
  const errors = validateForm(
    { ...filled, contentDate: '2026-12-12', link: 'slideshare.net', half: '2026-1' },
    'photo',
    { isNew: true, today: TODAY },
  );
  assert.equal(errors.contentDate, '오늘 또는 이전 날짜만 선택할 수 있습니다.');
  assert.ok(errors.link);
  assert.ok(errors.half);
});

test('half is required only when registering a photo', () => {
  assert.ok(validateForm(filled, 'photo', { isNew: true, today: TODAY }).half);
  assert.equal(validateForm(filled, 'photo', { isNew: false, today: TODAY }).half, undefined);
});

test('changing half on edit needs a new image, since the backend only uses half for the image key', () => {
  const edit = { isNew: false, today: TODAY, initialHalf: '21-1' };
  const form = { ...filled, track: 'ALL' as const, half: '21-1' };
  assert.equal(validateForm(form, 'photo', edit).half, undefined);
  assert.equal(
    validateForm({ ...form, half: '21-2' }, 'photo', edit).half,
    '반기는 이미지를 새로 올려야 바뀌어요.',
  );
  const image = new File(['x'], 'a.png', { type: 'image/png' });
  assert.equal(validateForm({ ...form, half: '21-2', image }, 'photo', edit).half, undefined);
});

test('create request matches the backend body: trimmed title, links as a JSON string, null team name', () => {
  assert.deepEqual(createRequestOf(filled, 'project'), {
    term: 0,
    title: '새 프로젝트',
    team_name: null,
    track: 'ANALYSIS',
    links: '{"slideshare":"https://slideshare.net/boaz/new"}',
    content_date: '2026-12-11',
  });
  const photo = createRequestOf({ ...filled, track: 'ALL', half: '26-2' }, 'photo');
  assert.equal(photo.half, '26-2');
  assert.equal('team_name' in photo, false);
});

test('update request keeps the other link keys and drops the screen key when emptied', () => {
  const form = formOf(project, 'project');
  assert.equal(form.link, 'https://slideshare.net/boaz/old');
  assert.equal(
    updateRequestOf({ ...form, link: 'https://slideshare.net/boaz/new' }, 'project', project)
      ?.links,
    '{"github":"https://github.com/boaz","slideshare":"https://slideshare.net/boaz/new"}',
  );
  assert.equal(
    updateRequestOf({ ...form, link: '' }, 'project', project)?.links,
    '{"github":"https://github.com/boaz"}',
  );
});

test('update request sends only the fields changed since the dialog opened', () => {
  const form = formOf(project, 'project');
  assert.equal(updateRequestOf(form, 'project', project), null);
  assert.deepEqual(updateRequestOf({ ...form, title: ' 새 제목 ' }, 'project', project), {
    title: '새 제목',
  });
  assert.deepEqual(
    updateRequestOf({ ...form, teamName: '', contentDate: '' }, 'project', project),
    {
      team_name: null,
      content_date: null,
    },
  );
});

test('half is sent only with a new image', () => {
  const photo: ArchiveItem = { ...project, track: 'ALL', team_name: null, links: null };
  const form = { ...formOf(photo, 'photo'), half: '26-1' };
  assert.equal(updateRequestOf(form, 'photo', photo)?.half, undefined);
  const image = new File(['x'], 'a.png');
  assert.equal(updateRequestOf({ ...form, image }, 'photo', photo)?.half, '26-1');
});

test('an item that never had a date can be saved without one, but a new item cannot', () => {
  const undated = formOf({ ...project, content_date: null }, 'project');
  const edit = { isNew: false, today: TODAY, initialContentDate: '' };
  assert.equal(validateForm(undated, 'project', edit).contentDate, undefined);
  assert.ok(
    validateForm({ ...filled, contentDate: '' }, 'project', { isNew: true, today: TODAY })
      .contentDate,
  );
  const dated = { isNew: false, today: TODAY, initialContentDate: '2026-07-28' };
  assert.ok(validateForm({ ...undated, contentDate: '' }, 'project', dated).contentDate);
});

test('term above the backend Integer range and empty images are rejected', () => {
  assert.ok(typingErrors({ ...filled, term: '2147483648' }).term);
  assert.equal(typingErrors({ ...filled, term: '2147483647' }).term, undefined);
  assert.ok(imageFileError(new File([], 'empty.png')));
  assert.equal(imageFileError(new File(['x'], 'ok.png')), undefined);
});

test('an untouched form is not changed, and whitespace-only edits do not count', () => {
  const form = formOf(project, 'project');
  assert.equal(isFormChanged({ ...form, link: `${form.link} ` }, form), false);
  assert.equal(isFormChanged({ ...form, term: '20' }, form), true);
});

test('half is read from the S3 image key, encoded or not', () => {
  const key = 'https://bucket.s3.amazonaws.com/activities/21기/21-2/전체/행사-260101.jpg';
  assert.equal(halfOfImageUrl(key), '21-2');
  assert.equal(halfOfImageUrl(encodeURI(key)), '21-2');
  assert.equal(halfOfImageUrl('data:image/png;base64,AAAA'), '');
});

test('names the analysis option AI before a term is typed and 분석 for term 0 (before term 7)', () => {
  const analysisLabel = (term: string) =>
    trackEditOptions('project', term).find((option) => option.value === 'ANALYSIS')?.label;
  assert.equal(analysisLabel(''), 'AI');
  assert.equal(analysisLabel('0'), '분석');
  assert.equal(analysisLabel('27'), '분석');
  assert.equal(analysisLabel('28'), 'AI');
});
