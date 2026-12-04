# RJ Passwords

A zero-knowledge password manager: a Next.js web app and a browser extension (Chrome, Edge,
Firefox) that fills passwords and stores passkeys. Logins are encrypted in the browser before they
are saved, so the server only ever holds ciphertext.

[Releases](../../releases) · [Changelog](CHANGELOG.md) · [Extension docs](extension/README.md)

![RJ Passwords landing page](docs/screenshots/landing.png)

## Screenshots

| Sign in | Start your vault |
|---|---|
| ![Sign-in page with email, password and Google sign-in](docs/screenshots/sign-in.png) | ![Sign-up page, step 1 of 3: email and password](docs/screenshots/sign-up.png) |

After signing up you set a 6-digit PIN (step 2) and a master password (step 3), and save the
recovery key that is shown once.

## Features

- **Zero-knowledge vault.** Every field is encrypted in the browser with AES-256-GCM under a random
  vault key. That key is stored only in wrapped form: under your master password
  (PBKDF2-SHA256, 600,000 iterations) and under a one-time recovery key.
- **PIN step, checked by the database.** 5 tries, then a 15-minute lock. The vault key is only
  handed out while the PIN step is open.
- **Browser extension.** Fills logins from a field icon or the popup, offers to save new sign-ins,
  and creates and uses passkeys (for example for a Google account), Bitwarden-style.
- **Groups, search, copy and reveal** in the web app, with a 15-minute idle lock.
- Email or Google sign-in through Supabase Auth, with row-level security on every table.

## How the security works

| Layer | What protects it |
|---|---|
| Logins and passkeys | Encrypted in the browser (`lib/vault/crypto.ts`). The server and database cannot read them. |
| Vault key | Wrapped by the master password and by the recovery key. Released by `get_vault_key` only after the PIN step. |
| PIN | Bcrypt hash in the database; checked by `verify_pin` with attempt limits. Never readable by the browser. |
| PIN session | 8-hour, HMAC-signed `vault_pin` cookie (`ENCRYPTION_KEY`), checked by the middleware. |
| Data access | Supabase row-level security: each user reads only their own rows. |
| Pages | CSP, HSTS, `X-Frame-Options` and related headers (`next.config.mjs`). |

Forget the master password **and** lose the recovery key and the vault cannot be opened, by you or
by anyone running the server. That is the point of zero-knowledge.

## Set up

Requires Node.js 20+ and pnpm (via Corepack: `corepack enable`).

### 1. Install

```bash
git clone https://github.com/ralphjenrey/rj-password-manager.git
cd rj-password-manager
pnpm install
```

### 2. Environment

```bash
cp .env.example .env
```

| Variable | Required | What it is |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅ | Supabase → Project Settings → API (the **anon** key) |
| `ENCRYPTION_KEY` | ✅ | Server only, 32+ characters: `openssl rand -base64 32` |
| `NEXT_PUBLIC_EXTENSION_CHROME_URL` / `_EDGE_URL` / `_FIREFOX_URL` | – | Store pages for the "Get the extension" button; hidden when unset |

Never put the Supabase service role key or the Google client secret in this app's environment.

### 3. Database

In the Supabase SQL editor, run the scripts in `scripts/` in order:

| Script | Adds |
|---|---|
| `01-create-tables.sql` | Tables and row-level security |
| `02-seed-data.sql` | Optional reference data |
| `03-update-auth-callback.sql` | Policies for Google sign-in users |
| `04-secure-pin.sql` | PIN functions with attempt limits |
| `05-zero-knowledge-vault.sql` | Wrapped vault keys and the PIN-gated key release |
| `06-passkeys.sql` | The encrypted passkeys table |

### 4. Google sign-in (optional)

1. Google Cloud Console → Credentials → OAuth client ID (Web application).
2. Authorized redirect URI: `https://YOUR-PROJECT.supabase.co/auth/v1/callback`.
3. Supabase → Authentication → Providers → Google: paste the client ID and secret.
4. Supabase → Authentication → URL Configuration → Redirect URLs: add
   `http://localhost:3000/auth/callback` and `https://your-domain/auth/callback`.
   For the extension, also add its address (see [extension/README.md](extension/README.md)).

### 5. Run

```bash
pnpm dev
```

Open http://localhost:3000, create an account, set a PIN, then a master password. Save the
recovery key shown once.

## Browser extension

Lives in [`extension/`](extension/) (WXT, Manifest V3). Build it yourself:

```bash
cd extension
cp .env.example .env      # same Supabase URL and anon key as the web app
pnpm install --ignore-workspace
pnpm build                # → .output/chrome-mv3, load it from chrome://extensions
```

Or download a ready-built zip from [Releases](../../releases). Details, Firefox and Edge:
[extension/README.md](extension/README.md).

## Deploy

On Vercel: import the repository, add the three required variables, deploy. Run the SQL scripts
on the production Supabase project first, and add the production `/auth/callback` address to
Supabase's Redirect URLs.

### Rotating `ENCRYPTION_KEY`

Your logins do not depend on it. Changing it ends every PIN session once (users enter their PIN
again). Logins saved before the zero-knowledge upgrade are moved on their owner's first unlock and
need the key until then; check that this returns no rows before rotating:

```sql
select user_id, count(*) from passwords where title not like 'zk1:%' group by user_id;
```

## Releases and versioning

Versions follow [Semantic Versioning](https://semver.org). The web app and the extension share one
version number, and every release is listed in [CHANGELOG.md](CHANGELOG.md).

To cut a release:

1. Move the changes under `## [Unreleased]` in `CHANGELOG.md` to a new `## [x.y.z] - YYYY-MM-DD`
   section.
2. Run `pnpm release x.y.z`. It sets the version in both `package.json` files, commits and tags
   `vx.y.z`.
3. Run `git push --follow-tags`. GitHub Actions builds the Chrome, Edge and Firefox zips and
   publishes the GitHub release with that changelog section.

The release build needs two repository secrets, `WXT_SUPABASE_URL` and `WXT_SUPABASE_ANON_KEY`, and
optionally the variable `WXT_APP_URL` (Settings → Secrets and variables → Actions).

## Project structure

```
app/                 Next.js routes: auth (login, signup, PIN, unlock), dashboard, API
components/          UI, including the shared auth layout and extension button
lib/vault/           Zero-knowledge crypto, in-memory key, login sealing
lib/server/          Server-only helpers (request user, legacy decryption)
middleware.ts        Landing page rewrite and the PIN session check
public/home.html     The landing page
scripts/             SQL, run in order
extension/           The browser extension
```

## Reporting a security issue

Please do not open a public issue. Email the maintainer through the address on their GitHub
profile, with steps to reproduce.

## License

[MIT](LICENSE). The hosted service is also covered by its [terms of service](app/terms/page.tsx) and
[privacy policy](app/privacy/page.tsx).
