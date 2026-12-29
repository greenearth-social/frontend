import { LitElement, css, html, nothing, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { repeat } from "lit/directives/repeat.js";
import type { FeedItemView, FilteringCounts } from "../models/feed-debug-snapshot";
import { previewMovement, type PostMovement } from "../models/preview-movement";
import { compactRelativeTime } from "../utils/relative-time";
import { generatorPresentation } from "./generator-presentation";
import { postMediaStyles, renderPostAvatar, renderPostGallery } from "./post-media";
import "@awesome.me/webawesome/dist/components/icon/icon.js";

export interface MovementChip {
  kind: "up" | "down" | "new";
  icon: "arrow-up" | "arrow-down" | "seedling";
  text: string;
  label: string;
}

/** The chip for a post's movement, or null when the post did not move. */
export function movementChip(movement: PostMovement | undefined): MovementChip | null {
  if (!movement || movement.kind === "none") return null;
  if (movement.kind === "new") {
    return { kind: "new", icon: "seedling", text: "New", label: "New post" };
  }
  const places = `${String(movement.delta)} ${movement.delta === 1 ? "position" : "positions"}`;
  return movement.kind === "up"
    ? { kind: "up", icon: "arrow-up", text: String(movement.delta), label: `Moved up ${places}` }
    : {
        kind: "down",
        icon: "arrow-down",
        text: String(movement.delta),
        label: `Moved down ${places}`,
      };
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

export const PREVIEW_PAGE_SIZE = 20;

export const PREVIEW_ANIMATION_TIMINGS = {
  fadeOut: 450,
  fadeOutStagger: 225,
  move: 1550,
  fadeIn: 450,
  fadeInStagger: 225,
} as const;

export function deletionCascadeDelay(index: number, count: number): number {
  if (count <= 1 || index <= 0) return 0;
  const boundedIndex = Math.min(index, count - 1);
  return boundedIndex * PREVIEW_ANIMATION_TIMINGS.fadeOutStagger;
}

export function revealCascadeDelay(index: number, count: number): number {
  if (count <= 1 || index <= 0) return 0;
  const boundedIndex = Math.min(index, count - 1);
  return boundedIndex * PREVIEW_ANIMATION_TIMINGS.fadeInStagger;
}

export interface PreviewPageTransition {
  removed: string[];
  leavingPage: string[];
  enteringPage: string[];
  added: string[];
}

export function previewPageTransition(
  before: FeedItemView[],
  after: FeedItemView[],
  page = 1,
): PreviewPageTransition {
  const pageStart = (Math.max(1, page) - 1) * PREVIEW_PAGE_SIZE;
  const pageEnd = pageStart + PREVIEW_PAGE_SIZE;
  const beforePage = before.slice(pageStart, pageEnd);
  const afterPage = after.slice(pageStart, pageEnd);
  const beforeUris = new Set(before.map((item) => item.atUri));
  const afterUris = new Set(after.map((item) => item.atUri));
  const beforePageUris = new Set(beforePage.map((item) => item.atUri));
  const afterPageUris = new Set(afterPage.map((item) => item.atUri));
  return {
    removed: beforePage.filter((item) => !afterUris.has(item.atUri)).map((item) => item.atUri),
    leavingPage: beforePage
      .filter((item) => afterUris.has(item.atUri) && !afterPageUris.has(item.atUri))
      .map((item) => item.atUri),
    enteringPage: afterPage
      .filter((item) => beforeUris.has(item.atUri) && !beforePageUris.has(item.atUri))
      .map((item) => item.atUri),
    added: afterPage.filter((item) => !beforeUris.has(item.atUri)).map((item) => item.atUri),
  };
}

function blueskyPostUrl(item: FeedItemView): string | null {
  if (item.postUrl) return item.postUrl;
  const match = /^at:\/\/([^/]+)\/app\.bsky\.feed\.post\/([^/?#]+)$/.exec(item.atUri);
  if (!match?.[1] || !match[2]) return null;
  return `https://bsky.app/profile/${match[1]}/post/${encodeURIComponent(match[2])}`;
}

const COUNT_FORMAT = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

function linkSite(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function renderCount(icon: string, count: number, singular: string, plural: string) {
  const label = `${String(count)} ${count === 1 ? singular : plural}`;
  return html`<span class="count ${plural}" aria-label=${label} title=${label}>
    <wa-icon library="app" name=${icon}></wa-icon>${COUNT_FORMAT.format(count)}
  </span>`;
}

/** The control in the list that had focus: on a post, or a page button. */
interface HeldFocus {
  uri: string | null;
  selector: string;
}

@customElement("settings-feed-preview")
export class SettingsFeedPreview extends LitElement {
  @property({ attribute: false }) items: FeedItemView[] = [];
  @property({ type: Boolean }) loading = false;
  @property({ type: String }) error = "";
  @property({ attribute: false }) filteringCounts: FilteringCounts | null = null;
  /** The feed as it was when the page opened; movement chips compare with it. */
  @property({ attribute: false }) baselineItems: FeedItemView[] = [];
  private heldFocus: HeldFocus | null = null;
  @state() private renderedItems: FeedItemView[] = [];
  @state() private currentPage = 1;
  @state() private phase: "idle" | "fade-out" | "move" | "fade-in" = "idle";
  @state() private removedUris = new Set<string>();
  @state() private newUris = new Set<string>();
  @state() private failedImageUrls = new Set<string>();
  private isAnimating = false;
  private animationOperation = 0;
  private activeAnimations = new Set<Animation>();
  private currentSlate: FeedItemView[] = [];

  static styles = css`
    ${postMediaStyles}

    :host {
      display: block;
      min-height: 100%;
      color: var(--color-text-default);
    }

    .status {
      display: grid;
      min-height: 15rem;
      place-items: center;
      padding: 2rem;
      color: var(--color-bluesky-text-secondary);
      text-align: center;
    }

    .feed {
      display: grid;
      gap: 0.5rem;
      padding: 0.75rem;
    }

    .pagination {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.75rem;
      padding: 0.25rem 0.75rem 1rem;
      color: var(--color-bluesky-text-secondary);
      font-size: 0.75rem;
      font-variant-numeric: tabular-nums;
    }

    .page-button {
      display: inline-grid;
      min-width: 2.75rem;
      min-height: 2.75rem;
      place-items: center;
      padding: 0;
      border: 1px solid var(--color-bluesky-pill-border);
      border-radius: 999px;
      background: var(--color-bluesky-pill);
      color: var(--color-bluesky-text);
      font-family: inherit;
      cursor: pointer;
    }

    .page-button:hover:not(:disabled),
    .page-button:focus-visible {
      background: var(--color-background-post-hover);
    }

    .page-button:focus-visible {
      outline: var(--focus-ring);
      outline-offset: var(--focus-ring-offset);
    }

    .page-button:disabled {
      cursor: default;
      opacity: 0.4;
    }

    .page-button wa-icon {
      width: 1rem;
      height: 1rem;
      font-size: 1rem;
    }

    .card {
      position: relative;
      box-sizing: border-box;
      display: block;
      overflow: hidden;
      min-height: 4.375rem;
      padding: 0.75rem;
      border: 1px solid var(--color-bluesky-line);
      border-radius: 0.875rem;
      background: transparent;
      color: var(--color-bluesky-text);
      font-family: var(--font-bluesky);
      opacity: 1;
      text-decoration: none;
      transition: opacity 450ms ease;
      will-change: transform, opacity;
    }

    .card.linked {
      cursor: pointer;
    }

    .card.linked:hover,
    .card.linked:has(.card-link:focus-visible) {
      background: var(--color-background-post-hover);
    }

    /* The link covers the whole card, so a click anywhere opens the post. The
       "Why? ›" button sits above it; a button cannot be nested in a link. */
    .card-link {
      position: absolute;
      inset: 0;
      border-radius: inherit;
    }

    .card-link:focus-visible {
      outline: var(--focus-ring);
      outline-offset: calc(var(--focus-ring-offset) * -1);
    }

    .metadata {
      display: flex;
      min-width: 0;
      align-items: center;
      gap: 0.5rem;
      line-height: 1.25rem;
    }

    .avatar-placeholder {
      background: var(--color-bluesky-pill);
      color: var(--color-bluesky-text);
    }

    .identity {
      display: grid;
      min-width: 0;
      flex: 1;
    }

    .author {
      overflow: hidden;
      color: var(--color-bluesky-text);
      font-size: 0.875rem;
      font-weight: 700;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .byline {
      display: flex;
      min-width: 0;
      color: var(--color-bluesky-text-secondary);
      font-size: 0.8125rem;
    }

    .handle {
      overflow: hidden;
      min-width: 0;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .post-time {
      flex: none;
      white-space: pre;
    }

    .post-time::before {
      content: " · ";
    }

    .card.partial {
      border-style: dashed;
    }

    .card.partial .author {
      color: var(--color-text-muted);
    }

    .source-pill {
      overflow: hidden;
      min-width: 0;
      flex: none;
      align-self: flex-start;
      padding: 0.125rem 0.45rem;
      border: 1px solid var(--color-bluesky-pill-border);
      border-radius: 999px;
      background: var(--color-bluesky-pill);
      color: var(--color-bluesky-text);
      font-size: 0.625rem;
      font-weight: 700;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .engagement {
      display: flex;
      min-height: 1.25rem;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.25rem 1.25rem;
      margin-top: 0.625rem;
      color: var(--color-bluesky-text-secondary);
      font-size: 0.75rem;
      font-variant-numeric: tabular-nums;
    }

    .count {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
    }

    .count wa-icon {
      width: 1rem;
      height: 1rem;
      font-size: 1rem;
    }

    /* Movement chip and "Why? ›" in one pill at the end of the row. */
    .rank-pill {
      position: relative;
      z-index: 1;
      display: inline-flex;
      min-width: 0;
      flex: none;
      align-items: center;
      margin-left: auto;
      padding: 0.125rem 0.625rem;
      border: 1px solid var(--color-bluesky-pill-border);
      border-radius: 999px;
      background: var(--color-bluesky-pill);
    }

    .pill-sep {
      margin: 0 0.4rem;
      color: var(--color-text-muted);
      font-weight: 700;
    }

    .why-btn {
      position: relative;
      padding: 0;
      border: 0;
      background: none;
      color: var(--color-text-link);
      font: inherit;
      font-size: 0.75rem;
      font-weight: 700;
      cursor: pointer;
    }

    /* A 44px-high tap area without making the pill taller. */
    .why-btn::after {
      position: absolute;
      inset: -0.875rem -0.5rem;
      content: "";
    }

    .why-btn:focus-visible {
      outline: var(--focus-ring);
      outline-offset: var(--focus-ring-offset);
    }

    .movement {
      display: inline-flex;
      flex: none;
      align-items: center;
      gap: 0.125rem;
      color: var(--color-text-muted);
      font-size: 0.6875rem;
      font-variant-numeric: tabular-nums;
      font-weight: 700;
    }

    .movement wa-icon {
      width: 1rem;
      height: 1rem;
      font-size: 1rem;
    }

    .movement.up {
      color: var(--color-text-success);
    }

    .movement.down {
      color: var(--color-text-danger);
    }

    .movement.new {
      color: var(--color-text-link);
    }

    .post-body {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 0.625rem;
      margin-top: 0.5rem;
    }

    .post-text {
      margin: 0;
      color: var(--color-bluesky-text);
      font-size: 0.875rem;
      line-height: 1.25rem;
      overflow-wrap: anywhere;
      white-space: pre-wrap;
    }

    .media-tile {
      background: var(--color-bluesky-pill);
      color: var(--color-bluesky-text-secondary);
    }

    .video-box,
    .link-image {
      position: relative;
      display: grid;
      overflow: hidden;
      width: 100%;
      place-items: center;
    }

    .video-box {
      box-sizing: border-box;
      aspect-ratio: 16 / 9;
      border: 1px solid var(--color-bluesky-line);
      border-radius: 0.5rem;
      background: var(--color-bluesky-bg);
    }

    .video-thumbnail,
    .link-image img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .video-thumbnail {
      filter: brightness(0.75);
    }

    .video-label {
      position: relative;
      padding: 0.375rem 0.75rem;
      border-radius: 999px;
      background: var(--color-bluesky-bg);
      color: var(--color-bluesky-text);
      font-size: 0.8125rem;
      font-weight: 700;
    }

    .link-card {
      overflow: hidden;
      border: 1px solid var(--color-bluesky-line);
      border-radius: 0.5rem;
    }

    .link-image {
      aspect-ratio: 1.91 / 1;
      background: var(--color-bluesky-pill);
      color: var(--color-bluesky-text-secondary);
    }

    .link-details {
      display: grid;
      gap: 0.125rem;
      padding: 0.5rem 0.75rem;
      overflow-wrap: anywhere;
    }

    .link-title {
      color: var(--color-bluesky-text);
      font-size: 0.8125rem;
      font-weight: 700;
      line-height: 1.125rem;
    }

    .link-site {
      color: var(--color-bluesky-text-secondary);
      font-size: 0.75rem;
    }

    .fade-out .card.removed {
      opacity: 0;
      transition-delay: var(--removal-delay, 0ms);
    }

    .move .card.new {
      opacity: 0;
    }

    .fade-in .card.new {
      animation: reveal-card 450ms ease both;
      animation-delay: var(--reveal-delay, 0ms);
    }

    @keyframes reveal-card {
      from {
        opacity: 0;
      }
      to {
        opacity: 1;
      }
    }

    @media (max-width: 1023px) {
      /* A tap anywhere on a card opens "Why?", which has "Open in Bluesky":
         one tab stop per post. */
      .card-link {
        display: none;
      }

      .rank-pill,
      .why-btn {
        position: static;
      }

      .why-btn::after {
        z-index: 1;
        inset: 0;
      }

      .pagination {
        gap: 0.5rem;
      }

      .page-button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 0.25rem;
        padding: 0 0.75rem;
      }

      /* "‹ Prev · Page n of N · Next ›". */
      .page-button.previous::after {
        content: "Prev";
      }

      .page-button.next::before {
        content: "Next";
      }

      .page-count::before {
        content: "· ";
      }

      .page-count::after {
        content: " ·";
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .card {
        transition: none;
      }
    }
  `;

  // Noted as it happens: moving a card or disabling a page button takes its
  // focus away, and the next render gives it back.
  private readonly noteFocus = (event: Event): void => {
    const focused = event.target;
    if (!(focused instanceof HTMLElement)) return;
    if (focused.classList.contains("page-button")) {
      const label = focused.getAttribute("aria-label") ?? "";
      this.heldFocus = { uri: null, selector: `.page-button[aria-label="${label}"]` };
      return;
    }
    const uri = focused.closest<HTMLElement>("[data-uri]")?.dataset["uri"];
    if (uri === undefined) return;
    const selector = focused.classList.contains("why-btn") ? ".why-btn" : ".card-link";
    this.heldFocus = { uri, selector };
  };

  // Focus that moved on by the person's own doing is not to be taken back: to
  // another element, or away with a click or a tap.
  private readonly noteFocusLeft = (event: Event): void => {
    const next = (event as FocusEvent).relatedTarget;
    if (next instanceof Node && !this.renderRoot.contains(next)) this.heldFocus = null;
  };

  private readonly dropHeldFocus = (): void => {
    this.heldFocus = null;
  };

  connectedCallback(): void {
    super.connectedCallback();
    this.renderRoot.addEventListener("focusin", this.noteFocus);
    this.renderRoot.addEventListener("focusout", this.noteFocusLeft);
    window.addEventListener("pointerdown", this.dropHeldFocus, true);
  }

  disconnectedCallback(): void {
    window.removeEventListener("pointerdown", this.dropHeldFocus, true);
    this.heldFocus = null;
    super.disconnectedCallback();
  }

  protected willUpdate(changed: PropertyValues<this>): void {
    if (changed.has("items")) {
      this.failedImageUrls = new Set();
      if (this.isAnimating) this.cancelActiveAnimation();
      this.currentSlate = [...this.items];
      this.currentPage = Math.min(this.currentPage, this.totalPagesFor(this.currentSlate));
      this.renderedItems = this.pageItems(this.currentSlate, this.currentPage);
    }
  }

  protected updated(): void {
    this.returnFocus();
  }

  private returnFocus(): void {
    const held = this.heldFocus;
    if (!held) return;
    // Focus is only given back when nothing else has it.
    const active = document.activeElement;
    if (active !== null && active !== document.body) return;
    const root: ParentNode = this.renderRoot;
    const scope =
      held.uri === null
        ? root
        : [...root.querySelectorAll<HTMLElement>(".feed > [data-uri]")].find(
            (card) => card.dataset["uri"] === held.uri,
          );
    const control = scope?.querySelector<HTMLElement>(held.selector) ?? null;
    const disabled = control instanceof HTMLButtonElement && control.disabled;
    // A page button comes back once the run or the movement is over.
    if (disabled && (this.loading || this.phase !== "idle")) return;
    if (control && !disabled) control.focus({ preventScroll: true });
    else this.firstVisibleWhyButton()?.focus({ preventScroll: true });
  }

  // The first "Why? ›" inside what the scrolled list shows, else the first one.
  private firstVisibleWhyButton(): HTMLButtonElement | undefined {
    const buttons = [...this.renderRoot.querySelectorAll<HTMLButtonElement>(".why-btn")];
    const clip = this.closest(".feed-scroll")?.getBoundingClientRect();
    const top = Math.max(0, clip?.top ?? 0);
    const bottom = Math.min(window.innerHeight, clip?.bottom ?? window.innerHeight);
    return (
      buttons.find((button) => {
        const rect = button.getBoundingClientRect();
        return rect.top >= top && rect.bottom <= bottom;
      }) ?? buttons[0]
    );
  }

  /**
   * Moves the visible posts to `nextItems`. The person stays on their page, or
   * the last one if there are fewer.
   */
  async animateTo(nextItems: FeedItemView[], fromItems?: FeedItemView[]): Promise<void> {
    const supersedesAnimation = this.isAnimating;
    const current = [...(fromItems ?? (supersedesAnimation ? this.items : this.currentSlate))];
    if (supersedesAnimation) this.cancelActiveAnimation();
    const animationOperation = ++this.animationOperation;
    this.isAnimating = true;
    const next = [...nextItems];
    const outgoingPage = Math.min(this.currentPage, this.totalPagesFor(current));
    const nextPage = Math.min(outgoingPage, this.totalPagesFor(next));
    const currentVisible = this.pageItems(current, outgoingPage);
    const nextVisible = this.pageItems(next, nextPage);
    const currentVisibleUris = new Set(currentVisible.map((item) => item.atUri));
    const nextVisibleUris = new Set(nextVisible.map((item) => item.atUri));
    try {
      // The page number changes together with the posts.
      this.currentPage = outgoingPage;
      if (fromItems || supersedesAnimation) {
        this.currentSlate = current;
        this.renderedItems = currentVisible;
        this.removedUris = new Set();
        this.newUris = new Set();
        this.phase = "idle";
        await this.updateComplete;
        if (!this.isCurrentAnimation(animationOperation)) return;
      }
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reducedMotion) {
        // No animation at all: the new order appears in one render.
        this.currentSlate = next;
        this.currentPage = nextPage;
        this.renderedItems = nextVisible;
        await this.updateComplete;
        return;
      }

      // Only the visible page participates in the animation. The complete
      // `next` slate is still adopted below so pagination exposes every
      // off-page change as soon as the transition finishes.
      this.removedUris = new Set(
        currentVisible.filter((item) => !nextVisibleUris.has(item.atUri)).map((item) => item.atUri),
      );
      // With nothing leaving, a fade-out would only hold back the move.
      if (this.removedUris.size > 0) {
        this.phase = "fade-out";
        await this.updateComplete;
        if (!this.isCurrentAnimation(animationOperation)) return;
        await delay(
          PREVIEW_ANIMATION_TIMINGS.fadeOut +
            deletionCascadeDelay(this.removedUris.size - 1, this.removedUris.size),
        );
        if (!this.isCurrentAnimation(animationOperation)) return;
      }

      const oldElements = [...this.renderRoot.querySelectorAll<HTMLElement>(".feed > [data-uri]")];
      const oldRects = new Map(
        oldElements
          .filter((element) => nextVisibleUris.has(element.dataset.uri ?? ""))
          .map((element) => [element.dataset.uri ?? "", element.getBoundingClientRect()]),
      );
      // A card that stays visible moves if its position changed: with the same
      // rank it can still sit elsewhere, below cards of another height.
      const movingUris = new Set(
        nextVisible
          .filter((item) => currentVisibleUris.has(item.atUri))
          .map((item) => item.atUri),
      );

      this.currentSlate = next;
      this.currentPage = nextPage;
      this.removedUris = new Set();
      this.newUris = new Set(
        nextVisible.filter((item) => !currentVisibleUris.has(item.atUri)).map((item) => item.atUri),
      );
      this.renderedItems = nextVisible;
      this.phase = "move";
      await this.updateComplete;
      if (!this.isCurrentAnimation(animationOperation)) return;

      if (movingUris.size > 0) {
        const animations = [...this.renderRoot.querySelectorAll<HTMLElement>(".feed > [data-uri]")]
          .filter((element) => movingUris.has(element.dataset.uri ?? ""))
          .map((element) => {
            const oldRect = oldRects.get(element.dataset.uri ?? "");
            const newRect = element.getBoundingClientRect();
            return { element, offset: oldRect ? oldRect.top - newRect.top : 0 };
          })
          .filter(({ offset }) => offset !== 0)
          .map(({ element, offset }) => {
            return this.waitForAnimation(
              element.animate(
                [{ transform: `translateY(${String(offset)}px)` }, { transform: "none" }],
                {
                  duration: PREVIEW_ANIMATION_TIMINGS.move,
                  easing: "cubic-bezier(0.4, 0, 0.2, 1)",
                },
              ),
            );
          });
        await Promise.all(animations);
        if (!this.isCurrentAnimation(animationOperation)) return;
      }

      this.phase = "fade-in";
      await this.updateComplete;
      if (!this.isCurrentAnimation(animationOperation)) return;
      await delay(
        PREVIEW_ANIMATION_TIMINGS.fadeIn +
          revealCascadeDelay(this.newUris.size - 1, this.newUris.size),
      );
    } finally {
      if (this.isCurrentAnimation(animationOperation)) {
        // Re-assert the final page before marking the animation idle so a
        // delayed Lit update can never leave a card paired with the wrong
        // movement chip.
        this.currentSlate = next;
        this.currentPage = nextPage;
        this.renderedItems = nextVisible;
        this.removedUris = new Set();
        this.newUris = new Set();
        this.phase = "idle";
        this.isAnimating = false;
      }
    }
  }

  settleAsOrigin(items: FeedItemView[]): void {
    if (this.isAnimating) this.cancelActiveAnimation();
    const settled = [...items];
    this.currentSlate = settled;
    this.currentPage = 1;
    this.renderedItems = settled.slice(0, PREVIEW_PAGE_SIZE);
    this.removedUris = new Set();
    this.newUris = new Set();
    this.phase = "idle";
  }

  private cancelActiveAnimation(): void {
    this.animationOperation++;
    for (const animation of this.activeAnimations) {
      try {
        animation.cancel();
      } catch {
        // A detached or test-provided animation may already be settled.
      }
    }
    this.activeAnimations.clear();
    this.isAnimating = false;
    this.removedUris = new Set();
    this.newUris = new Set();
    this.phase = "idle";
  }

  private isCurrentAnimation(operation: number): boolean {
    return this.isAnimating && operation === this.animationOperation;
  }

  private async waitForAnimation(animation: Animation): Promise<void> {
    this.activeAnimations.add(animation);
    try {
      await animation.finished;
    } catch {
      // Cancellation is the expected way a newer feed or preview takes over.
    } finally {
      this.activeAnimations.delete(animation);
    }
  }

  render() {
    if (this.loading && this.renderedItems.length === 0) {
      return html`<div class="status" role="status">Loading your current feed…</div>`;
    }
    // The page shows the error with its Retry; with no posts, that is all there is to say.
    if (this.error && this.renderedItems.length === 0) return nothing;
    if (this.renderedItems.length === 0) {
      return html`<div class="status">No posts are available for this feed yet.</div>`;
    }
    const totalPages = this.totalPagesFor(this.currentSlate);
    const paginationDisabled = this.loading || this.phase !== "idle";
    // Chips compare with the opening feed and show only once a run has
    // finished. Without a baseline there is nothing to compare with.
    const movements =
      this.phase === "idle" && this.baselineItems.length > 0
        ? previewMovement(this.baselineItems, this.currentSlate).byUri
        : null;
    return html`
      <div class="feed ${this.phase}">
        ${repeat(
          this.renderedItems,
          (item) => item.atUri,
          (item) => this.renderCard(item, movements),
        )}
      </div>
      ${
        totalPages > 1
          ? html`<nav class="pagination" aria-label="Feed preview pagination">
              <button
                class="page-button previous"
                type="button"
                aria-label="Previous preview page"
                ?disabled=${paginationDisabled || this.currentPage === 1}
                @click=${() => {
                  this.setPage(this.currentPage - 1);
                }}
              >
                <wa-icon library="app" name="chevron-left"></wa-icon>
              </button>
              <span class="page-count">Page ${this.currentPage} of ${totalPages}</span>
              <button
                class="page-button next"
                type="button"
                aria-label="Next preview page"
                ?disabled=${paginationDisabled || this.currentPage === totalPages}
                @click=${() => {
                  this.setPage(this.currentPage + 1);
                }}
              >
                <wa-icon library="app" name="chevron-right"></wa-icon>
              </button>
            </nav>`
          : nothing
      }
    `;
  }

  private pageItems(items: FeedItemView[], page: number): FeedItemView[] {
    const start = (page - 1) * PREVIEW_PAGE_SIZE;
    return items.slice(start, start + PREVIEW_PAGE_SIZE);
  }

  private totalPagesFor(items: FeedItemView[]): number {
    return Math.max(1, Math.ceil(items.length / PREVIEW_PAGE_SIZE));
  }

  private setPage(page: number): void {
    if (this.loading || this.phase !== "idle") return;
    const nextPage = Math.min(Math.max(1, page), this.totalPagesFor(this.currentSlate));
    if (nextPage === this.currentPage) return;
    this.currentPage = nextPage;
    this.renderedItems = this.pageItems(this.currentSlate, nextPage);
    // On a phone the pager is at the end of a short list: start the new page at
    // its top.
    if (window.matchMedia("(max-width: 1023px)").matches) {
      const scroller = this.closest(".feed-scroll");
      if (scroller) scroller.scrollTop = 0;
    }
  }

  private markImageFailed(url: string): void {
    this.failedImageUrls = new Set([...this.failedImageUrls, url]);
  }

  private renderVideo(thumbnailUrl: string | null) {
    return html`<div class="video-box">
      ${
        thumbnailUrl && !this.failedImageUrls.has(thumbnailUrl)
          ? html`<img
              class="video-thumbnail"
              src=${thumbnailUrl}
              alt=""
              width="640"
              height="360"
              loading="lazy"
              decoding="async"
              @error=${() => {
                this.markImageFailed(thumbnailUrl);
              }}
            />`
          : nothing
      }
      <span class="video-label">Watch on Bluesky</span>
    </div>`;
  }

  private renderLinkCard(linkCard: NonNullable<FeedItemView["linkCard"]>) {
    const { imageUrl, title, url } = linkCard;
    const site = linkSite(url);
    return html`<div class="link-card">
      ${
        imageUrl
          ? html`<div class="link-image">
              ${
                this.failedImageUrls.has(imageUrl)
                  ? html`<span
                      class="image-unavailable"
                      role="img"
                      aria-label="Link preview image unavailable"
                      >Image unavailable</span
                    >`
                  : html`<img
                      src=${imageUrl}
                      alt=""
                      width="600"
                      height="314"
                      loading="lazy"
                      decoding="async"
                      @error=${() => {
                        this.markImageFailed(imageUrl);
                      }}
                    />`
              }
            </div>`
          : nothing
      }
      <div class="link-details">
        <span class="link-title">${title || site}</span>
        ${title ? html`<span class="link-site">${site}</span>` : nothing}
      </div>
    </div>`;
  }

  private renderPostBody(item: FeedItemView, displayName: string, postUrl: string | null) {
    if (item.isPartial) {
      // .post-text keeps whitespace, so nothing may surround the text in the template.
      const fallback = postUrl
        ? "Ranked by MySky. Open this post in Bluesky."
        : "Ranked by MySky. Full post details are temporarily unavailable.";
      return html`<div class="post-body">
        <p class="post-text">${fallback}</p>
      </div>`;
    }

    // A link card's only image is its thumbnail, so it is not repeated as a gallery.
    const imageUrls = item.linkCard ? [] : item.imageUrls;
    const hasVideo = Boolean(item.videoUrl || item.videoThumbnailUrl);
    const hasMedia = imageUrls.length > 0 || hasVideo || item.linkCard !== null;
    const text = item.content.trim()
      ? item.content
      : hasMedia
        ? ""
        : item.mediaLabels.join(", ") || "Post";

    return html`<div class="post-body">
      ${text ? html`<p class="post-text">${text}</p>` : nothing}
      ${renderPostGallery({
        imageUrls,
        displayName,
        failedUrls: this.failedImageUrls,
        tileHref: null,
        onImageError: (url) => {
          this.markImageFailed(url);
        },
      })}
      ${hasVideo ? this.renderVideo(item.videoThumbnailUrl) : nothing}
      ${item.linkCard ? this.renderLinkCard(item.linkCard) : nothing}
    </div>`;
  }

  /**
   * Puts focus on a post's "Why? ›" without scrolling: the post with `uri`. When
   * `uri` is null or not on this page, the first "Why? ›" on screen.
   */
  focusWhyButton(uri: string | null): void {
    const cards = [...this.renderRoot.querySelectorAll<HTMLElement>(".feed > [data-uri]")];
    const card = uri === null ? undefined : cards.find((c) => c.dataset["uri"] === uri);
    const button =
      card?.querySelector<HTMLButtonElement>(".why-btn") ?? this.firstVisibleWhyButton();
    button?.focus({ preventScroll: true });
  }

  private openWhy(uri: string): void {
    this.dispatchEvent(
      new CustomEvent("open-why", { detail: { uri }, bubbles: true, composed: true }),
    );
  }

  private renderCard(item: FeedItemView, movements: Map<string, PostMovement> | null) {
    const source = generatorPresentation(item.generators[0]?.name);
    const displayName = item.displayName || item.author;
    const handle = item.author.startsWith("@") ? item.author : `@${item.author}`;
    const postAge = compactRelativeTime(item.createdAt);
    const postUrl = blueskyPostUrl(item);
    const chip = movementChip(movements?.get(item.atUri));
    const removedItems = this.renderedItems.filter((candidate) =>
      this.removedUris.has(candidate.atUri),
    );
    const removalIndex = removedItems.findIndex((candidate) => candidate.atUri === item.atUri);
    const removalDelay = deletionCascadeDelay(removalIndex, removedItems.length);
    const newItems = this.renderedItems.filter((candidate) => this.newUris.has(candidate.atUri));
    const revealIndex = newItems.findIndex((candidate) => candidate.atUri === item.atUri);
    const revealDelay = revealCascadeDelay(revealIndex, newItems.length);
    const content = html`
      <div class="metadata">
        ${item.isPartial ? nothing : renderPostAvatar(item.avatarUrl, displayName.replace(/^@/, ""))}
        <div class="identity">
          <span class="author">${item.isPartial ? "Post details unavailable" : displayName}</span>
          ${
            item.isPartial
              ? nothing
              : html`<span class="byline">
                  <span class="handle">${handle}</span>
                  ${
                    postAge
                      ? html`<time class="post-time" datetime=${item.createdAt}>${postAge}</time>`
                      : nothing
                  }
                </span>`
          }
        </div>
        <span class="source-pill candidate-pill">${source.label}</span>
      </div>
      ${this.renderPostBody(item, displayName, postUrl)}
      <div class="engagement">
        ${
          item.isPartial
            ? nothing
            : [
                renderCount("chat", item.replyCount, "reply", "replies"),
                renderCount("repost", item.repostCount, "repost", "reposts"),
                renderCount("heart", item.likeCount, "like", "likes"),
              ]
        }
        <span class="rank-pill">
          ${
            chip
              ? html`<span
                    class="movement ${chip.kind}"
                    aria-label=${chip.label}
                    title=${chip.label}
                  >
                    <wa-icon library="app" name=${chip.icon}></wa-icon>${chip.text}
                  </span>
                  <span class="pill-sep" aria-hidden="true">·</span>`
              : nothing
          }
          <button
            class="why-btn"
            type="button"
            aria-label="Why? See why the post by ${displayName} is in your feed"
            @click=${() => {
              this.openWhy(item.atUri);
            }}
          >
            Why? <span aria-hidden="true">›</span>
          </button>
        </span>
      </div>
    `;
    const className = `card ${postUrl ? "linked" : ""} ${item.isPartial ? "partial" : ""} ${this.removedUris.has(item.atUri) ? "removed" : ""} ${this.newUris.has(item.atUri) ? "new" : ""}`;
    const style = `--removal-delay:${String(removalDelay)}ms;--reveal-delay:${String(revealDelay)}ms`;
    // The link is a sibling of the content (not its parent) so the "Why? ›"
    // button is not nested inside a link. It comes last so it paints over any
    // positioned media; the pill has a z-index and stays above it.
    return html`<article class=${className} data-uri=${item.atUri} style=${style}>
      ${content}
      ${
        postUrl
          ? html`<a
              class="card-link"
              href=${postUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open post by ${displayName} in Bluesky"
            ></a>`
          : nothing
      }
    </article>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "settings-feed-preview": SettingsFeedPreview;
  }
}
