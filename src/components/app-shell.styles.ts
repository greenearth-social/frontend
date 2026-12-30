import { css } from "lit";

export const appShellStyles = css`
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
