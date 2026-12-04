import type { Metadata } from "next"
import Link from "next/link"
import { ISSUES_URL, LegalList, LegalPage, LegalSection } from "@/components/legal-page"

export const metadata: Metadata = {
  title: "Privacy policy · RJ Passwords",
  description: "What RJ Passwords stores, what it cannot read, and what the browser extension does.",
}

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" updated="December 4, 2026">
      <LegalSection title="In short">
        <p>
          RJ Passwords is a zero-knowledge password manager. Your logins and passkeys are encrypted in your browser
          before they are saved, with a key that only your master password or your recovery key can unlock. We store
          that ciphertext but cannot read it. We do not sell your data, show ads or use analytics or tracking.
        </p>
      </LegalSection>

      <LegalSection title="What we store">
        <LegalList>
          <li>
            <strong>Your account:</strong> your email address and, if you sign in with Google, the basic profile
            details Google shares (your name, email and profile picture). Accounts are handled by our authentication
            provider, Supabase.
          </li>
          <li>
            <strong>Your vault, encrypted:</strong> each login&apos;s title, username, password, website and notes,
            and every passkey (including its site and private key), encrypted with AES-256-GCM in your browser.
          </li>
          <li>
            <strong>Your vault key, wrapped:</strong> the key that encrypts your vault, itself encrypted under your
            master password and under your recovery key. We never receive your master password or recovery key.
          </li>
          <li>
            <strong>Your PIN, hashed:</strong> a bcrypt hash of your 6-digit PIN, the number of failed attempts and
            any lockout time.
          </li>
          <li>
            <strong>Group names and descriptions</strong> you create to organise logins. These are not encrypted
            today, so do not put secrets in them.
          </li>
          <li>
            <strong>Technical records:</strong> when rows were created and updated, when a passkey was last used,
            and the logs our hosting and database providers keep to run and secure the service (such as IP addresses
            and request times).
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection title="What we cannot see">
        <p>
          We cannot read your saved passwords, usernames, websites, notes or passkeys, or tell which sites your
          passkeys are for. If you forget your master password <em>and</em> lose your recovery key, we cannot open
          your vault or recover its contents for you.
        </p>
      </LegalSection>

      <LegalSection title="Cookies and storage in your browser">
        <LegalList>
          <li>
            Your sign-in session is kept in your browser&apos;s local storage by Supabase.
          </li>
          <li>
            A signed <code className="font-mono text-[13px]">vault_pin</code> cookie records that you passed the PIN
            step. It lasts up to 8 hours.
          </li>
          <li>
            Your unlocked vault key is held only in memory and is cleared when the vault locks, including after 15
            minutes without activity.
          </li>
        </LegalList>
        <p>We use no advertising or analytics cookies.</p>
      </LegalSection>

      <LegalSection title="The browser extension">
        <p>
          The extension (Chrome, Edge and Firefox) fills and saves logins and creates and uses passkeys. To do that it
          runs on the pages you visit so it can find sign-in fields and offer to fill or save them. It does not record
          or send your browsing history, and page content never leaves your browser except a login or passkey you
          choose to save, which is encrypted first.
        </p>
        <LegalList>
          <li>
            While unlocked, the vault key is kept in the browser&apos;s session storage, which is held in memory and
            cleared when the browser closes or the vault locks.
          </li>
          <li>
            So it does not offer to save a login you already have, the extension keeps short one-way hashes of the
            sites and usernames in your vault on your device. It never stores passwords in plain text.
          </li>
          <li>
            The extension talks only to our database (Supabase) and to Google when you sign in with Google.
          </li>
        </LegalList>
        <p>
          Data the extension handles is used only to provide its password-manager features. It is not sold, not used
          for advertising or creditworthiness, and not transferred to anyone except as described here.
        </p>
      </LegalSection>

      <LegalSection title="Who processes your data">
        <LegalList>
          <li>Supabase, for authentication and the database.</li>
          <li>Our web host, to serve the website.</li>
          <li>Google, only if you choose to sign in with Google.</li>
        </LegalList>
        <p>These providers may store data in countries other than yours.</p>
      </LegalSection>

      <LegalSection title="How long we keep it">
        <p>
          We keep your data while your account exists. When an account is deleted, its vault, wrapped keys, PIN record,
          groups and passkeys are deleted with it. Provider logs and backups expire on their own schedules.
        </p>
      </LegalSection>

      <LegalSection title="Your choices">
        <LegalList>
          <li>You can view, edit and delete any login, group or passkey in the app at any time.</li>
          <li>
            You can ask us to delete your account, or ask what account data we hold, by opening an issue at the link
            below (do not include any secrets in it).
          </li>
          <li>Depending on where you live, you may have further rights over your personal data.</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="Children">
        <p>RJ Passwords is not intended for children under 13, and we do not knowingly collect their data.</p>
      </LegalSection>

      <LegalSection title="Changes">
        <p>
          If this policy changes, we will update the date at the top of this page. Significant changes will be
          announced in the app or the project&apos;s changelog.
        </p>
      </LegalSection>

      <LegalSection title="Contact">
        <p>
          Questions or requests:{" "}
          <a href={ISSUES_URL} className="font-medium text-primary underline-offset-4 hover:underline">
            open an issue on GitHub
          </a>
          . See also our{" "}
          <Link href="/terms" className="font-medium text-primary underline-offset-4 hover:underline">
            terms of service
          </Link>
          .
        </p>
      </LegalSection>
    </LegalPage>
  )
}
