import { css, html, nothing } from "lit";

/** Layout shared by every post card. Each component sets its own colors. */
export const postMediaStyles = css`
  .avatar {
    width: 40px;
    height: 40px;
    border-radius: 9999px;
    object-fit: cover;
    flex-shrink: 0;
  }
  .avatar-placeholder {
    width: 40px;
    height: 40px;
    border-radius: 9999px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 700;
    font-size: 1rem;
    flex-shrink: 0;
  }
  .media-gallery {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-auto-rows: minmax(0, 1fr);
    gap: 0.5rem;
    width: 100%;
    min-width: 0;
    aspect-ratio: 4 / 3;
    max-height: 320px;
  }
  .media-gallery.single-image {
    grid-template-columns: minmax(0, 1fr);
  }
  .media-gallery.three-images > :first-child {
    grid-row: span 2;
  }
  .media-tile {
    display: grid;
    place-items: center;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    border-radius: 0.5rem;
    text-decoration: none;
  }
  .media-tile:focus-visible {
    outline: var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }
  .post-image {
    display: block;
    width: 100%;
    height: 100%;
    min-height: 0;
    object-fit: contain;
  }
  .image-unavailable {
    padding: 0.75rem;
    font-size: 0.8125rem;
    text-align: center;
  }
`;

export function renderPostAvatar(avatarUrl: string | null, displayName: string) {
  return avatarUrl
    ? html`<img src=${avatarUrl} alt="" class="avatar" width="40" height="40" />`
    : html`<div class="avatar-placeholder">${(displayName[0] ?? "?").toUpperCase()}</div>`;
}

export interface PostGalleryOptions {
  imageUrls: string[];
  displayName: string;
  failedUrls: ReadonlySet<string>;
  /** Link for each tile. Pass null when the whole card is already a link. */
  tileHref: string | null;
  onTileClick?: (event: Event) => void;
  onImageError: (url: string) => void;
}

export function renderPostGallery(options: PostGalleryOptions) {
  const { imageUrls, displayName, failedUrls, tileHref, onTileClick, onImageError } = options;
  if (imageUrls.length === 0) return nothing;

  return html`<div
    class="media-gallery ${imageUrls.length === 1 ? "single-image" : ""} ${
      imageUrls.length === 3 ? "three-images" : ""
    }"
  >
    ${imageUrls.map((url, index) => {
      const description = `Image ${String(index + 1)} of ${String(imageUrls.length)} from ${displayName}'s post`;
      const content = failedUrls.has(url)
        ? html`<span
            class="image-unavailable"
            role="img"
            aria-label=${`${description}: image unavailable`}
            >Image unavailable</span
          >`
        : html`<img
            class="post-image"
            src=${url}
            alt=${description}
            width="640"
            height="480"
            loading="lazy"
            decoding="async"
            @error=${() => {
              onImageError(url);
            }}
          />`;

      return tileHref
        ? html`<a
            class="media-tile"
            href=${tileHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label=${`Open post by ${displayName} in Bluesky (image ${String(index + 1)} of ${String(imageUrls.length)})`}
            @click=${onTileClick}
            >${content}</a
          >`
        : html`<div class="media-tile">${content}</div>`;
    })}
  </div>`;
}
