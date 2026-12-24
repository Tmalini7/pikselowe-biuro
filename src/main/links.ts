/** Only plain web pages may leave the app; file:, ms-*: and similar schemes can start programs. */
export function isWebLink(url: string): boolean {
  try {
    return /^https?:$/.test(new URL(url).protocol);
  } catch {
    return false;
  }
}
