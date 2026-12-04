# FraudNetra

FraudNetra is a mobile-first, community-powered early-warning MVP for UPI and digital-payment scams. Its main demo loop is intentionally short: **paste a suspicious message → understand the red flags → share an anonymous warning → see the community feed update.**

## Run locally

```bash
npm install
Copy-Item .env.example .env.local
npm run dev
```

Open `http://localhost:3000`. The app works in demo mode without secrets: it uses local scam-pattern rules, illustrative dashboard metrics, and browser-session reports. Demo metrics and seeded reports are clearly illustrative—not live incident statistics.

## Project layout

```text
app/
  api/analyze/route.ts       Message analysis (local rules + optional OpenAI)
  api/check-url/route.ts     Optional Google Safe Browsing check
  auth/callback/route.ts     Supabase OAuth / magic-link callback
  login/page.tsx             Email magic link, Google, and GitHub sign-in
  globals.css                Design tokens, responsive base styles, reduced motion
  layout.tsx                 Metadata and analytics provider
  page.tsx                   Dashboard, analyzer, link checker, community feed
components/
  analytics-provider.tsx     Optional PostHog page/event analytics
lib/
  analysis.ts                Local scoring rules and outbound-text redaction
  demo-data.ts               Clearly illustrative community feed
  analytics.ts               Small analytics event helper
  supabase.ts                Optional browser Supabase client
  types.ts                   Shared report and analysis types
supabase/
  schema.sql                 Reports table, RLS policies, Realtime publication
.env.example                 Optional integration settings
```

## Integrations

### Supabase: auth, persistence, realtime

1. Create a Supabase project and run [`supabase/schema.sql`](./supabase/schema.sql) in its SQL editor.
2. Add the project URL and anon/public key to `.env.local` as `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
3. Enable email OTP and the Google/GitHub providers you want in Supabase Auth. Add `http://localhost:3000/auth/callback` and your deployed `/auth/callback` URL to the redirect allow-list.
4. Enable Realtime for `scam_reports` if it is not already enabled. The SQL attempts to add it to the `supabase_realtime` publication.

Community reports contain only a short scam pattern, risk, channel, and broad location; the submitted message itself is not stored. Anonymous read/insert is enabled for hackathon demo use. Before production, add abuse controls (rate limiting, moderation, retention controls, and an appropriate privacy notice).

### OpenAI: optional message explanation

Set `OPENAI_API_KEY` (and optionally `OPENAI_MODEL`) to enable AI-assisted classification. The API route always has a local-rule fallback. Email addresses, common UPI IDs, Indian phone numbers, and OTP phrases are redacted before a configured OpenAI request. Do not paste credentials, PINs, OTPs, or sensitive account data into any scam checker.

### Google Safe Browsing: optional URL reputation

Set `GOOGLE_SAFE_BROWSING_API_KEY` to enable URL reputation checks. Without it, the interface explains that a link has not been checked. A clean reputation result is explicitly not presented as proof of safety.

### PostHog: optional product analytics

Set `NEXT_PUBLIC_POSTHOG_KEY` and, if needed, `NEXT_PUBLIC_POSTHOG_HOST`. Event tracking is otherwise a no-op. Avoid capturing pasted message contents; this MVP tracks only high-level actions and risk categories.

## Main flow (page-level example)

The dashboard page owns the interaction state and keeps the initial demo path obvious:

```tsx
async function onAnalyze({ message }: { message: string }) {
  const response = await fetch("/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: message }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  setAnalysis(result);
}
```

The API validates input, evaluates it with deterministic local patterns, and optionally enriches the result on the server. Sharing creates a *summary* report, never a copy of the pasted message.

## Must-complete before a live demo

- [ ] Copy `.env.example` to `.env.local`; never commit `.env.local` or API keys.
- [ ] Run `npm install`, `npm run typecheck`, and `npm run build`; check the phone-width layout and browser console.
- [ ] If demoing auth, configure Supabase email/OAuth providers and callback URLs; otherwise explain demo mode.
- [ ] If demoing shared reports, run the schema, enable Realtime, and test with a second browser session.
- [ ] Configure and test OpenAI and Google Safe Browsing keys, or explicitly demo their safe fallback states.
- [ ] Keep the sample message ready; do not paste a real person’s private message or payment details.
- [ ] Test report submission, network failure feedback, empty community state, and the 1930 help link.
- [ ] State clearly that the risk score is an aid—not a guarantee, identity check, or substitute for contacting a bank.
- [ ] For production use: add server-side rate limiting, report moderation, abuse controls, monitoring, privacy/retention policies, and security review.

## 30-second judge walkthrough

1. **0–5 sec:** “FraudNetra is a community immune system for payment scams. One paste tells you what to do next.”
2. **5–15 sec:** Click **Try a sample**, then **Check for scams**. Point to the high-risk result and the specific QR/OTP/urgency red flags.
3. **15–22 sec:** Click **Share an anonymous alert**. Show the confirmation and the new alert at the top of the community feed.
4. **22–27 sec:** Paste a demo URL into link reputation. Explain the difference between “known threat” and “not known to be unsafe.”
5. **27–30 sec:** Close with the network effect: every responsibly shared pattern gives someone else a reason to pause. Point out the 1930 emergency action.

## Deployment

Deploy this Next.js app to Vercel or another Node-compatible host. Add the needed environment variables to the hosting project, set the production `/auth/callback` URL in Supabase, run the schema once, and verify server routes and Realtime after deployment. No live URL is included because this workspace has not been deployed.
