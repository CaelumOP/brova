import { test } from "node:test";
import assert from "node:assert/strict";
import { gradeExam, gradeQuestion, isAnswered, keepsOptionOrder, letterToIndex, namesOptionPlace } from "../js/grading.js";

const mc = (topic, correct) => ({ type: "mc", topic, question: "Q", options: ["a", "b", "c", "d", "e", "f"], correct, explanation: "E" });
const tf = (topic, correct) => ({ type: "tf", topic, question: "Q", correct, explanation: "E" });

test('"A"–"F" map to 0–5', () => {
  assert.deepEqual(["A", "B", "C", "D", "E", "F"].map(letterToIndex), [0, 1, 2, 3, 4, 5]);
});

test("gradeQuestion handles mc, tf keyed true and false, and unanswered", () => {
  assert.deepEqual(gradeQuestion(mc("T", "C"), 2), { status: "correct", correctAnswer: 2 });
  assert.deepEqual(gradeQuestion(mc("T", "C"), 0), { status: "incorrect", correctAnswer: 2 });
  assert.deepEqual(gradeQuestion(tf("T", true), true), { status: "correct", correctAnswer: true });
  assert.deepEqual(gradeQuestion(tf("T", false), false), { status: "correct", correctAnswer: false });
  assert.deepEqual(gradeQuestion(tf("T", false), true), { status: "incorrect", correctAnswer: false });
  assert.deepEqual(gradeQuestion(tf("T", true), null), { status: "unanswered", correctAnswer: true });
});

const exam = [mc("Firewalls", "A"), tf("Firewalls", true), mc("Attacks", "B")];

test("all correct, all wrong, and all unanswered", () => {
  const right = gradeExam(exam, [0, true, 1]);
  assert.deepEqual([right.correct, right.incorrect, right.unanswered, right.total, right.percent], [3, 0, 0, 3, 100]);
  const wrong = gradeExam(exam, [1, false, 0]);
  assert.deepEqual([wrong.correct, wrong.incorrect, wrong.unanswered, wrong.percent], [0, 3, 0, 0]);
  const blank = gradeExam(exam, [null, null, null]);
  assert.deepEqual([blank.correct, blank.incorrect, blank.unanswered, blank.percent], [0, 0, 3, 0]);
});

test("counts add up and results follow question order", () => {
  const r = gradeExam(exam, [0, null, 3]);
  assert.equal(r.correct + r.incorrect + r.unanswered, r.total);
  assert.deepEqual(r.results.map((x) => x.status), ["correct", "unanswered", "incorrect"]);
});

test("byTopic keeps first-appearance order with totals and percents", () => {
  const r = gradeExam(exam, [0, false, 1]);
  assert.deepEqual(r.byTopic, [
    { topic: "Firewalls", correct: 1, total: 2, percent: 50 },
    { topic: "Attacks", correct: 1, total: 1, percent: 100 },
  ]);
});

test("percent rounds: 2/3 → 67, 1/3 → 33, and a total of 0 → 0", () => {
  const three = [tf("T", true), tf("T", true), tf("T", true)];
  assert.equal(gradeExam(three, [true, true, false]).percent, 67);
  assert.equal(gradeExam(three, [true, false, false]).percent, 33);
  assert.equal(gradeExam([], []).percent, 0);
});

const status = (question, answer) => gradeQuestion(question, answer).status;

test("multi is right only with exactly the right options", () => {
  const q = { type: "multi", topic: "T", question: "Q", options: ["a", "b", "c"], correct: ["C", "A"], explanation: "E" };
  assert.deepEqual(gradeQuestion(q, [0, 2]), { status: "correct", correctAnswer: [0, 2] });
  assert.equal(status(q, [0]), "incorrect");
  assert.equal(status(q, [0, 1, 2]), "incorrect");
  assert.equal(status(q, []), "unanswered");
  assert.equal(status(q, null), "unanswered");
});

test("match needs every row, and every row right", () => {
  const rows = [{ text: "x", correct: "B" }, { text: "y", correct: "A" }, { text: "z", correct: "B" }];
  const q = { type: "match", topic: "T", question: "Q", options: ["a", "b"], rows, explanation: "E" };
  assert.deepEqual(gradeQuestion(q, [1, 0, 1]), { status: "correct", correctAnswer: [1, 0, 1] });
  assert.equal(status(q, [1, 1, 1]), "incorrect");
  assert.equal(status(q, [1, null, 1]), "unanswered");
  assert.equal(isAnswered(q, [1, null, 1]), false);
  assert.equal(isAnswered(q, [0, 0, 0]), true);
});

test("order follows the order of the options", () => {
  const q = { type: "order", topic: "T", question: "Q", options: ["first", "second", "third"], explanation: "E" };
  assert.deepEqual(gradeQuestion(q, [0, 1, 2]), { status: "correct", correctAnswer: [0, 1, 2] });
  assert.equal(status(q, [1, 0, 2]), "incorrect");
  assert.equal(status(q, [0, 1]), "unanswered");
});

test("open uses the student's own mark", () => {
  const q = { type: "open", topic: "T", question: "Q", explanation: "E" };
  assert.deepEqual([true, false, null].map((a) => status(q, a)), ["correct", "incorrect", "unanswered"]);
});

test("an explanation that names an option's letter, place or line is found", () => {
  for (const explanation of [
    "REJECT sends an error back, so option D is wrong.",
    "Option A describes CSRF, B describes eavesdropping, and C describes SQLi.",
    "Deciding what the user may do is authorization (option A).",
    "B. The server uses a user-controlled path.",
    "It reads the code. The first option describes DAST, the third is fuzzing.",
    "B is wrong because it needs a login.",
    "Line 2 pastes the search text into the SQL string.",
  ]) assert.ok(namesOptionPlace({ explanation }), explanation);
  for (const explanation of [
    "C is a language without memory safety.",
    "A SYN flood never completes the handshake.",
    "The server answers A queries with an IPv4 address.",
    "A pipeline cannot answer a login prompt.",
    "Greedy means a safe first choice.",
    "The line uses index 3, which is outside the array.",
  ]) assert.ok(!namesOptionPlace({ explanation }), explanation);
  assert.ok(!namesOptionPlace({ explanation: "Line 2 writes past the array.", code: "int a[3];\na[3] = 1;" }));
});

test("a question keeps its option order only when mixing would make it wrong", () => {
  const q = (options, explanation = "E") => ({ type: "mc", topic: "T", question: "Q", options, correct: "A", explanation });
  assert.equal(keepsOptionOrder(q(["a", "b"])), false);
  assert.equal(keepsOptionOrder(q(["a", "b"], "B. Because b.")), true);
  assert.equal(keepsOptionOrder(q(["a", "b", "All of the above"])), true);
  assert.equal(keepsOptionOrder(q(["a", "b", "Both A and B"])), true);
  assert.equal(keepsOptionOrder(tf("T", true)), false);
});
