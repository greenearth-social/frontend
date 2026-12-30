import { html, type TemplateResult } from "lit";

interface SignInOptions {
  handle: string;
  pending: boolean;
  /** Shown under the handle field; empty: none. */
  error: string;
  onInput: (handle: string) => void;
  onSubmit: (event: SubmitEvent) => void;
}

// What the feed page shows while signed out. Its styles stay in the template,
// so they apply only while it is shown.
export function renderSignIn(options: SignInOptions): TemplateResult {
  const { handle, pending, error, onInput, onSubmit } = options;
  return html`
    <div class="logged-out-page">
      <div class="logged-out-content">
        <img
          src="/assets/mysky-large.png"
          alt="MySky"
          class="logged-out-logo"
          width="764"
          height="764"
        />
        <h1 class="logged-out-title">Sign in to tune your feed</h1>
        <p class="logged-out-subtitle">
          Use your Bluesky account. You'll confirm on Bluesky, and MySky never sees your
          password.
        </p>
        <form class="sign-in-form" @submit=${onSubmit}>
          <label class="handle-label" for="account-handle">Your Bluesky handle</label>
          <input
            id="account-handle"
            class="handle-input"
            name="handle"
            type="text"
            inputmode="url"
            autocomplete="username"
            autocapitalize="none"
            spellcheck="false"
            placeholder="alice.bsky.social"
            .value=${handle}
            ?disabled=${pending}
            aria-describedby=${error ? "sign-in-error" : undefined}
            @input=${(event: InputEvent) => {
              onInput((event.currentTarget as HTMLInputElement).value);
            }}
          />
          ${
            error
              ? html`<p id="sign-in-error" class="sign-in-error" role="alert">
                  ${error}
                </p>`
              : ""
          }
          <button class="logged-out-btn" type="submit" ?disabled=${pending}>
            ${pending ? "Starting sign in..." : "Continue with Bluesky"}
          </button>
        </form>
      </div>
    </div>
    <style>
      .logged-out-page {
        display: flex;
        align-items: flex-start;
        justify-content: center;
        min-height: 100dvh;
        width: 100%;
        box-sizing: border-box;
        padding: 40px 18px 1.5rem;
      }
      .logged-out-content {
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 1.25rem;
        width: 100%;
      }
      .logged-out-logo {
        width: 56px;
        height: auto;
      }
      .logged-out-title {
        font-size: 1.625rem;
        font-weight: 700;
        line-height: 1.15;
        color: var(--bluesky-text);
        margin: 0;
        font-family: var(--font-display);
      }
      .logged-out-subtitle {
        font-size: 0.875rem;
        line-height: 1.5;
        color: var(--bluesky-text-secondary);
        margin: 0;
      }
      .logged-out-btn {
        width: 100%;
        padding: 0.8125rem 1.5rem;
        background: var(--color-background-action);
        color: var(--color-text-on-action);
        border: none;
        border-radius: 9999px;
        font-family: inherit;
        font-size: 1rem;
        font-weight: 700;
        cursor: pointer;
      }
      .logged-out-btn:disabled {
        cursor: wait;
        opacity: 0.7;
      }
      .sign-in-form {
        width: 100%;
        display: flex;
        flex-direction: column;
        align-items: stretch;
      }
      .handle-label {
        color: var(--bluesky-text);
        font-size: 0.8125rem;
        font-weight: 700;
        margin: 0 0 0.375rem;
      }
      .handle-input {
        box-sizing: border-box;
        width: 100%;
        border: 1px solid var(--bluesky-border);
        border-radius: 0.625rem;
        padding: 0.6875rem 0.75rem;
        background: var(--color-background-input);
        color: var(--bluesky-text);
        font: inherit;
        font-size: 1rem;
        margin-bottom: 1.25rem;
      }
      .handle-input:focus {
        outline: var(--focus-ring);
        outline-offset: var(--focus-ring-offset);
      }
      .sign-in-error {
        margin: -0.75rem 0 1.25rem;
        font-size: 0.8125rem;
        line-height: 1.35;
        color: var(--color-text-danger);
      }
      @media (min-width: 768px) {
        .logged-out-page {
          padding: 56px 18px 40px;
        }
        .logged-out-content {
          max-width: 440px;
          gap: 1.125rem;
          padding: 2rem 2rem 1.75rem;
          border: 1px solid var(--color-border-default);
          border-radius: 22px;
          background: var(--color-background-surface);
        }
        .logged-out-logo {
          width: 52px;
        }
        .logged-out-title {
          font-size: 1.75rem;
        }
        .logged-out-subtitle {
          font-size: 0.9375rem;
        }
        .handle-input {
          margin-bottom: 1.125rem;
        }
      }
    </style>
  `;
}
