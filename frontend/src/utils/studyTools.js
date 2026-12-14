export function getAnsweredQuestionCount(answers) {
  return Object.values(answers).filter(Boolean).length;
}

export function getFlashcardProgress(cards) {
  const learned = cards.filter((card) => card.status === "learned").length;
  return {
    learned,
    total: cards.length,
    percentage: cards.length ? Math.round((learned / cards.length) * 100) : 0,
  };
}

export function getQuizPercentage(correct, total) {
  return total ? Math.round((correct / total) * 100) : 0;
}

export function getQuizStats(attempts) {
  const scores = attempts
    .map((attempt) => Number(attempt.percentage))
    .filter(Number.isFinite);

  return {
    completed: attempts.length,
    averageScore: scores.length
      ? Math.round(scores.reduce((total, score) => total + score, 0) / scores.length)
      : null,
  };
}
