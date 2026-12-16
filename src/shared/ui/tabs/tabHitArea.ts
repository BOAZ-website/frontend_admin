/**
 * 밑줄 탭 단추의 누르는 영역을 글자 밖으로 넓힌다. 탭 사이 32px(gap-8)의 반씩(16px)과 위 6px까지 넓혀,
 * 탭 사이 빈칸이나 글자 위쪽을 눌러도 가까운 탭으로 옮긴다. 보이는 모양은 그대로다(투명한 ::after).
 * 공용 밑줄 탭(UnderlineTabs)과 서류 평가 지원자 상세 탭(SegmentedTabs)이 함께 쓴다.
 */
export const TAB_HIT_AREA =
  "after:absolute after:-inset-x-4 after:-top-[6px] after:bottom-0 after:content-['']";
