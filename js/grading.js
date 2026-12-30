// Grading. Pure functions: no DOM, so Node tests can import them.

export function letterToIndex(letter) {
  return letter.charCodeAt(0) - "A".charCodeAt(0);
}

// An explanation can point at an option by its letter or its place: "option D", "The first
// option", "B. The server…" at the start, or "Line 2" when the options are the lines of a program.
const BY_LETTER = /\b(?:[Oo]ptions?|[Aa]nswer|[Cc]hoices?)\s+\(?[A-F]\b|\b[A-F]\s+(?:is|are)\s+(?:right|wrong|correct|incorrect)\b|^\(?[A-F][.)]\s/;
const BY_PLACE = /\b(?:first|second|third|fourth|fifth|sixth|last)\s+(?:options?|answers?)\b/i;
const BY_LINE = /\blines?\s+\d/i;

export function namesOptionPlace({ explanation, code }) {
  return BY_LETTER.test(explanation) || BY_PLACE.test(explanation) || (!code && BY_LINE.test(explanation));
}

// Mixed options would make these questions wrong, so theirs keep the order in the file. An
// option such as "All of the above" or "Both A and B" also depends on the other options' places.
const PLACE_OPTION = /\b[Oo]f [Tt]he [Aa]bove\b|\b[A-F] (?:and|or|nor) [A-F]\b/;

export function keepsOptionOrder(question) {
  return Boolean(question.fixedOrder) || namesOptionPlace(question) || Boolean(question.options?.some((option) => PLACE_OPTION.test(option)));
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
