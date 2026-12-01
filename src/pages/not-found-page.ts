import { LitElement, css, html } from "lit";
import { customElement } from "lit/decorators.js";

@customElement("not-found-page")
export class NotFoundPage extends LitElement {
  static styles = css`
    .not-found {
      padding: 4rem 0;
      text-align: center;
    }
    h1 {
      margin: 0 0 0.5rem;
      font-family: var(--font-display);
      color: var(--color-text-default);
      font-size: 2.25rem;
      font-weight: 700;
    }
    p {
      margin: 0 0 1rem;
      color: var(--color-text-muted);
    }
    a {
      color: var(--color-text-link);
      text-decoration: underline;
    }
  `;

  render() {
    return html`
      <div class="not-found">
        <h1>404</h1>
        <p>Page not found</p>
        <a href="#/feed">Go to feed</a>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "not-found-page": NotFoundPage;
  }
}
