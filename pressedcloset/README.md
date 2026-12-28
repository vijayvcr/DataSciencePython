# PressedCloset

Mobile-first progressive web app for a digital wardrobe. It turns photos of crumpled clothes into clean catalog images, suggests outfits from clothes you already own, and previews those outfits with virtual try-on.

The app runs in **demo mode with no paid API keys**. Image ironing, tagging, outfit ranking, and try-on use local mock providers. Paid vendors such as OpenAI, Replicate, Gemini, or fal.ai are intentionally not wired until you choose one.

## Features

- Camera or gallery upload, batch up to 20, client-side compression to 2048px
- Background cleanup and wrinkle-smoothing preview, before/after slider, accept / re-run / keep original
- Editable auto-tags: category, colors, pattern, season, formality, warmth, fabric
- Closet grid with search, filters, and wear sorting
- Care tracker, wear and iron logs, reminders
- Rules-first outfit matcher, mock LLM ranking, feedback, weekly planner
- Quick-mode mannequin try-on, consent flow, optional reference photos, fit hints
- Insights, CSV/PDF export, dark mode, account deletion
- Supabase schema with row-level security, private storage buckets, and edge functions that keep provider keys off the client

## Setup

```bash
cd pressedcloset
cp .env.example .env.local
npm install
npm run dev
```

Open the local URL Vite prints. Choose **Open the sample wardrobe** to load 30 sample items, 5 outfits, and a mannequin.

### Optional Supabase

1. Create a free Supabase project.
2. Run [`supabase/schema.sql`](supabase/schema.sql) in the SQL editor.
3. Enable Email and Google providers under Authentication.
4. Put the project URL and anon key in `.env.local`:

```bash
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

5. Deploy the functions in `supabase/functions` if you want server-side AI later. Set secrets in the Supabase dashboard, never in Vite env:

- `IMAGE_EDIT_PROVIDER=mock`
- `LLM_PROVIDER=mock`
- `TRYON_PROVIDER=mock`
- `SUPABASE_SERVICE_ROLE_KEY` for `delete-account`

Do not add a paid provider key until you have chosen the vendor.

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
    lib/                  image, weather, providers, planner, export
    pages/                closet, add, outfits, try-on, insights, profile
    state/                local wardrobe store
  supabase/
    schema.sql
    functions/            iron, tag, rank, try-on, delete-account
```

## Privacy

- Demo photos stay in this browser.
- Cloud mode uses private buckets and owner-only storage policies.
- Body photos require an adult confirmation and consent.
- The UI labels AI images as previews. The real garment is unchanged.
- Mock providers report `$0` cost. Hourly rate limits apply to iron, tag, outfit, and try-on calls.

## Weather

Outfit suggestions can fetch current conditions from [Open-Meteo](https://open-meteo.com/), which does not need an API key. You can override temperature and rain by hand.
