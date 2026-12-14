import assert from "node:assert/strict";
import test from "node:test";
import {
  getAnsweredQuestionCount,
  getFlashcardProgress,
  getQuizPercentage,
  getQuizStats,
} from "./studyTools.js";

test("counts only selected quiz answers", () => {
  assert.equal(getAnsweredQuestionCount({ 0: "A", 1: "", 2: "D" }), 2);
});

test("reports flashcard learning progress including an empty set", () => {
  assert.deepEqual(
    getFlashcardProgress([
      { status: "learned" },
      { status: "needs_revision" },
      { status: "learned" },
    ]),
    { learned: 2, total: 3, percentage: 67 },
  );
  assert.deepEqual(getFlashcardProgress([]), {
    learned: 0,
    total: 0,
    percentage: 0,
  });
});

test("calculates quiz percentage without dividing by zero", () => {
  assert.equal(getQuizPercentage(3, 5), 60);
  assert.equal(getQuizPercentage(0, 0), 0);
});

test("summarizes completed quiz attempts and their average score", () => {
  assert.deepEqual(
    getQuizStats([{ percentage: 80 }, { percentage: 65 }]),
    { completed: 2, averageScore: 73 },
  );
  assert.deepEqual(getQuizStats([]), { completed: 0, averageScore: null });
});
