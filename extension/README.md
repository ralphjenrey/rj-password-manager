# RJ Passwords browser extension

Chrome, Edge and Firefox (desktop), built with [WXT](https://wxt.dev) from one codebase.
It reads the same zero-knowledge vault as the web app and reuses its crypto (`../lib/vault/crypto.ts`).

## Set up

```bash
cd extension
cp .env.example .env     # fill in the same Supabase URL and anon key as the web app
pnpm install --ignore-workspace
```

## Build and load

| Browser | Build | Load |
|---|---|---|
| Chrome | `pnpm build` → `.output/chrome-mv3` | `chrome://extensions` → Developer mode → Load unpacked |
| Edge | `pnpm exec wxt build -b edge` → `.output/edge-mv3` | `edge://extensions` → Developer mode → Load unpacked |
| Firefox | `pnpm build:firefox` → `.output/firefox-mv3` | `about:debugging#/runtime/this-firefox` → Load Temporary Add-on → pick `manifest.json` |

`pnpm dev` / `pnpm dev:firefox` open a browser with the extension loaded and reload it on save.

## Sign in with Google

Google returns to an address made from the extension's ID. Add each one to
Supabase → Authentication → URL Configuration → Redirect URLs:

- Chrome/Edge: `https://<extension-id>.chromiumapp.org/`. The ID is shown on the extensions page.
  An unpacked extension's ID depends on its folder, so it changes per computer; the store copy
  gets one fixed ID.
- Firefox: `https://<sha1 of the add-on id>.extensions.allizom.org/`, fixed by the `gecko.id` in
  `wxt.config.ts`.

Email sign-in needs nothing extra.

## How it unlocks

1. Sign in (email or Google). The session is kept in `storage.local`, like the web app keeps it.
2. PIN, checked by the database (`verify_pin`): 5 tries, then a 15-minute lock.
3. Master password: unwraps the vault key in the extension. The key is kept in `storage.session`
   (memory only, never on disk, not readable by web pages) and removed on Lock, Sign out,
   15 idle minutes or when the computer locks.

The master password must be created in the web app first, and logins saved before it must be
moved by unlocking once in the web app; the extension says so when either is missing.

## Filling and saving (phase 2)

- **Field icon:** focus a username or password field and click the small RJ Passwords icon. The
  list of logins for this site opens in a frame of the extension (`inline-menu.html`), which the
  page cannot read. Picking one fills the fields. Nothing is ever filled without a click.
- **Popup:** a "This site" section with a Fill button for the logins that match the current tab.
- **Matching** is by site (`lib/domains.ts`): a login saved as `gmail.com` is offered on
  `accounts.google.com`, never on `gmail.com.evil.io`. Only https pages (and http on localhost) are
  filled, and never a frame from another site than the tab.
- **Saving:** after a sign-in, a bar (`save-bar.html`) offers to save the login, or to update the
  password of an existing one. Two-step sign-ins (Google) are handled by remembering the username
  from the first step. "Never for this site" is remembered. RJ Passwords' own pages are skipped.
- The captured password waits in `storage.session` (memory) for up to 5 minutes, and is encrypted
  in the extension before it is saved.

## Passkeys (phase 3)

Run `scripts/06-passkeys.sql` in Supabase first.

- When a site asks the browser for a passkey (`navigator.credentials.create` / `get`), the
  extension answers instead, like Bitwarden: `entrypoints/webauthn.content.ts` runs in the page's
  world and hands the request to `passkey-relay.content.ts`, which passes it to the background.
- Nothing is created or used without a click in the RJ Passwords window (`passkey.html`), which
  can also take the PIN and master password. "Use another option" hands the request back to the
  browser's own passkeys.
- Checks (`lib/passkey-broker.ts`, `lib/webauthn.ts`): top frame only, the origin comes from the
  browser, and the rpId must be that origin's host or a parent of it. A passkey is only ever used
  for the rpId it was made for, so a lookalike site cannot use the Gmail passkey.
- Passkeys are ES256 (P-256), "none" attestation, flagged as synced. The private key is encrypted
  with the vault key and stored in `passkeys`; the site only receives the public key.
- Passkey autofill (sites that wait for one in the username field) shows them in the field menu.
- The popup lists saved passkeys, with Remove.

To sign in to Gmail with it: Google Account → Security → Passkeys → Create a passkey, with the
extension unlocked, then "Save passkey". Keep a password and 2-Step Verification on the account
as a way back in.
