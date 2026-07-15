// server.js
// Thin Express backend that talks to the WeatherAI API (https://weather-ai.co/docs)
// and serves a static dashboard frontend. The API key is kept server-side only —
// the browser never sees it.

require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const axios = require('axios');

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.WEATHERAI_API_KEY;
const BASE_URL = 'https://api.weather-ai.co';

if (!API_KEY || API_KEY === 'wai_your_key_here') {
  console.warn(
    '\n[warn] WEATHERAI_API_KEY is not set. Copy .env.example to .env and add your key.\n'
  );
}

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Shared axios client pre-configured with auth + a sane timeout.
const client = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
  headers: { Authorization: `Bearer ${API_KEY}` },
});

// Wraps a WeatherAI call, forwards rate-limit headers, and normalizes errors
// per the documented error codes (400/401/403/429/500/503).
async function callWeatherAI(res, endpoint, params) {
  try {
    const upstream = await client.get(endpoint, { params });

    // Surface quota info to the frontend so it can show a usage bar.
    ['x-ratelimit-limit', 'x-ratelimit-remaining', 'x-ratelimit-reset'].forEach((h) => {
      if (upstream.headers[h]) res.setHeader(h, upstream.headers[h]);
    });
    // /v1/weather-geo also returns geo metadata in headers.
    ['x-country', 'x-region', 'x-city'].forEach((h) => {
      if (upstream.headers[h]) res.setHeader(h, upstream.headers[h]);
    });

    res.json(upstream.data);
  } catch (err) {
    if (err.response) {
      const { status, data } = err.response;
      const messages = {
        400: 'Bad request — a required parameter is missing or invalid.',
        401: 'Unauthorized — check that WEATHERAI_API_KEY is set correctly in .env.',
        403: 'Forbidden — this endpoint needs a higher WeatherAI plan (Pro/Scale).',
        429: 'Rate limited — monthly WeatherAI quota exceeded. Check X-RateLimit-Reset.',
        500: 'WeatherAI had an internal error. Try again shortly.',
        503: 'WeatherAI service is temporarily unavailable.',
      };
      res.status(status).json({
        error: messages[status] || 'Unexpected error from WeatherAI.',
        upstream: data,
      });
    } else {
      console.error(err.message);
      res.status(500).json({ error: 'Could not reach WeatherAI API.' });
    }
  }
}

// --- Weather -----------------------------------------------------------

// Current conditions + forecast for explicit coordinates.
app.get('/api/weather', (req, res) => {
  const { lat, lon, days = 7, units = 'metric', ai = 'true', lang = 'en' } = req.query;
  if (lat === undefined || lon === undefined) {
    return res.status(400).json({ error: 'lat and lon are required query parameters.' });
  }
  callWeatherAI(res, '/v1/weather', { lat, lon, days, units, ai, lang });
});

// Auto-detects the caller's location from IP, then returns weather for it.
app.get('/api/auto-location', (req, res) => {
  const { days = 7, units = 'metric', ai = 'true' } = req.query;
  callWeatherAI(res, '/v1/weather-geo', { ip: 'auto', days, units, ai });
});

// --- Account -------------------------------------------------------------

// Current billing-period usage stats (requests used / remaining).
app.get('/api/usage', (req, res) => {
  callWeatherAI(res, '/v1/usage', {});
});

app.listen(PORT, () => {
  console.log(`WeatherAI dashboard running at http://localhost:${PORT}`);
});
