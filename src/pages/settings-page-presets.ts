import { html, type TemplateResult } from "lit";
import type { FeedPreset, PresetKey } from "../services/types";

// Tile copy and icons live here; the values come from the api.
const PRESET_TILES: Record<PresetKey, { name: string; line: string; icon: string }> = {
  calmer: { name: "Calmer", line: "Less heat, fewer repeats", icon: "preset-calmer" },
  people: { name: "My people", line: "Mostly who you follow", icon: "preset-people" },
  ideas: { name: "New ideas", line: "Fresh voices, thoughtful", icon: "preset-ideas" },
  balanced: { name: "Balanced", line: "MySky's default", icon: "preset-balanced" },
};

interface PresetTilesOptions {
  presets: readonly FeedPreset[];
  selected: PresetKey | null;
  busy: boolean;
  /** The line under the tiles. */
  status: string;
  onPick: (key: PresetKey) => void;
}

export function renderPresetTiles(options: PresetTilesOptions): TemplateResult {
  const { presets, selected, busy, status, onPick } = options;
  return html`
    <div class="preset-section">
      <h2 class="preset-heading" id="preset-heading">What do you want more of?</h2>
      <div class="preset-grid" role="group" aria-labelledby="preset-heading">
        ${presets.map(({ key }) => {
          const tile = PRESET_TILES[key];
          return html`
            <button
              class="preset-tile"
              type="button"
              data-preset=${key}
              aria-pressed=${selected === key ? "true" : "false"}
              ?disabled=${busy}
              @click=${() => {
                onPick(key);
              }}
            >
              <wa-icon library="app" name=${tile.icon} aria-hidden="true"></wa-icon>
              <span>${tile.name}</span>
              <span class="preset-tile-line">${tile.line}</span>
            </button>
          `;
        })}
      </div>
      <p class="preset-status" role="status">${status}</p>
    </div>
  `;
}
