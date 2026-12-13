/**
 * Route-level dynamic import prefetchers for instant tab switches on Vercel.
 * Deduplicates downloads so each lazy route chunk is requested at most once.
 */
const ROUTE_LOADERS = {
  '/login': () => import('../pages/Login'),
  '/register': () => import('../pages/Register'),
  '/reset-password': () => import('../pages/ResetPassword'),
  '/verify': () => import('../pages/ConsumerPortal'),
  '/dashboard': () => import('../pages/Dashboard'),
  '/batches': () => import('../pages/BatchRegistration'),
  '/logistics': () => import('../pages/SupplyChainTracking'),
  '/image-verification': () => import('../pages/ImageAuthentication'),
  '/regulatory': () => import('../pages/RegulatoryDashboard'),
  '/ai-anomalies': () => import('../pages/AICounterfeitDetection'),
};

const prefetched = new Set();

export const prefetchRoute = (path) => {
  const loader = ROUTE_LOADERS[path];
  if (!loader || prefetched.has(path)) return;
  prefetched.add(path);
  loader().catch(() => {
    prefetched.delete(path);
  });
};

export const scheduleIdlePrefetch = (paths = []) => {
  if (typeof window === 'undefined' || !paths.length) return () => {};
  const run = () => paths.forEach((p) => prefetchRoute(p));

  if ('requestIdleCallback' in window) {
    const id = window.requestIdleCallback(run, { timeout: 2000 });
    return () => window.cancelIdleCallback(id);
  }
  const timer = window.setTimeout(run, 800);
  return () => window.clearTimeout(timer);
};
