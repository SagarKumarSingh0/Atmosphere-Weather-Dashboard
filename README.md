# Weather Dashboard — Premium Glassmorphism Edition

A commercial-grade, responsive Weather Dashboard featuring live global forecasting, air quality telemetry, dynamic weather-reactive backgrounds, interactive Chart.js analytics, Dark/Light mode, and a complete Feedback & Moderation system.

## Project Structure

```text
weather-dashboard/
├── index.html          # Semantic HTML5 layout, modals, and sections
├── css/
│   └── style.css       # Glassmorphism UI, Dark/Light themes, dynamic weather backdrops, responsive grids
├── js/
│   ├── weather.js      # Open-Meteo Forecast, Geocoding (autocomplete), Air Quality, Geolocation & Chart.js
│   ├── feedback.js     # Feedback modal, validation, cloud API + localStorage fallback, Admin Mode
│   └── main.js         # Scroll spy, mobile drawer, theme switcher, scroll reveal & toasts
├── api/
│   └── feedback.js     # Vercel Serverless API (GET, POST, DELETE) with Supabase & Vercel KV adapters
├── vercel.json         # Vercel deployment configuration
└── .env.example        # Environment variables template for persistent cloud storage
```

## Key Features

- **Live Weather & Air Quality**: Powered by Open-Meteo Forecast, Geocoding, and Air Quality APIs (no exposed API keys).
- **Dynamic Weather-Reactive Backgrounds**: Automatically adapts gradients and ambient effects for Sunny, Cloudy, Rainy, Snowy, and Thunderstorm conditions.
- **Hourly & 5-Day Forecasts**: Smooth horizontal 24-hour strip with rain probability and 5-day high/low range bars.
- **Interactive Weather Analytics**: Responsive Chart.js visualizations for Temperature Trends, Humidity Trends, and 5-Day Comparisons.
- **Complete Feedback System**:
  - Floating bottom-right Feedback button + navigation links.
  - Interactive 1–5 star rating, category selector, validation (10–1000 chars), duplicate prevention, loading spinner, and success animation.
  - Genuine reviews display only (zero fake reviews) with private email addresses strictly hidden from public responses.
  - **Admin Moderation Mode**: Filter by category and delete inappropriate entries.

## Running Locally

Open `index.html` using VS Code **Live Server** or run:

```bash
npx vercel dev
```

*(Note: Running via `vercel dev` activates `/api/feedback` locally. Opening `index.html` directly uses the built-in `localStorage` fallback automatically. Default dev admin passkey: `admin123`.)*

## Deploying to Vercel with Persistent Feedback Storage

1. Push this folder to your GitHub repository and import/redeploy on **Vercel**.
2. In Vercel **Project Settings → Environment Variables**, set `ADMIN_SECRET` plus either:
   - **Supabase**: `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (with a `feedback` table: `id`, `name`, `email`, `category`, `rating`, `message`, `created_at`), **or**
   - **Vercel KV / Upstash Redis**: `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. Redeploy — your Feedback & Reviews system will automatically switch to persistent cloud storage.
