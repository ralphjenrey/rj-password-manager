# Changelog

All notable changes to RJ Passwords (web app and browser extension). The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0] - 2026-12-04

First public release.

### Added

- Zero-knowledge vault: logins are encrypted in the browser (AES-256-GCM) under a random vault key,
  wrapped by a master password (PBKDF2-SHA256, 600,000 iterations) and by a recovery key.
- Unlock page with master password setup, a one-time recovery key, unlock and recovery.
- One-time migration of logins saved before the zero-knowledge vault.
- PIN step checked by the database (`verify_pin`): 5 tries, then a 15-minute lock; signed
  8-hour PIN session cookie checked by the middleware.
- Browser extension for Chrome, Edge and Firefox (Manifest V3):
  - email and Google sign-in, PIN and master password unlock, auto-lock after 15 idle minutes
  - field icon and popup filling, matched by site
  - offers to save or update logins after a sign-in, including two-step sign-ins
  - passkeys created and used by the extension (ES256), stored encrypted in the vault
- "Get the extension" button in the dashboard, shown once store links are configured.
- Landing page and a restyled sign-in, PIN and dashboard design.
- Security headers: CSP, HSTS, `X-Frame-Options` and related.
- `.env.example` files for the web app and the extension.

### Changed

- Google sign-in now finishes on a client-side callback page, so it works with the static landing
  page.
- Dependencies upgraded, including Next.js 15.5 for security fixes.

### Removed

- The old reversible password "encryption" and its hard-coded fallback key.
- Unused environment variables (`GOOGLE_CLIENT_SECRET`, `JWT_SECRET`, `NEXTAUTH_URL`).

### Known issues

- Extension passkeys are new: test them on a spare account before relying on them for an
  important one, and keep a password and 2-Step Verification on that account as a way back in.
- The extension is not yet in the Chrome Web Store, Edge Add-ons or addons.mozilla.org. The
  release zips load as unpacked extensions (Chrome, Edge) or temporary add-ons (Firefox).

[Unreleased]: https://github.com/ralphjenrey/rj-password-manager/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/ralphjenrey/rj-password-manager/releases/tag/v0.1.0
