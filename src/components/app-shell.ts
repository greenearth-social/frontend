import "@awesome.me/webawesome/dist/components/avatar/avatar.js";
import "@awesome.me/webawesome/dist/components/callout/callout.js";
import "@awesome.me/webawesome/dist/components/spinner/spinner.js";

import { MobxLitElement } from "@adobe/lit-mobx";
import { html, css } from "lit";
import { customElement, state } from "lit/decorators.js";
import { getRootStore } from "../main";
import { ALGORITHMS, feedAnalyticsProperties, type AlgorithmId } from "../constants/algorithms";
import type { RootStore } from "../stores/root-store";
import {
  feedScopedPath,
  keptRouteQuery,
  parseRouteQuery,
  presetKeyFromQuery,
  resolveFeedScopedRoute,
  tuneControlFromQuery,
  whyUriFromQuery,
  type AppPage,
} from "../utils/app-route";
import "../pages/feed-page";
import "../pages/settings-page";
import "../pages/feedback-page";
import "../pages/not-found-page";

// The menu is one flat list for your feed; the panel never lists another feed.
const MENU_FEED: AlgorithmId = "your-feed";
const MENU_ITEMS = [
  { icon: "controls", label: "Tune your feed", page: "settings" },
  { icon: "activity", label: "Why am I seeing these posts?", page: "feed" },
  { icon: "chat", label: "Send feedback", page: "feedback" },
] satisfies { icon: string; label: string; page: AppPage }[];

type AuthFailureCategory =
  | "access_denied"
  | "provider_error"
  | "callback_failed"
  | "missing_token"
  | "token_exchange_failed";

const AUTH_CANCELED_MESSAGE = "Sign in was canceled. You can try again when you're ready.";
const AUTH_FAILED_MESSAGE = "We couldn't sign you in. Please try again.";

@customElement("app-shell")
export class AppShell extends MobxLitElement {
  private _currentRoute = "/feed";
  // The hash query of the current route (`?why=` on the feed, `?tune=` and
  // `?preset=` on Tune).
  private _routeQuery = new URLSearchParams();
  private _currentPage: AppPage = "feed";
  private _currentFeed: AlgorithmId = "your-feed";
  private _drawerOpen = false;
  @state() private _desktopSidebarCollapsed = false;
  @state() private _authFailureMessage = "";
  private _lastSettingsViewedFeed: AlgorithmId | null = null;
  private _settingsVisitReportedForUser: string | null = null;
  private _settingsVisitInFlightForUser: string | null = null;
  private _lastResolvedAuthState: boolean | null = null;
  private _authFinishInFlight = false;

  static styles = css`
    :host {
      display: flex;
      justify-content: center;
      height: 100dvh;
      background: var(--bluesky-bg);
      color: var(--bluesky-text);
    }

    .shell-container {
      display: flex;
      width: 100%;
      max-width: 1275px;
      height: 100dvh;
      overflow: hidden;
    }

    /* ── Left sidebar ─ */
    .left-sidebar {
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      background: var(--bluesky-nav-bg);
    }
    .left-sidebar-desktop {
      position: relative;
      z-index: 40;
      width: 72px;
      overflow: visible;
      transition: width 0.2s ease;
    }
    @media (min-width: 1024px) {
      .left-sidebar-desktop {
        width: 275px;
      }
    }
    @media (max-width: 1023px) {
      .left-sidebar {
        display: none;
      }
    }

    .left-sidebar-inner {
      position: sticky;
      top: 0;
      height: 100dvh;
      display: flex;
      flex-direction: column;
      align-items: center;
      min-width: 0;
      width: 100%;
      overflow-x: hidden;
      overflow-y: hidden;
      padding: 0 0 0 0;
    }
    @media (min-width: 1024px) {
      .left-sidebar-inner {
        align-items: stretch;
        padding: 0;
      }
    }

    .sidebar-logo {
      width: 100%;
      border-bottom: 1px solid var(--bluesky-border);
      flex-shrink: 0;
    }
    .sidebar-logo img {
      width: 100%;
      height: auto;
      display: block;
    }

    /* ── Menu ── */
    .menu-items {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      min-width: 0;
      width: 100%;
    }

    .sidebar-nav-wrapper {
      flex: 1;
      display: flex;
      flex-direction: column;
      box-sizing: border-box;
      min-width: 0;
      min-height: 0;
      width: 100%;
      overflow: hidden;
    }

    .sidebar-scroll {
      flex: 1;
      box-sizing: border-box;
      min-height: 0;
      width: 100%;
      padding: 0.75rem 0.5rem 0;
      overflow-x: hidden;
      overflow-y: auto;
    }

    .desktop-sidebar-toggle {
      display: none;
      position: absolute;
      z-index: 20;
      top: 50%;
      right: -14px;
      width: 28px;
      height: 52px;
      padding: 0;
      border: 1px solid var(--bluesky-text-secondary);
      border-radius: 6px;
      background: var(--bluesky-bg-card);
      color: var(--bluesky-text);
      place-items: center;
      font-family: inherit;
      cursor: pointer;
      box-shadow: var(--shadow-thumb);
      transform: translateY(-50%);
    }
    .desktop-sidebar-toggle:hover {
      background: var(--color-background-nav-hover);
      color: var(--bluesky-text);
    }
    .desktop-sidebar-toggle:focus-visible {
      outline: var(--focus-ring);
      outline-offset: var(--focus-ring-offset);
    }
    .desktop-sidebar-toggle wa-icon {
      width: 0.875rem;
      height: 0.875rem;
      font-size: 0.875rem;
    }
    @media (min-width: 1024px) {
      .sidebar-scroll {
        padding: 0.75rem 1.25rem 0 1rem;
      }
      .desktop-sidebar-toggle {
        display: grid;
      }
    }

    /* ─ Nav links ── */
    .nav-link {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      min-height: 44px;
      min-width: 0;
      box-sizing: border-box;
      padding: 0.625rem;
      border-radius: 0.75rem;
      color: var(--bluesky-text);
      text-decoration: none;
      font-size: 0.9375rem;
      font-weight: 500;
      transition: background-color 0.15s;
    }
    .nav-link:hover {
      background: var(--color-background-nav-hover);
    }
    .nav-link.active {
      background: var(--color-background-nav-current);
      color: var(--color-text-default);
      font-weight: 700;
    }
    .nav-link.active:hover {
      color: var(--color-text-default);
    }
    .nav-link wa-icon,
    .signout-btn wa-icon {
      font-size: 1.25rem;
      flex-shrink: 0;
    }

    /* Sign out is an ordinary menu item: same text and icon colours, no red. */
    .signout-section {
      flex: 0 0 auto;
      box-sizing: border-box;
      width: 100%;
      padding: 0.5rem 0.5rem 0.75rem;
      border-top: 1px solid var(--bluesky-border);
      background: transparent;
    }
    .signout-btn {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      width: 100%;
      min-height: 44px;
      min-width: 0;
      box-sizing: border-box;
      padding: 0.625rem;
      border: none;
      border-radius: 0.75rem;
      background: transparent;
      color: var(--bluesky-text);
      font-family: inherit;
      font-size: 0.9375rem;
      font-weight: 500;
      text-align: left;
      cursor: pointer;
      transition: background-color 0.15s;
    }
    .signout-btn:hover {
      background: var(--color-background-nav-hover);
    }
    .signout-note {
      display: block;
      color: var(--bluesky-text-secondary);
      font-size: 0.75rem;
      font-weight: 400;
    }
    @media (min-width: 1024px) {
      .signout-section {
        padding-inline: 1rem 1.25rem;
      }
    }

    .nav-label {
      display: inline;
      min-width: 0;
      white-space: normal;
      overflow-wrap: anywhere;
    }

    .nav-link:focus-visible,
    .signout-btn:focus-visible {
      outline: var(--focus-ring);
      outline-offset: var(--focus-ring-offset);
    }

    /* ── User section ─ */
    .user-section {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      flex: 0 0 auto;
      min-width: 0;
      width: 100%;
      padding: 0.75rem 0.75rem 0.5rem;
      border-bottom: 1px solid var(--bluesky-border);
      box-sizing: border-box;
      background: transparent;
    }
    .user-btn {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.5rem 0.75rem;
      border-radius: 9999px;
      border: none;
      background: transparent;
      cursor: default;
      color: var(--bluesky-text);
      flex: 1;
      min-width: 0;
      overflow: hidden;
    }
    .user-details {
      display: block;
      flex: 1;
      min-width: 0;
      width: 0;
      overflow: hidden;
    }

    .user-details-name {
      font-weight: 700;
      font-size: 0.9375rem;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      display: block;
      width: 100%;
      color: var(--bluesky-text);
    }

    .user-details-handle {
      font-size: 0.8125rem;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      display: block;
      width: 100%;
      color: var(--bluesky-text-secondary);
    }

    .user-details-handle--primary {
      font-size: 0.875rem;
      font-weight: 700;
      display: block;
      width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--bluesky-text-secondary);
    }

    /* ── Center column ─ */
    .center-column {
      flex: 1;
      min-width: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
      box-sizing: border-box;
      border-left: 1px solid var(--bluesky-border);
      border-right: 1px solid var(--bluesky-border);
      scrollbar-width: none;
      -ms-overflow-style: none;
    }
    .center-column::-webkit-scrollbar {
      display: none;
    }
    @media (min-width: 768px) {
      .center-column {
        max-width: 900px;
      }
    }
    @media (min-width: 1024px) {
      .shell-container.sidebar-collapsed .left-sidebar-desktop {
        width: 72px;
      }

      .shell-container.sidebar-collapsed .sidebar-scroll {
        padding-inline: 0.5rem;
      }

      .shell-container.sidebar-collapsed .nav-link,
      .shell-container.sidebar-collapsed .signout-btn {
        justify-content: center;
        padding-inline: 0.5rem;
      }

      .shell-container.sidebar-collapsed .signout-section {
        padding-inline: 0.5rem;
      }

      .shell-container.sidebar-collapsed .nav-label,
      .shell-container.sidebar-collapsed .user-details {
        display: none;
      }

      .shell-container.sidebar-collapsed .user-section {
        flex-direction: column;
        padding-inline: 0.5rem;
      }

      .shell-container.sidebar-collapsed .user-btn {
        flex: 0 0 auto;
        justify-content: center;
        padding-inline: 0;
      }
    }

    @media (min-width: 1024px) {
      .center-column.settings-active {
        max-width: none;
        overflow: hidden;
      }
    }

    @media (max-width: 1023px) {
      .shell-container {
        max-width: none;
      }
      .center-column {
        max-width: none;
      }
    }

    /* ── Mobile: hamburger + drawer ── */
    .hamburger-btn {
      display: none;
      font-family: inherit;
    }
    @media (max-width: 767px) {
      .hamburger-btn {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 36px;
        height: 36px;
        border-radius: 9999px;
        border: none;
        background: transparent;
        color: var(--bluesky-text);
        cursor: pointer;
        transition: background 0.15s;
        flex-shrink: 0;
      }
      .hamburger-btn:hover {
        background: var(--color-background-nav-hover);
      }
      .hamburger-btn svg {
        width: 22px;
        height: 22px;
      }
    }

    .drawer-backdrop {
      position: fixed;
      inset: 0;
      z-index: 70;
      background: var(--color-background-scrim);
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.2s;
    }
    .drawer-backdrop.open {
      opacity: 1;
      pointer-events: auto;
    }

    .drawer {
      position: fixed;
      top: 0;
      left: 0;
      bottom: 0;
      z-index: 80;
      width: 280px;
      max-width: calc(100vw - 32px);
      box-sizing: border-box;
      background: var(--color-navy-925);
      transform: translateX(-100%);
      transition: transform 0.25s ease;
      display: flex;
      flex-direction: column;
      padding: 0;
      overflow-x: hidden;
      overflow-y: auto;
    }
    .drawer.open {
      transform: translateX(0);
    }
    @media (min-width: 1024px) {
      .drawer {
        display: none;
      }
    }

    .drawer-header {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      min-width: 0;
      box-sizing: border-box;
      padding: 0.625rem 0.625rem 0.25rem;
      margin-bottom: 0;
      flex-shrink: 0;
    }
    .drawer-close {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 40px;
      height: 40px;
      border-radius: 9999px;
      border: 1px solid var(--bluesky-border);
      background: var(--bluesky-bg-card);
      color: var(--bluesky-text-secondary);
      cursor: pointer;
      font-family: inherit;
      transition:
        background-color 0.15s,
        border-color 0.15s,
        color 0.15s;
    }
    .drawer-close:hover {
      background: var(--color-background-nav-hover);
      border-color: var(--bluesky-text-secondary);
      color: var(--bluesky-text);
    }
    .drawer-close:focus-visible {
      outline: var(--focus-ring);
      outline-offset: var(--focus-ring-offset);
    }
    .drawer-close svg {
      width: 18px;
      height: 18px;
    }

    /* ── Logged-out layout ── */
    .shell-container.logged-out {
      max-width: 100%;
    }
    .center-column.logged-out-main {
      max-width: 100%;
      border-left: none;
      border-right: none;
    }
    .auth-progress {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      min-height: 100dvh;
      text-align: center;
    }
    .auth-progress wa-spinner {
      font-size: 2rem;
    }
    .auth-progress p {
      margin: 0.75rem 0 0;
      color: var(--bluesky-text-secondary);
      font-size: 0.875rem;
    }
  `;

  connectedCallback(): void {
    super.connectedCallback();
    window.addEventListener("hashchange", this.#onHashChange);
    this.addEventListener("wheel", this.#handleShellWheel, { passive: false });
    this.#updateRoute();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    window.removeEventListener("hashchange", this.#onHashChange);
    this.removeEventListener("wheel", this.#handleShellWheel);
  }

  willUpdate(_changedProperties: Map<string, unknown>) {
    super.willUpdate(_changedProperties);
    const store = getRootStore();
    if (
      store?.authStore.isSignedIn &&
      store.feedStore.feedListLoadState === "idle" &&
      !store.feedStore.isLoading
    ) {
      void store.feedStore.loadFeedList();
    }
  }

  updated(): void {
    const root = getRootStore();
    const resolvedAuthState = root?.authStore.isInitialized ? root.authStore.isSignedIn : null;
    if (resolvedAuthState !== this._lastResolvedAuthState) {
      this._lastResolvedAuthState = resolvedAuthState;
      if (resolvedAuthState !== null) {
        this.#updateRoute();
        return;
      }
    }

    if (!root?.authStore.isSignedIn) {
      this._settingsVisitReportedForUser = null;
      this._settingsVisitInFlightForUser = null;
    }

    if (this._currentPage !== "settings") {
      this._lastSettingsViewedFeed = null;
      return;
    }
    const store = root;
    if (!store?.authStore.isSignedIn) return;
    const userId = store.authStore.currentUser?.uid;
    if (
      userId &&
      this._settingsVisitReportedForUser !== userId &&
      this._settingsVisitInFlightForUser !== userId
    ) {
      this._settingsVisitInFlightForUser = userId;
      void store.services.feedApiService
        .markSettingsVisited()
        .then(() => {
          this._settingsVisitReportedForUser = userId;
        })
        .catch(() => {
          // Visiting Settings must remain usable if this best-effort signal fails.
        })
        .finally(() => {
          if (this._settingsVisitInFlightForUser === userId) {
            this._settingsVisitInFlightForUser = null;
          }
        });
    }
    if (
      store.uiStore.selectedAlgorithm === null &&
      store.feedStore.currentRequestId === null &&
      store.feedStore.feedListLoadState !== "loaded"
    ) {
      return;
    }
    const feedName = this.#selectedAlgorithmForPage(store);
    if (feedName === this._lastSettingsViewedFeed) return;
    store.services.analyticsService.capture("settingsViewed", feedAnalyticsProperties(feedName));
    this._lastSettingsViewedFeed = feedName;
  }

  render() {
    const store = getRootStore();
    if (!store)
      return html`<div class="p-8 text-center">
        <wa-callout variant="danger">Store not initialized</wa-callout>
      </div>`;

    const { authStore, accountStore } = store;
    if (!authStore.isInitialized) {
      return html`
        <div class="auth-progress">
          <div>
            <wa-spinner></wa-spinner>
            <p>Loading your account...</p>
          </div>
        </div>
      `;
    }
    const activePage: AppPage = authStore.isSignedIn ? this._currentPage : "feed";
    const selectedAlgorithm = this.#selectedAlgorithmForPage(store);

    if (this._currentRoute.startsWith("/auth/finish")) {
      return html`
        <div class="auth-progress">
          <div>
            <wa-spinner></wa-spinner>
            <p>Completing sign in...</p>
          </div>
        </div>
      `;
    }

    const authorName = accountStore.activeAccount?.displayName || "";
    const authorHandle = accountStore.activeAccount?.handle || "";
    const authorInitial = (authorHandle[0] || "?").toUpperCase();
    const showDisplayName = authorName && authorName !== authorHandle;

    return html`
      <div
        class="drawer-backdrop ${this._drawerOpen ? "open" : ""}"
        @click=${this.#closeDrawer}
      ></div>

      <aside class="drawer ${this._drawerOpen ? "open" : ""}">
        <div class="drawer-header">
          <button class="drawer-close" @click=${this.#closeDrawer} aria-label="Close navigation">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        ${this.#renderSidebarContent("drawer", authorName, authorHandle, authorInitial, Boolean(showDisplayName))}
      </aside>

      <div
        class="shell-container ${!authStore.isSignedIn ? "logged-out" : ""} ${activePage === "settings" ? "settings-active" : ""} ${this._desktopSidebarCollapsed ? "sidebar-collapsed" : ""}"
      >
        ${
          authStore.isSignedIn
            ? html`
                <aside class="left-sidebar left-sidebar-desktop hidden lg:flex">
                  <div class="left-sidebar-inner">
                    ${this.#renderSidebarContent("desktop", authorName, authorHandle, authorInitial, Boolean(showDisplayName))}
                  </div>
                  <button
                    class="desktop-sidebar-toggle"
                    type="button"
                    aria-controls="desktop-feed-navigation"
                    aria-expanded=${!this._desktopSidebarCollapsed}
                    aria-label=${
                      this._desktopSidebarCollapsed ? "Expand navigation" : "Collapse navigation"
                    }
                    title=${
                      this._desktopSidebarCollapsed ? "Expand navigation" : "Collapse navigation"
                    }
                    @click=${this.#toggleDesktopSidebar}
                  >
                    <wa-icon
                      name=${this._desktopSidebarCollapsed ? "chevron-right" : "chevron-left"}
                      library="app"
                    ></wa-icon>
                  </button>
                </aside>
              `
            : ""
        }

        <main
          class="center-column ${!authStore.isSignedIn ? "logged-out-main" : ""} ${activePage === "settings" ? "settings-active" : ""}"
          @page-change=${this.#scrollToTop}
          @per-page-change=${this.#scrollToTop}
        >
          ${
            activePage === "settings"
              ? html`<settings-page
                  .onOpenMenu=${this.#openDrawer}
                  .selectedAlgorithm=${selectedAlgorithm}
                  .tuneControl=${tuneControlFromQuery(this._routeQuery)}
                  .presetLink=${presetKeyFromQuery(this._routeQuery)}
                ></settings-page>`
              : activePage === "feedback"
                ? html`<feedback-page
                    .onOpenMenu=${this.#openDrawer}
                    .selectedAlgorithm=${selectedAlgorithm}
                  ></feedback-page>`
                : html`<feed-page
                    .onOpenMenu=${this.#openDrawer}
                    .authFailureMessage=${this._authFailureMessage}
                    .whyUri=${whyUriFromQuery(this._routeQuery)}
                    @auth-failure-dismissed=${this.#dismissAuthFailure}
                  ></feed-page>`
          }
        </main>
      </div>
    `;
  }

  #renderSidebarContent(
    surface: "desktop" | "drawer",
    authorName: string,
    authorHandle: string,
    authorInitial: string,
    showDisplayName: boolean,
  ) {
    const store = getRootStore();
    if (!store) return html``;

    const closeDrawerFor = () => {
      if (surface === "drawer") this.#closeDrawer();
    };
    const blueskyUrl = ALGORITHMS[MENU_FEED].blueskyUrl;

    return html`
      <div class="sidebar-nav-wrapper">
        ${
          store.authStore.isSignedIn
            ? html`
                <div class="user-section">
                  <div class="user-btn">
                    <wa-avatar
                      initials=${authorInitial}
                      style="--size: 38px; flex-shrink: 0;"
                    ></wa-avatar>
                    <div class="user-details">
                      ${showDisplayName ? html`<div class="user-details-name">${authorName}</div>` : ""}
                      <div
                        class="${showDisplayName ? "user-details-handle" : "user-details-handle--primary"}"
                      >
                        @${authorHandle || "unknown"}
                      </div>
                    </div>
                  </div>
                </div>
              `
            : ""
        }
        <div class="sidebar-scroll">
          <nav id="${surface}-navigation" class="menu-items" aria-label="MySky menu">
            ${MENU_ITEMS.map((item) => {
              const isActive = this._currentPage === item.page;
              return html`
                <a
                  href="#${feedScopedPath(item.page, MENU_FEED)}"
                  class="nav-link ${isActive ? "active" : ""}"
                  aria-label=${item.label}
                  title=${item.label}
                  aria-current=${isActive ? "page" : "false"}
                  @click=${(event: MouseEvent) => {
                    event.preventDefault();
                    closeDrawerFor();
                    this.#navigateTo(item.page, MENU_FEED);
                  }}
                >
                  <wa-icon name=${item.icon} library="app"></wa-icon>
                  <span class="nav-label">${item.label}</span>
                </a>
              `;
            })}
            <a
              href=${blueskyUrl}
              class="nav-link open-bluesky-link"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open MySky in Bluesky (opens in a new tab)"
              title="Open MySky in Bluesky"
              @click=${closeDrawerFor}
            >
              <wa-icon name="external-link" library="app"></wa-icon>
              <span class="nav-label">Open MySky in Bluesky</span>
            </a>
          </nav>
        </div>
        ${
          store.authStore.isSignedIn
            ? html`
                <div class="signout-section">
                  <button
                    class="signout-btn"
                    type="button"
                    aria-label="Sign out"
                    aria-describedby="${surface}-signout-note"
                    title="Sign out"
                    @click=${this.#handleLogout}
                  >
                    <wa-icon name="sign-out" library="app"></wa-icon>
                    <span class="nav-label">
                      Sign out
                      <small class="signout-note" id="${surface}-signout-note"
                        >Your settings stay saved</small
                      >
                    </span>
                  </button>
                </div>
              `
            : ""
        }
      </div>
    `;
  }

  #onHashChange = () => {
    this.#updateRoute();
  };

  #updateRoute() {
    const rawHash = window.location.hash.slice(1) || "/feed";
    if (rawHash.startsWith("/auth/finish")) {
      if (this._authFinishInFlight) return;
      this._currentRoute = rawHash;
      this.requestUpdate();
      this._authFinishInFlight = true;
      void this.#handleAuthFinish().finally(() => {
        this._authFinishInFlight = false;
      });
      return;
    }

    this._routeQuery = parseRouteQuery(rawHash);

    const store = getRootStore();
    if (!store) return;

    if (!store.authStore.isInitialized) {
      this._lastResolvedAuthState = null;
      this._currentRoute = rawHash;
      this.requestUpdate();
      return;
    }

    this._lastResolvedAuthState = store.authStore.isSignedIn;

    if (!store.authStore.isSignedIn) {
      const path = rawHash.split("?")[0] || "/feed";
      const resolvedRoute = resolveFeedScopedRoute(path, store.uiStore.selectedAlgorithm);
      const route = resolvedRoute?.page === "settings" ? resolvedRoute : {
        page: "feed" as const,
        feedName: store.uiStore.selectedAlgorithm ?? "your-feed",
        path: "/feed",
      };
      this._currentRoute = route.path;
      this._currentPage = route.page;
      this._currentFeed = route.feedName;
      this.requestUpdate();
      if (path !== route.path) {
        // A valid preset stays in the hash, so the sign-in return route has it.
        window.history.replaceState(
          window.history.state,
          "",
          `${window.location.pathname}${window.location.search}#${route.path}${keptRouteQuery(route.page, this._routeQuery)}`,
        );
      }
      return;
    }

    const path = rawHash.split("?")[0] || "/feed";
    const route = resolveFeedScopedRoute(path, store.uiStore.selectedAlgorithm) ?? {
      page: "feed" as const,
      feedName: store.uiStore.selectedAlgorithm ?? "your-feed",
      path: feedScopedPath("feed", store.uiStore.selectedAlgorithm ?? "your-feed"),
    };
    if (path !== route.path) {
      window.history.replaceState(
        window.history.state,
        "",
        `${window.location.pathname}${window.location.search}#${route.path}${keptRouteQuery(route.page, this._routeQuery)}`,
      );
    }

    this._currentRoute = route.path;
    this._currentPage = route.page;
    this._currentFeed = route.feedName;
    this.#syncSelectedAlgorithm(route.feedName);
    this.requestUpdate();

    void this.updateComplete.then(() => {
      this.renderRoot.querySelector(".center-column")?.scrollTo(0, 0);
    });
  }

  #openDrawer = () => {
    this._drawerOpen = true;
    this.requestUpdate();
  };

  #scrollToTop = () => {
    this.renderRoot.querySelector(".center-column")?.scrollTo(0, 0);
  };

  #handleShellWheel = (event: WheelEvent): void => {
    if (this._drawerOpen) return;
    const center = this.renderRoot.querySelector<HTMLElement>(".center-column");
    if (!center || event.composedPath().includes(center)) return;

    const multiplier =
      event.deltaMode === WheelEvent.DOM_DELTA_LINE
        ? 16
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? center.clientHeight
          : 1;
    center.scrollTop += event.deltaY * multiplier;
    event.preventDefault();
  };

  #closeDrawer = () => {
    this._drawerOpen = false;
    this.requestUpdate();
  };

  #toggleDesktopSidebar = () => {
    this._desktopSidebarCollapsed = !this._desktopSidebarCollapsed;
  };

  #dismissAuthFailure = () => {
    this._authFailureMessage = "";
  };

  #navigateTo(page: AppPage, id: AlgorithmId): void {
    this.#commitNavigation(feedScopedPath(page, id));
  }

  #commitNavigation(path: string): void {
    if (window.location.hash.slice(1) !== path) {
      window.location.hash = path;
      return;
    }
    this.#updateRoute();
  }

  #syncSelectedAlgorithm(id: AlgorithmId): void {
    const store = getRootStore();
    if (!store) return;
    if (store.uiStore.selectedAlgorithm === id) return;
    store.uiStore.setSelectedAlgorithm(id);
    const matches = store.feedStore.feedList.filter((f) => f.feedName === id);
    const match = matches.reduce<(typeof matches)[0] | undefined>(
      (best, f) => (!best || f.generatedAt > best.generatedAt ? f : best),
      undefined,
    );
    if (match) {
      void store.feedStore.loadFeedDetail(match.requestId);
    } else {
      store.feedStore.clearFeedDetail();
    }
  }

  #selectedAlgorithmForPage(store: RootStore): AlgorithmId {
    return store.uiStore.selectedAlgorithm ?? this._currentFeed;
  }

  #handleLogout = async () => {
    this._drawerOpen = false;
    this.requestUpdate();
    await this.updateComplete;

    const store = getRootStore();
    if (store) {
      await store.authStore.signOut();
    }
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}${window.location.search}#/feed`,
    );
    this._currentRoute = "/feed";
    this._currentPage = "feed";
    this._currentFeed = "your-feed";
    this.requestUpdate();
  };

  async #handleAuthFinish() {
    const params = new URLSearchParams(window.location.hash.split("?")[1] ?? "");
    const callbackError = params.get("error");
    const token = params.get("token");
    const returnUrl = params.get("return_url") ?? "/feed";

    if (callbackError) {
      const category: AuthFailureCategory =
        callbackError === "access_denied"
          ? "access_denied"
          : callbackError === "provider_error"
            ? "provider_error"
            : "callback_failed";
      this.#recoverFromAuthFailure(category);
      return;
    }

    if (!token) {
      this.#recoverFromAuthFailure("missing_token");
      return;
    }

    const store = getRootStore();
    if (!store) {
      this.#recoverFromAuthFailure("callback_failed");
      return;
    }

    try {
      await store.authStore.signInWithCustomToken(token);
      const user = store.authStore.currentUser ?? store.services.authService.currentUser;
      if (!user) throw new Error("Authentication completed without a user");
      store.services.analyticsService.identify(user.uid);
      const requestedReturnRoute = returnUrl.startsWith("/") ? returnUrl : "/feed";
      const routeWithoutQuery = requestedReturnRoute.split("?")[0] || "/feed";
      const resolvedReturnRoute =
        resolveFeedScopedRoute(routeWithoutQuery, store.uiStore.selectedAlgorithm) ??
        resolveFeedScopedRoute("/feed", store.uiStore.selectedAlgorithm);
      const sanitizedReturnRoute = resolvedReturnRoute?.path ?? "/feed/your-feed";
      // Only a valid preset on a settings route survives sign-in.
      const keptQuery = resolvedReturnRoute
        ? keptRouteQuery(resolvedReturnRoute.page, parseRouteQuery(requestedReturnRoute))
        : "";
      store.services.analyticsService.capture("signInCompleted", {
        auth_method: "bluesky_oauth",
        return_route: sanitizedReturnRoute,
      });
      window.history.replaceState(
        window.history.state,
        "",
        `${window.location.pathname}${window.location.search}#${sanitizedReturnRoute}${keptQuery}`,
      );
      this.#updateRoute();
    } catch {
      this.#recoverFromAuthFailure("token_exchange_failed");
    }
  }

  #recoverFromAuthFailure(category: AuthFailureCategory): void {
    const store = getRootStore();
    store?.services.analyticsService.capture("signInFailed", {
      failure_stage: "callback",
      error_category: category,
    });
    this._authFailureMessage = store?.authStore.isSignedIn
      ? ""
      : category === "access_denied"
        ? AUTH_CANCELED_MESSAGE
        : AUTH_FAILED_MESSAGE;
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}${window.location.search}#/feed`,
    );
    this._currentRoute = "/feed";
    this._currentPage = "feed";
    this._currentFeed = "your-feed";
    this.#updateRoute();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "app-shell": AppShell;
  }
}
