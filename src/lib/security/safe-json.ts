/**
 * Serializes data safely for inline <script type="application/ld+json"> tags,
 * neutralizing </script>, HTML entities, and JS line separators (U+2028/U+2029)
 * to eliminate Stored XSS from vendor-edited catalog fields.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Strips basic Markdown syntax for plain-text XML feeds (Google Merchant / Meta Catalog).
 */
export function stripMarkdownToPlainText(md: string): string {
  return md
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#*_`~>-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
