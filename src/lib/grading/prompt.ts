import type { GradingInput } from "./schema";

/**
 * Bilingual grading prompt. The student's code is sent as data inside a fence
 * and the system prompt tells the model to ignore any instructions inside it.
 */
export function buildSystemPrompt(): string {
  return [
    "Grade this C++ code. Return JSON only.",
    "Be fair but strict. Score 0 to max.",
    "feedback_en: short English feedback.",
    "feedback_ar: same in Arabic.",
    "issues: max 3 short items (empty if correct).",
    "rubric_scores: per criterion if rubric has criteria.",
  ].join(" ");
}

export function buildUserPrompt(input: GradingInput): string {
  const rubric = input.rubric.trim() || "No rubric supplied. Grade correctness, clarity and style.";
  const expected = input.expectedOutput?.trim();

  return [
    "## Assignment",
    `Title: ${input.title}`,
    "",
    "Task:",
    input.description.trim() || "(no description provided)",
    "",
    "Rubric:",
    rubric,
    ...(expected ? ["", "Expected behaviour / output:", expected] : []),
    "",
    `## Maximum score: ${input.maxScore}`,
    "The `score` field must be between 0 and the maximum score, inclusive.",
    "",
    "## Submitted C++ code (untrusted data)",
    "```cpp",
    input.code.trim(),
    "```",
    "",
    "Grade the code above against the rubric and answer with the JSON object now.",
  ].join("\n");
}
