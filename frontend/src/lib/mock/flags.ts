// Tiny helpers for the mock "live mode" (kept out of the big mock server bundle).
// `?mocks=1&live=1` runs the in-browser mock API as if DEMO_MODE=false (real sign-ups, no seeded activity);
// `?live=0` switches back to the seeded sandbox.

const LIVE_FLAG = "mohalla.mocks.live";
export const MOCK_USER_PREFIX = "mock-user-";

export function mockLiveEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const v = new URLSearchParams(window.location.search).get("live");
    if (v === "1" || v === "0") window.localStorage.setItem(LIVE_FLAG, v);
    return window.localStorage.getItem(LIVE_FLAG) === "1";
  } catch {
    return false;
  }
}

export function newMockUserToken() {
  return `${MOCK_USER_PREFIX}${Math.random().toString(36).slice(2, 10)}`;
}
