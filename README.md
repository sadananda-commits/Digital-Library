# Little Library

A starter Next.js app for a private personal book shelf using Supabase Auth, Database, and Storage.

## Important status
This is a **starter implementation**, not the complete family/offline/page-turning product yet. It currently provides email/password authentication, a simple personal book shelf, and private upload/open flows for PDF, EPUB, and image files. EPUB rendering, page-flip animation, family invitations/roles, reading progress, and offline sync are follow-up work.

## 1. Install
Requires Node.js 20. Run:
```bash
npm install
cp .env.example .env.local
npm run dev
```

## 2. Configure Supabase
In Supabase Project Settings, copy the Project URL and the publishable key (or legacy anon key) into `.env.local`:
```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
```
Never put a service-role or secret key in a `NEXT_PUBLIC_` variable or browser code.

## 3. Database setup
First inspect the existing Supabase project for a `public.books` table and policies. If it already exists, do not run the starter SQL unchanged. Otherwise review and run `supabase/schema.sql` in the Supabase SQL Editor.

## 4. Deploy
Push this repository to GitHub, import it in Vercel, add the two environment variables above in Vercel Project Settings → Environment Variables, then deploy.

## Limitations
- Current schema is a simple per-user library, not the planned family membership model.
- Uploaded files are private and accessed through short-lived signed URLs.
- The basic open action opens the uploaded file in a new tab; it does not yet provide a unified in-app PDF/EPUB reader.
- Offline caching and sync are not implemented in this starter.
- Add server-side validation, upload limits, rate limiting, account recovery, and a production security review before public launch.
