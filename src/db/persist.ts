/**
 * Asks the browser to keep this site's storage (IndexedDB) even under storage pressure, so entries
 * not yet synced are not evicted. Chrome grants it to an installed PWA, but only when asked.
 * Best effort: resolves to the browser's answer, or null when unsupported or it fails. Never throws.
 */
export async function requestPersistentStorage(nav: Pick<Navigator, 'storage'> | undefined = globalThis.navigator): Promise<boolean | null> {
  try {
    const storage = nav?.storage;
    if (!storage || typeof storage.persist !== 'function') return null;
    if (typeof storage.persisted === 'function' && (await storage.persisted())) return true;
    return await storage.persist();
  } catch {
    return null;
  }
}
