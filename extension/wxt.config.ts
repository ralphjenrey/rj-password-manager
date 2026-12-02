import { defineConfig } from "wxt"

// One codebase, three builds: `wxt build` (Chrome), `-b edge`, `-b firefox --mv3`.
export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  manifest: ({ browser }) => ({
    name: "RJ Passwords",
    description: "Your RJ Passwords vault in the browser: fill and save logins, search and copy.",
    //   storage  – the Supabase session (local) and the unlocked vault key (session = memory only)
    //   alarms   – the 15-minute auto-lock
    //   identity – Sign in with Google in a separate browser window
    //   idle     – lock when the computer is locked
    permissions: ["storage", "alarms", "identity", "idle"],
    // Filling and offering to save need the content script on every site. It never holds the
    // vault; see entrypoints/content.ts and the checks in entrypoints/background.ts.
    host_permissions: ["<all_urls>"],
    action: { default_title: "RJ Passwords" },
    // The field menu and the save bar are frames of the extension inside web pages.
    web_accessible_resources: [
      {
        resources: ["inline-menu.html", "save-bar.html"],
        matches: ["<all_urls>"],
        // Chrome/Edge: a different address each session, so sites cannot detect the extension
        ...(browser === "firefox" ? {} : { use_dynamic_url: true }),
      },
    ],
    ...(browser === "firefox"
      ? {
          browser_specific_settings: {
            // Firefox needs a fixed id for the identity API. Change it before listing on addons.mozilla.org.
            gecko: {
              id: "rj-passwords@rj-passwords.app",
              strict_min_version: "128.0",
              // Firefox's data-consent declaration: the email and password you sign in with, and
              // your (encrypted) vault, are sent to your own Supabase project. Nothing else.
              data_collection_permissions: { required: ["authenticationInfo", "personallyIdentifyingInfo"] },
            },
          },
        }
      : {}),
  }),
})
