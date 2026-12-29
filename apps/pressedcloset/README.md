# PressedCloset

Mobile-first progressive web app for a digital wardrobe. It turns photos of crumpled clothes into clean catalog images, suggests outfits from clothes you already own, and previews those outfits with virtual try-on.

Without configuration the app runs in **demo mode**, using local mock providers. With Supabase and an OpenAI key, image ironing, tagging, outfit ranking and photo try-on run through a server-side edge function.

Live app: https://pressed-closet.apps.grok.bot

## Features

- Camera or gallery upload, batch up to 20, client-side compression to 2048px
- Background cleanup and wrinkle-smoothing preview, before/after slider, accept / re-run / keep original
- Editable auto-tags: category, colors, pattern, season, formality, warmth, fabric
- Closet grid with search, filters, and wear sorting
- Care tracker, wear and iron logs, reminders
- Rules-first outfit matcher, AI ranking, feedback, weekly planner
- Quick-mode mannequin try-on, consent flow, optional reference photos, fit hints
- Insights, CSV/PDF export, dark mode, account deletion
- Supabase schema with row-level security, private storage buckets, and an edge function that keeps provider keys off the client

## Setup

```bash
cd apps/pressedcloset
npm install
npm run dev
```

Open the local URL Vite prints. Choose **Open the sample wardrobe** to load 30 sample items, 5 outfits, and a mannequin.

### Connect Supabase

1. Create a project at [database.new](https://database.new). A dedicated project is best.
2. Open **SQL Editor**, paste the contents of [`supabase/schema.sql`](supabase/schema.sql), and run it. It can be run again safely.
3. Under **Authentication → Sign In / Providers**, enable **Email**. To offer Google sign-in, enable **Google** with a client ID and secret from Google Cloud, using the callback URL Supabase shows.
4. Under **Authentication → URL Configuration**, set **Site URL** to `https://pressed-closet.apps.grok.bot` and add `https://pressed-closet.apps.grok.bot/` to **Redirect URLs**.
5. Copy the **Project URL** and the **publishable key** (`sb_publishable_…`, or the legacy anon key) from **Settings → API Keys** into [`supabase.public.json`](supabase.public.json). Both are public values. Never use the secret or `service_role` key here. For local development you can use `.env.local` instead:

```bash
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_your_key
```

### Connect OpenAI

1. Create a project API key at [platform.openai.com/api-keys](https://platform.openai.com/api-keys) and add billing credit. Setting a monthly budget in OpenAI is recommended. OpenAI may ask you to verify your organization before image models work.
2. In Supabase, open **[Edge Functions → Secrets](https://supabase.com/dashboard/project/_/functions/secrets)** and add `OPENAI_API_KEY`.
3. Deploy the `ai` edge function in one of these ways.
   - **From GitHub (works on a phone):** create a token at [supabase.com/dashboard/account/tokens](https://supabase.com/dashboard/account/tokens), save it as the repository secret `SUPABASE_ACCESS_TOKEN`, then open **Actions → Deploy PressedCloset Edge Function → Run workflow** and enter your project ID.
   - **From a terminal** inside `apps/pressedcloset/`:

```bash
npx supabase@latest login
npx supabase@latest functions deploy ai --remote=YOUR_PROJECT_ID --use-api
```

4. Sign in to the app with email or Google and open **Profile**. It should read **Synced with Supabase · AI: OpenAI**.

The sample wardrobe always stays in demo mode. Signed-in accounts start with an empty closet.

### Edge function secrets

| Name | Required | Purpose |
| --- | --- | --- |
| `OPENAI_API_KEY` | For AI | OpenAI project key. Without it, AI features stay in demo mode. |
| `AI_PROVIDER` | No | `openai` or `mock`. Defaults to `openai` when a key is set. |
| `AI_ALLOWED_EMAILS` | No | Comma-separated confirmed emails allowed to spend OpenAI credit. Others get demo mode. |
| `APP_ORIGINS` | No | Origins allowed to call the function. Defaults to the live app and local Vite. |
| `OPENAI_TEXT_MODEL` | No | Tagging and outfit ranking. Default `gpt-6-luna`. |
| `OPENAI_VISION_MODEL` | No | Reference photo screening. Default `gpt-6.1-terra`. |
| `OPENAI_IMAGE_MODEL` | No | Ironing. Default `gpt-image-2.6-flare`. |
| `OPENAI_TRYON_MODEL` | No | Try-on. Default `gpt-image-2.6-flare`. Use `gpt-image-2.6-sunburst` for more detail. |
| `OPENAI_IMAGE_QUALITY` | No | `low`, `medium` (default) or `high`. |

Per-user limits are 25 ironings, 25 taggings, 30 rankings, 10 try-ons and 10 reference photo checks per hour, with 100 AI requests per day overall.

## Scripts

```bash
npm run dev
npm run build
npm run preview
npm test
npm run lint
```

## Folder structure

```
pressedcloset/
  public/                 PWA manifest and service worker
  src/
    data/seed.ts          30 items, 5 outfits, sample mannequin
    scoring/              standalone outfit scoring + unit tests
    lib/                  cloud sync, processing pipeline, image, weather, providers, planner, export
    pages/                closet, add, outfits, try-on, insights, profile
    state/                local wardrobe store
  supabase.public.json    public Supabase URL and publishable key
  supabase/
    schema.sql
    functions/ai/         the single edge function
    functions/_shared/    provider interface, OpenAI provider, request handlers and tests
```

## Privacy

- Demo photos stay in the browser.
- Cloud mode stores photos in private buckets and shows them through signed, expiring links.
- Reference photos require adult confirmation and consent, and are screened by OpenAI's moderation model and a vision check that rejects photos that may show a minor, nudity, or more than one person. OpenAI does not offer a dedicated age-verification service, so this screening is a best-effort safeguard.
- Inputs and generated images go through moderation. OpenAI requests are sent with `store: false`.
- Background removal and ironing happen in one image edit. Photo try-on runs one edit per garment layer, so a full outfit can take longer than 30 seconds and costs roughly one image per layer.
