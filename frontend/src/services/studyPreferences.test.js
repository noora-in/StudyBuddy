import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_STUDY_PREFERENCES,
  loadStudyPreferences,
  loadStudyPreferencesWithFallback,
  normalizeStudyPreferences,
  saveStudyPreferences,
  toDashboardStudyGoal,
  toFlashcardGenerationDefaults,
  toQuizGenerationDefaults,
} from "./studyPreferences.js";

const preferences = {
  default_quiz_question_count: 20,
  default_quiz_difficulty: "Hard",
  default_flashcard_set_size: 10,
  daily_study_goal: 30,
};

test("study preferences load from the authenticated profile endpoint", async () => {
  const calls = [];
  const api = {
    get: async (...args) => {
      calls.push(["get", ...args]);
      return { data: { id: "profile-id", ...preferences } };
    },
  };

  const result = await loadStudyPreferences(api);

  assert.deepEqual(calls, [["get", "/api/profile"]]);
  assert.deepEqual(result, preferences);
});

test("study preference changes are saved through the profile PATCH endpoint", async () => {
  const calls = [];
  const api = {
    patch: async (...args) => {
      calls.push(["patch", ...args]);
      return { data: { id: "profile-id", ...preferences } };
    },
  };

  const result = await saveStudyPreferences(api, preferences);

  assert.deepEqual(calls, [["patch", "/api/profile", preferences]]);
  assert.deepEqual(result, preferences);
});

test("saved preferences map to Smart Quiz and Flashcards generation controls", () => {
  assert.deepEqual(toQuizGenerationDefaults(preferences), {
    questionCount: 20,
    difficulty: "hard",
  });
  assert.deepEqual(toFlashcardGenerationDefaults(preferences), {
    cardCount: 10,
  });
});

test("safe fallbacks initialize generation controls and the dashboard goal", () => {
  assert.deepEqual(normalizeStudyPreferences(undefined), DEFAULT_STUDY_PREFERENCES);
  assert.deepEqual(toQuizGenerationDefaults(DEFAULT_STUDY_PREFERENCES), {
    questionCount: 10,
    difficulty: "medium",
  });
  assert.deepEqual(toFlashcardGenerationDefaults(DEFAULT_STUDY_PREFERENCES), {
    cardCount: 15,
  });
  assert.equal(toDashboardStudyGoal(DEFAULT_STUDY_PREFERENCES), 20);
});

test("profile failures return safe preference defaults without blocking consumers", async () => {
  const failure = new Error("profile unavailable");
  const result = await loadStudyPreferencesWithFallback({
    get: async () => { throw failure; },
  });

  assert.deepEqual(result.preferences, DEFAULT_STUDY_PREFERENCES);
  assert.equal(result.error, failure);
});

test("invalid individual preference values normalize to their safe defaults", () => {
  assert.deepEqual(
    normalizeStudyPreferences({
      ...preferences,
      default_quiz_question_count: 7,
      default_quiz_difficulty: "expert",
      default_flashcard_set_size: 12,
      daily_study_goal: 25,
    }),
    DEFAULT_STUDY_PREFERENCES,
  );
});

test("invalid profile responses and API failures are surfaced to the page", async (t) => {
  await t.test("rejects values outside the rendered control options", async () => {
    await assert.rejects(
      loadStudyPreferences({
        get: async () => ({
          data: {
            ...preferences,
            default_quiz_question_count: 7,
          },
        }),
      }),
      { code: "INVALID_STUDY_PREFERENCES" },
    );
  });

  await t.test("propagates profile endpoint failures", async () => {
    const failure = new Error("profile request failed");
    await assert.rejects(
      saveStudyPreferences({
        patch: async () => { throw failure; },
      }, preferences),
      (error) => error === failure,
    );
  });
});
