import { Trash2, type LucideProps } from 'lucide-react';

/**
 * 관리자 화면 공통 휴지통 아이콘. 다른 아이콘·입력칸처럼 각지게 보이도록 선 끝과 꺾임을 각지게 그린다.
 * 크기·색·굵기는 쓰는 곳에서 정한다(색은 글자색 currentColor를 따른다).
 */
export function TrashIcon(props: LucideProps) {
  return <Trash2 strokeLinecap="square" strokeLinejoin="miter" {...props} />;
}
