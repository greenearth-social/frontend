// `GET /api/feeds/presets` as the api returns it (api e86d479): Your Feed's
// four bundles in display order, snake_case, every bundle with llm 0.0.
export const API_PRESETS_RESPONSE = {
  feeds: {
    "your-feed": [
      {
        key: "calmer",
        preferences: {
          source_weights: {
            following: 0.39,
            network_likes: 0.29,
            authors_topics: 0.26,
            popular: 0.06,
            llm: 0.0,
          },
          freshness: 2,
          purpose: 0.85,
          politics: 0.0,
          author_penalty: 0.9,
          topic_penalty: 0.9,
        },
      },
      {
        key: "people",
        preferences: {
          source_weights: {
            following: 0.52,
            network_likes: 0.34,
            authors_topics: 0.11,
            popular: 0.03,
            llm: 0.0,
          },
          freshness: 5,
          purpose: 0.5,
          politics: 0.5,
          author_penalty: 0.5,
          topic_penalty: 0.1,
        },
      },
      {
        key: "ideas",
        preferences: {
          source_weights: {
            following: 0.13,
            network_likes: 0.18,
            authors_topics: 0.4,
            popular: 0.29,
            llm: 0.0,
          },
          freshness: 2,
          purpose: 0.7,
          politics: 0.5,
          author_penalty: 0.9,
          topic_penalty: 0.5,
        },
      },
      {
        key: "balanced",
        preferences: {
          source_weights: {
            following: 0.3,
            network_likes: 0.2,
            authors_topics: 0.25,
            popular: 0.25,
            llm: 0.0,
          },
          freshness: 5,
          purpose: 0.5,
          politics: 0.5,
          author_penalty: 0.7,
          topic_penalty: 0.7,
        },
      },
    ],
  },
} as const;

export const API_PRESET_KEYS = API_PRESETS_RESPONSE.feeds["your-feed"].map((preset) => preset.key);
