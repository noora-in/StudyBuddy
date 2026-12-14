export const DEFAULT_STUDY_PREFERENCES = {
  default_quiz_question_count: 10,
  default_quiz_difficulty: "Medium",
  default_flashcard_set_size: 15,
  daily_study_goal: 20,
};

const quizQuestionCounts = [5, 10, 15, 20];
const quizDifficulties = ["Easy", "Medium", "Hard"];
const flashcardSetSizes = [10, 15, 20];
const dailyStudyGoals = [10, 20, 30];

export function normalizeStudyPreferences(data) {
  return {
    default_quiz_question_count: quizQuestionCounts.includes(data?.default_quiz_question_count)
      ? data.default_quiz_question_count
      : DEFAULT_STUDY_PREFERENCES.default_quiz_question_count,
    default_quiz_difficulty: quizDifficulties.includes(data?.default_quiz_difficulty)
      ? data.default_quiz_difficulty
      : DEFAULT_STUDY_PREFERENCES.default_quiz_difficulty,
    default_flashcard_set_size: flashcardSetSizes.includes(data?.default_flashcard_set_size)
      ? data.default_flashcard_set_size
      : DEFAULT_STUDY_PREFERENCES.default_flashcard_set_size,
    daily_study_goal: dailyStudyGoals.includes(data?.daily_study_goal)
      ? data.daily_study_goal
      : DEFAULT_STUDY_PREFERENCES.daily_study_goal,
  };
}

function assertStudyPreferences(data) {
  const normalized = normalizeStudyPreferences(data);
  if (
    !data ||
    normalized.default_quiz_question_count !== data.default_quiz_question_count ||
    normalized.default_quiz_difficulty !== data.default_quiz_difficulty ||
    normalized.default_flashcard_set_size !== data.default_flashcard_set_size ||
    normalized.daily_study_goal !== data.daily_study_goal
  ) {
    const error = new Error("The server returned invalid study preferences. Please try again.");
    error.code = "INVALID_STUDY_PREFERENCES";
    throw error;
  }

  return normalized;
}

export async function loadStudyPreferences(api) {
  const { data } = await api.get("/api/profile");
  return assertStudyPreferences(data);
}

export async function loadStudyPreferencesWithFallback(api) {
  try {
    return {
      preferences: await loadStudyPreferences(api),
      error: null,
    };
  } catch (error) {
    return {
      preferences: DEFAULT_STUDY_PREFERENCES,
      error,
    };
  }
}

export async function saveStudyPreferences(api, preferences) {
  const payload = assertStudyPreferences(preferences);
  const { data } = await api.patch("/api/profile", payload);
  return assertStudyPreferences(data);
}

export function toQuizGenerationDefaults(preferences) {
  const normalized = normalizeStudyPreferences(preferences);
  return {
    questionCount: normalized.default_quiz_question_count,
    difficulty: normalized.default_quiz_difficulty.toLowerCase(),
  };
}

export function toFlashcardGenerationDefaults(preferences) {
  return { cardCount: normalizeStudyPreferences(preferences).default_flashcard_set_size };
}

export function toDashboardStudyGoal(preferences) {
  return normalizeStudyPreferences(preferences).daily_study_goal;
}
