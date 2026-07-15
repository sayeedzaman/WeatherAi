# Skyline — a WeatherAI Dashboard

A small full-stack app built on the [WeatherAI API](https://weather-ai.co/docs). It shows
current conditions, an AI-generated summary, a multi-day forecast, and live API usage/quota
stats for whatever location you give it — or auto-detects your location by IP.

```
┌────────────────────────────────────────────┐
│  Browser (public/)                          │
│  index.html + style.css + app.js            │
│      │  fetch('/api/...')                   │
└──────┼───────────────────────────────────────┘
       ▼
┌────────────────────────────────────────────┐
│  Express server (server.js)                 │
│  holds WEATHERAI_API_KEY, never sent to     │
│  the browser                                │
└──────┼───────────────────────────────────────┘
       ▼
   https://api.weather-ai.co
   /v1/weather-geo  /v1/weather  /v1/usage
```

## Why a backend proxy at all?

The WeatherAI key must be sent as a `Bearer` token. Calling the API straight from the
browser would ship that key to every visitor. The Express server in `server.js` is a thin
proxy: it adds the `Authorization` header server-side, forwards rate-limit headers back to
the browser, and normalizes the documented error codes (`400/401/403/429/500/503`) into
readable messages.

## Endpoints used

| WeatherAI endpoint     | Used for                                          | Plan       |
| ----------------------- | -------------------------------------------------- | ---------- |
| `GET /v1/weather-geo`   | "Use my location" — detects lat/lon from IP + weather | Free+      |
| `GET /v1/weather`       | Current conditions + 7-day forecast + AI summary   | Free+      |
| `GET /v1/usage`         | Requests-used / requests-remaining for the usage panel | Free+  |

The app only calls endpoints available on the **Free** plan, so it works out of the box with
a free WeatherAI key. `days` is capped at 7 in the UI for that reason — bump the `days` param
in `server.js` / `app.js` to 14 or 16 if your key is on Pro or Scale (`/v1/forecast14` and
`/v1/insights`).

## Requirements

- Node.js 18 or newer
- A WeatherAI API key — generate one at **Dashboard → API Keys** on weather-ai.co (starts
  with `wai_`)

## Setup

```bash
# 1. Install dependencies
npm install

# 2. Add your API key
cp .env.example .env
# then open .env and set:
#   WEATHERAI_API_KEY=wai_your_real_key

# 3. Run it
npm start
```

Open **http://localhost:3000** in your browser.

- Click **Use my location** to auto-detect via `/v1/weather-geo?ip=auto`.
- Or type a latitude/longitude (e.g. `-1.2921`, `36.8219`) and click **Get weather**.
- Toggle **°C / °F** to switch units, and **3d / 7d** to change the forecast range.
- The usage panel calls `/v1/usage` and shows a progress bar per quota (requests and, if
  present, AI requests) with a **Refresh** button.

## Project structure

```
weatherai-dashboard/
├── server.js          Express app — proxies WeatherAI, hides the API key
├── package.json
├── .env.example        Copy to .env and fill in your key
└── public/
    ├── index.html      Dashboard markup
    ├── style.css       Styling (dark "atmosphere" theme, no build step)
    └── app.js           Fetches /api/* routes and renders the UI
```

No bundler, no framework — plain HTML/CSS/JS on the frontend, plain Express on the backend.

## A note on the response shape

WeatherAI's public docs describe query parameters for `/v1/weather` in detail but don't
publish a full example JSON response body for that endpoint (only for `/v1/ip-lookup` and
the Trees API). `public/app.js` therefore normalizes the response defensively — it looks for
a temperature/condition/forecast value under several likely field-name variants
(`temp_c`, `temperature`, `main.temp`, etc.) rather than assuming one exact shape. If your
account's response uses different field names, the `pick(...)` calls near the top of
`normalize()` in `app.js` are the only place you need to add the new field name — everything
else (rendering, icons, forecast cards) works off the normalized object.

## Error handling

- Missing/invalid `lat`/`lon` → the form validates before calling the API.
- `401` → check `WEATHERAI_API_KEY` in `.env`.
- `403` → the endpoint (or `days` range) needs a higher WeatherAI plan.
- `429` → monthly quota exceeded; the response includes `X-RateLimit-Reset`.
- Network/`500`/`503` → shown as a dismissible banner above the dashboard; the rest of the
  page keeps working.

## Extending it

- **Webhooks (Pro+):** add `POST /v1/webhooks` calls in `server.js` to let users subscribe
  a URL to `rain` / `extreme_wind` / `frost` triggers for a saved location.
- **Trees & Forestry (Pro+):** `POST /v1/trees/analyze` accepts a multipart image upload and
  returns a tree count, canopy health breakdown, and an annotated overlay image — a natural
  second tab for an agriculture-focused build of this dashboard.
- **14-day / insights (Pro+):** swap `/v1/weather` for `/v1/forecast14` or `/v1/insights` in
  `server.js` once your key is upgraded.
