// The color each concept carries, in the prose and in the figures. A role's hex is declared in
// `src/app.css`; a concept's label is the word the page's own prose uses for it.

export const roles = ["prose", "vibe", "agentic", "verify", "context"] as const;

export type ColorRole = (typeof roles)[number];

export const concepts = {
  spec: { label: "spec", color: "context" },
  stage: { label: "implement", color: "agentic" },
  verify: { label: "verify", color: "verify" },
} satisfies Record<string, { label: string; color: ColorRole }>;
