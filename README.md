# Password Manager

A secure password manager built with Next.js, Supabase, and 2FA PIN authentication.

## Features

- 🔐 Secure authentication with Supabase
- 📱 6-digit PIN for two-factor authentication
- 🏢 Organize passwords by company/groups
- 🔍 Search and filter functionality
- 📋 Copy passwords to clipboard
- 👁️ Toggle password visibility
- 🔒 Row Level Security (RLS) for data protection

## Setup Instructions

### 1. Clone and Install

\`\`\`bash
git clone <your-repo-url>
cd password-manager
npm install
\`\`\`

### 2. Environment Configuration

1. Copy the example environment file:
   \`\`\`bash
   cp .env.example .env.local
   \`\`\`

2. Update `.env.local` with your Supabase credentials:
   - Go to [Supabase Dashboard](https://supabase.com/dashboard)
   - Create a new project or select existing one
   - Navigate to Settings → API
   - Copy your Project URL and anon key

### 3. Database Setup

1. In your Supabase dashboard, go to SQL Editor
2. Run the scripts in this order:
   - `scripts/01-create-tables.sql` - Creates the database schema
   - `scripts/02-seed-data.sql` - Optional seed data

### 4. Run the Application

\`\`\`bash
npm run dev
\`\`\`

Visit `http://localhost:3000` to start using the password manager.

## Environment Variables Reference

| Variable | Description | Required | Where to Find |
|----------|-------------|----------|---------------|
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project URL | ✅ | Supabase Dashboard → Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public anon key for client-side | ✅ | Supabase Dashboard → Settings → API |
| `ENCRYPTION_KEY` | Server-only, 32+ characters: signs the PIN cookie and reads not-yet-moved older logins | ✅ | `openssl rand -base64 32` |
| `NEXT_PUBLIC_EXTENSION_CHROME_URL` / `_EDGE_URL` / `_FIREFOX_URL` | Store pages for the "Get the extension" button (hidden when unset) | ❌ | After publishing |

Never put the Supabase service role key or the Google client secret in this app's environment:
the app does not use them, and the Google secret belongs only in Supabase's Google provider settings.

### Google OAuth Setup (Optional)

To enable Google Sign-In:

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select existing one
3. Enable the Google+ API
4. Go to Credentials → Create Credentials → OAuth 2.0 Client IDs
5. Set authorized redirect URIs:
   - `http://localhost:3000/auth/callback` (development)
   - `https://yourdomain.com/auth/callback` (production)
6. Keep the Client ID and Client Secret for the next step (not in `.env`)
7. In Supabase Dashboard → Authentication → Providers → Google:
   - Enable Google provider
   - Add your Client ID and Client Secret
   - Save configuration

## Security Features

- **Row Level Security (RLS)**: Users can only access their own data
- **PIN-based 2FA**: Additional security layer with 6-digit PIN
- **Encrypted PIN Storage**: PINs are hashed using bcrypt
- **Session Management**: Secure authentication flow with Supabase Auth

## Database Schema

### Tables

- **`groups`** - Organize passwords by company/category
- **`passwords`** - Store password entries with encryption
- **`user_pins`** - Store hashed PINs for 2FA

### Relationships

- Users can have multiple groups
- Groups can contain multiple passwords
- Each user has one PIN for 2FA

## Development

### Project Structure

\`\`\`
├── app/
│   ├── auth/           # Authentication pages
│   ├── dashboard/      # Main application
│   └── setup/          # Configuration setup
├── lib/
│   ├── auth.ts         # Authentication utilities
│   └── supabase.ts     # Supabase client configuration
├── scripts/            # Database setup scripts
└── components/ui/      # Reusable UI components
\`\`\`

### Adding New Features

1. Database changes: Add migration scripts to `scripts/`
2. Authentication: Extend `lib/auth.ts`
3. UI Components: Add to `components/ui/`
4. Pages: Add to appropriate `app/` directory

## Deployment

### Vercel (Recommended)

1. Push your code to GitHub
2. Connect your repository to Vercel
3. Add environment variables in Vercel dashboard
4. Deploy automatically

### Other Platforms

Ensure your deployment platform supports:
- Node.js 18+
- Environment variables
- Static file serving

## Troubleshooting

### Common Issues

1. **"supabaseUrl is required" error**
   - Check your `.env.local` file exists
   - Verify environment variables are set correctly
   - Restart your development server

2. **Database connection issues**
   - Ensure you've run the setup scripts
   - Check your Supabase project is active
   - Verify RLS policies are enabled

3. **Authentication not working**
   - Check your Supabase Auth settings
   - Verify email templates are configured
   - Ensure redirect URLs are set correctly

### Getting Help

- Check the [Supabase Documentation](https://supabase.com/docs)
- Review the setup page at `/setup` for configuration status
- Open an issue in this repository

## License

MIT License - see LICENSE file for details
