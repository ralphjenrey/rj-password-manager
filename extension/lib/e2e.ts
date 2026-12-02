/**
 * Test-only switch for the end-to-end test of passkeys, which has no real account to sign in with.
 * Set only by `WXT_E2E=1 wxt build`. In every normal build this is `false` and the bundler removes
 * the code behind it (the build is checked for that).
 */
export const E2E = import.meta.env.WXT_E2E === "1"
export const E2E_USER = "00000000-0000-4000-8000-0000000e2e00"
