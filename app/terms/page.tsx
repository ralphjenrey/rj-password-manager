import type { Metadata } from "next"
import Link from "next/link"
import { ISSUES_URL, LegalList, LegalPage, LegalSection, SECURITY_URL } from "@/components/legal-page"

export const metadata: Metadata = {
  title: "Terms of service · RJ Passwords",
  description: "The terms for using the RJ Passwords web app and browser extension.",
}

export default function TermsPage() {
  return (
    <LegalPage title="Terms of service" updated="December 4, 2026">
      <LegalSection title="Agreement">
        <p>
          These terms cover your use of the RJ Passwords web app and browser extension (the &ldquo;service&rdquo;). By
          creating an account or using the service you agree to them. If you do not agree, do not use the service.
        </p>
      </LegalSection>

      <LegalSection title="Your account">
        <LegalList>
          <li>You must give a valid email address and keep your sign-in details secure.</li>
          <li>You are responsible for what happens under your account.</li>
          <li>You must be at least 13 years old, or the minimum age to use online services where you live.</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="Your master password and recovery key">
        <p>
          Your vault is encrypted with a key that only your master password or your recovery key can unlock. We never
          receive either of them. <strong>If you lose both, your vault cannot be recovered</strong>, by you or by us.
          Keeping them safe is your responsibility.
        </p>
      </LegalSection>

      <LegalSection title="Acceptable use">
        <p>You agree not to:</p>
        <LegalList>
          <li>use the service for anything unlawful, or to store data you have no right to hold;</li>
          <li>try to get into other people&apos;s accounts or data, or get around the PIN step or rate limits;</li>
          <li>disrupt or overload the service, or probe it for weaknesses without permission;</li>
          <li>resell or provide the service to others as your own hosted product.</li>
        </LegalList>
        <p>
          Found a security problem? Please{" "}
          <a href={SECURITY_URL} className="font-medium text-primary underline-offset-4 hover:underline">
            report it privately
          </a>{" "}
          rather than exploiting it or posting it in a public issue.
        </p>
      </LegalSection>

      <LegalSection title="Your content">
        <p>
          What you store in your vault stays yours. We claim no rights to it, and because it is encrypted we cannot read
          it. Our{" "}
          <Link href="/privacy" className="font-medium text-primary underline-offset-4 hover:underline">
            privacy policy
          </Link>{" "}
          explains what we store and why.
        </p>
      </LegalSection>

      <LegalSection title="Availability and changes">
        <p>
          We may change, suspend or stop all or part of the service. We will try to give notice of changes that affect
          you, but the service may sometimes be unavailable. Keep your own copies of anything you cannot afford to lose.
        </p>
      </LegalSection>

      <LegalSection title="Ending your account">
        <p>
          You can stop using the service and ask us to delete your account at any time. We may suspend or close accounts
          that break these terms or put the service or other users at risk.
        </p>
      </LegalSection>

      <LegalSection title="No warranty">
        <p>
          The service is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo;, without warranties of any kind,
          to the fullest extent the law allows. We do not promise that it will be uninterrupted, error-free or
          completely secure.
        </p>
      </LegalSection>

      <LegalSection title="Limitation of liability">
        <p>
          To the fullest extent the law allows, we are not liable for indirect, incidental or consequential losses, or
          for loss of data, access or profits, arising from your use of the service, including losses caused by a lost
          master password and recovery key. Nothing in these terms limits liability that cannot be limited by law.
        </p>
      </LegalSection>

      <LegalSection title="Changes to these terms">
        <p>
          We may update these terms. The date at the top shows the latest version. If you keep using the service after
          a change, the new terms apply.
        </p>
      </LegalSection>

      <LegalSection title="Contact">
        <p>
          Questions:{" "}
          <a href={ISSUES_URL} className="font-medium text-primary underline-offset-4 hover:underline">
            open an issue on GitHub
          </a>
          .
        </p>
      </LegalSection>
    </LegalPage>
  )
}
