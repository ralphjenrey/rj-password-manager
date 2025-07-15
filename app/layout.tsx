import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Password Manager',
  description: 'A secure and easy-to-use password manager',
  generator: 'Next.js',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
