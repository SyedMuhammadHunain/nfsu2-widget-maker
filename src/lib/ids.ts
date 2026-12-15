/** Filename → lowercase ASCII slug (no extension), max 40 chars. */
export function slugify(filename: string): string {
  const base = filename.replace(/\.[a-z0-9]+$/i, '');
  const slug = base
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return slug || 'sticker';
}

/** FNV-1a 32-bit over the bytes, first 6 hex chars. */
export function shortHash(bytes: Uint8Array): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0').slice(0, 6);
}

/** Host rule: /^[a-z0-9][a-z0-9._-]{1,63}$/ → "maker.<slug>-<hash>". */
export function makeWidgetId(filename: string, bytes: Uint8Array): string {
  return `maker.${slugify(filename)}-${shortHash(bytes)}`;
}
