export interface GeneratorPresentation {
  color: string;
  border: string;
  label: string;
}

const NEUTRAL: GeneratorPresentation = {
  color: "var(--color-data-neutral)",
  border: "var(--color-data-neutral)",
  label: "Other",
};

const AUTHOR_TOPIC: GeneratorPresentation = {
  color: "var(--color-data-interests)",
  border: "var(--color-data-interests)",
  label: "Author/Topic",
};

const RANDOM: GeneratorPresentation = { ...NEUTRAL, label: "random" };

export const GENERATOR_PRESENTATIONS = {
  two_tower: AUTHOR_TOPIC,
  two_tower_empty_history: AUTHOR_TOPIC,
  followed_users: {
    color: "var(--color-data-follow-text)",
    border: "var(--color-data-follow)",
    label: "Following",
  },
  popularity: {
    color: "var(--color-data-popular)",
    border: "var(--color-data-popular)",
    label: "Popular",
  },
  post_similarity: {
    color: "var(--color-data-neutral)",
    border: "var(--color-data-neutral)",
    label: "Similar",
  },
  network_likes: {
    color: "var(--color-data-liked)",
    border: "var(--color-data-liked)",
    label: "Followed Likes",
  },
  llm_query_vector: {
    color: "var(--color-data-prompt)",
    border: "var(--color-data-prompt)",
    label: "Prompt",
  },
  random_posts: RANDOM,
} satisfies Record<string, GeneratorPresentation>;

export const GENERATOR_LEGEND: readonly GeneratorPresentation[] = [
  AUTHOR_TOPIC,
  GENERATOR_PRESENTATIONS.followed_users,
  GENERATOR_PRESENTATIONS.network_likes,
  GENERATOR_PRESENTATIONS.llm_query_vector,
  GENERATOR_PRESENTATIONS.popularity,
  GENERATOR_PRESENTATIONS.post_similarity,
  { ...NEUTRAL, label: "Random" },
];

export function generatorPresentation(name: string | undefined): GeneratorPresentation {
  if (!name) return NEUTRAL;
  const presentations: Record<string, GeneratorPresentation> = GENERATOR_PRESENTATIONS;
  return presentations[name] ?? { ...NEUTRAL, label: name };
}
