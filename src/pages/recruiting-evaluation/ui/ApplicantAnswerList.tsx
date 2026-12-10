import { useId } from 'react';

import { splitAnswerLinks } from '../model/answerLinks';
import { isAnswerEmpty } from '../model/applicantList';
import type { ApplicantAnswerDto } from '../model/types';

interface ApplicantAnswerListProps {
  answers: ApplicantAnswerDto[];
}

/**
 * 지원서 문항과 답변. 서버가 준 순서(order_num 오름차순)대로 그린다. label은 위의 작은 보조 글씨, content는 질문 제목이다.
 * TEXT는 줄바꿈을 살린 문단, TABLE은 항목명·답변 두 칸 표로 그린다. 개인 평가 화면과 지원서 상세 창이 함께 쓴다.
 * 답이 비었으면 "미작성", 서술형 문항이 하나도 없으면 "제출된 답변이 없습니다."를 보여 준다(서류 평가 앱과 같음).
 */
export function ApplicantAnswerList({ answers }: ApplicantAnswerListProps) {
  const baseId = useId();
  const hasTextQuestion = answers.some((answer) => answer.type === 'TEXT');
  return (
    <>
      {answers.map((answer) => (
        // 키보드로 문항을 하나씩 옮겨 가며 읽을 수 있게 문항 영역을 Tab 순서에 넣고, 문항 제목을 이름으로 읽힌다.
        <section
          className="review-question"
          key={answer.question_id}
          tabIndex={0}
          aria-labelledby={`${baseId}-q${answer.question_id}`}
        >
          <div className="review-question-title">
            {answer.label && <span>{answer.label}</span>}
            <h2 id={`${baseId}-q${answer.question_id}`}>{answer.content}</h2>
          </div>
          {isAnswerEmpty(answer.answer) ? (
            <p className="review-answer review-answer-unwritten">미작성</p>
          ) : answer.type === 'TABLE' && answer.answer && typeof answer.answer === 'object' ? (
            <table className="review-answer-table">
              <tbody>
                {Object.entries(answer.answer).map(([key, value]) => (
                  <tr key={key}>
                    <th scope="row">{key}</th>
                    <td>{String(value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="review-answer">
              {/* 서술형 답변 안의 http·https 주소만 새 탭으로 여는 링크로 만든다. */}
              {answer.type === 'TEXT' && typeof answer.answer === 'string'
                ? splitAnswerLinks(answer.answer).map((part, index) =>
                    part.href ? (
                      <a
                        key={index}
                        className="review-answer-link"
                        href={part.href}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {part.text}
                      </a>
                    ) : (
                      part.text
                    ),
                  )
                : String(answer.answer ?? '')}
            </p>
          )}
        </section>
      ))}
      {!hasTextQuestion && (
        <p className="review-answer review-answers-empty">제출된 답변이 없습니다.</p>
      )}
    </>
  );
}
