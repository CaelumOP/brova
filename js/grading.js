// Grading. Pure functions: no DOM, so Node tests can import them.

export function letterToIndex(letter) {
  return letter.charCodeAt(0) - "A".charCodeAt(0);
}

const percentOf = (correct, total) => (total === 0 ? 0 : Math.round((100 * correct) / total));

// What an answer looks like for each question type (null when there is none):
//   mc     option index
//   tf     true or false
//   multi  option indices, smallest first
//   match  one option index per row, null for a row not matched yet
//   order  option indices in the order the student placed them
//   open   true when the student says they knew the answer, false when they did not
export function isAnswered(question, answer) {
  if (answer === null || answer === undefined) return false;
  if (question.type === "multi") return answer.length > 0;
  if (question.type === "match") return answer.length === question.rows.length && answer.every((a) => a !== null);
  if (question.type === "order") return answer.length === question.options.length;
  return true;
}

export function correctAnswerOf(question) {
  switch (question.type) {
    case "mc": return letterToIndex(question.correct);
    case "multi": return question.correct.map(letterToIndex).sort((a, b) => a - b);
    case "match": return question.rows.map((row) => letterToIndex(row.correct));
    case "order": return question.options.map((_, i) => i); // options are stored in the right order
    case "open": return true;
    default: return question.correct;
  }
}

export function gradeQuestion(question, answer) {
  const correctAnswer = correctAnswerOf(question);
  if (!isAnswered(question, answer)) return { status: "unanswered", correctAnswer };
  const same = Array.isArray(correctAnswer)
    ? answer.length === correctAnswer.length && correctAnswer.every((value, i) => value === answer[i])
    : answer === correctAnswer;
  return { status: same ? "correct" : "incorrect", correctAnswer };
}

// `answers` is an array by position, the same length as `questions`.
export function gradeExam(questions, answers) {
  const results = questions.map((q, i) => gradeQuestion(q, answers[i]));
  const count = (status) => results.filter((r) => r.status === status).length;
  const topics = new Map();
  questions.forEach((q, i) => {
    const tally = topics.get(q.topic) ?? { topic: q.topic, correct: 0, total: 0 };
    tally.total += 1;
    if (results[i].status === "correct") tally.correct += 1;
    topics.set(q.topic, tally);
  });
  const correct = count("correct");
  return {
    correct,
    incorrect: count("incorrect"),
    unanswered: count("unanswered"),
    total: questions.length,
    percent: percentOf(correct, questions.length),
    byTopic: [...topics.values()].map((t) => ({ ...t, percent: percentOf(t.correct, t.total) })),
    results,
  };
}
