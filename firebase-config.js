/**
 * =============================================================================
 * MCPS BIZOPS HUB — THE ONLY FIREBASE CONFIG
 * =============================================================================
 * Paste the web app config from the Firebase console into the object below.
 * Do not put a second copy in index.html, and do not add __firebase_config
 * or __app_id. Those globals exist only inside some AI preview sandboxes.
 * They are not set on GitHub Pages, so this file is what the live board uses.
 *
 * Where to copy it from:
 *   Firebase console → gear icon → Project settings → General → Your apps
 *   → SDK setup and configuration → Config
 *
 * The values below were already in this project (central-ops-board).
 * Keep them if that project appears in your Firebase console.
 * If it does not, create a project and replace this whole object.
 * Step-by-step: SETUP.md
 * =============================================================================
 */
export const firebaseConfig = {
  apiKey: "AIzaSyDhTZGA6KV8HaYaTQYDh96B4Od1kmIfDUY",
  authDomain: "central-ops-board.firebaseapp.com",
  projectId: "central-ops-board",
  storageBucket: "central-ops-board.appspot.com",
  messagingSenderId: "392259052021",
  appId: "1:392259052021:web:18a3a9ce3af466e94bc0bc"
};

const PLACEHOLDER = /PASTE_|YOUR_API_KEY|YOUR_PROJECT|REPLACE_ME|your-api-key|your-project-id/i;

/** 'ready' | 'missing' | 'placeholder' */
export function configStatus(config = firebaseConfig) {
  if (!config || typeof config !== "object") return "missing";
  for (const key of ["apiKey", "authDomain", "projectId", "appId"]) {
    const value = String(config[key] ?? "").trim();
    if (!value) return "missing";
    if (PLACEHOLDER.test(value)) return "placeholder";
  }
  return "ready";
}
