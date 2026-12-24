const CACHE_PREFIX = "needcart:page:";

export const getPageCache = (key) => {
  try {
    const raw = window.sessionStorage.getItem(`${CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const cached = JSON.parse(raw);
    if (!cached.expiresAt || cached.expiresAt <= Date.now()) {
      window.sessionStorage.removeItem(`${CACHE_PREFIX}${key}`);
      return null;
    }
    return cached.value;
  } catch {
    return null;
  }
};

export const setPageCache = (key, value, ttlMs = 5 * 60 * 1000) => {
  try {
    window.sessionStorage.setItem(
      `${CACHE_PREFIX}${key}`,
      JSON.stringify({ value, expiresAt: Date.now() + ttlMs })
    );
  } catch {
    // SessionStorage may be unavailable in private or restricted browser contexts.
  }
};

export const clearPageCache = (key) => {
  try {
    if (key) {
      window.sessionStorage.removeItem(`${CACHE_PREFIX}${key}`);
      return;
    }
    Object.keys(window.sessionStorage)
      .filter((storageKey) => storageKey.startsWith(CACHE_PREFIX))
      .forEach((storageKey) => window.sessionStorage.removeItem(storageKey));
  } catch {
    // SessionStorage may be unavailable in private or restricted browser contexts.
  }
};
