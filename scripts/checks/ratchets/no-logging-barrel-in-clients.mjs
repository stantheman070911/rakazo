export const message =
  "Web app code may not import the @stewie/logging root: it pulls in Node-only modules that the browser cannot bundle. Import the subpath you need, such as @stewie/logging/best-effort or @stewie/logging/monitoring.";

export const include = [
  "apps/web/src/**/*.{ts,tsx}",
  // Both are compiled into the web app's client bundle, so a root import breaks
  // the bundle exactly as it does in the app that imports them.
  "packages/chat-ui/src/**/*.{ts,tsx}",
  "packages/ui-web/src/**/*.{ts,tsx}",
];

export const pattern = /(?:from|import\s*\(?)\s*["']@stewie\/logging["']/g;
