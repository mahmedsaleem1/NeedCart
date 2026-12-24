export const publicPageCacheHeaders = (req, res, next) => {
    res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.set('Vary', 'Accept-Encoding');
    next();
};
