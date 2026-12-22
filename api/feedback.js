/**
 * Vercel Serverless API Route — /api/feedback
 * Supports persistent storage via:
 *   1. Supabase REST (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY)
 *   2. Upstash Redis / Vercel KV REST (KV_REST_API_URL + KV_REST_API_TOKEN)
 *   3. In-memory fallback (ephemeral) when neither cloud DB env var is set
 *
 * Security & Privacy:
 * - Private email addresses are stored privately (when DB configured) and NEVER returned publicly.
 * - Admin deletion requires x-admin-key matching process.env.ADMIN_SECRET (default: 'admin123').
 */

const ALLOWED_CATEGORIES = new Set([
  'General Feedback',
  'Bug Report',
  'UI/UX Suggestion',
  'Feature Request',
  'Weather Data Issue',
]);

// Ephemeral fallback store for zero-config deployments
let memoryStore = [];

function sanitizePublic(entry) {
  return {
    id: entry.id,
    name: entry.name || 'Anonymous User',
    category: entry.category,
    rating: Number(entry.rating),
    message: entry.message,
    createdAt: entry.createdAt || entry.created_at,
  };
}

// --- Storage Adapters ---
async function kvGetAll() {
  const url = `${process.env.KV_REST_API_URL}/lrange/weather_feedback/0/199`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${process.env.KV_REST_API_TOKEN}` },
  });
  const data = await res.json();
  const rows = Array.isArray(data.result) ? data.result : [];
  return rows.map((raw) => (typeof raw === 'string' ? JSON.parse(raw) : raw));
}

async function kvAdd(entry) {
  const url = `${process.env.KV_REST_API_URL}/lpush/weather_feedback`;
  await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.KV_REST_API_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify([JSON.stringify(entry)]),
  });
}

async function kvDelete(id) {
  const all = await kvGetAll();
  const kept = all.filter((item) => item.id !== id);
  await fetch(`${process.env.KV_REST_API_URL}/del/weather_feedback`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.KV_REST_API_TOKEN}` },
  });
  if (kept.length) {
    await fetch(`${process.env.KV_REST_API_URL}/rpush/weather_feedback`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.KV_REST_API_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(kept.map((x) => JSON.stringify(x))),
    });
  }
}

async function supabaseGetAll() {
  const res = await fetch(
    `${process.env.SUPABASE_URL}/rest/v1/feedback?select=id,name,category,rating,message,created_at&order=created_at.desc&limit=200`,
    {
      headers: {
        apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      },
    }
  );
  if (!res.ok) throw new Error('Supabase fetch failed');
  return res.json();
}

async function supabaseAdd(entry) {
  const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/feedback`, {
    method: 'POST',
    headers: {
      apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: JSON.stringify({
      id: entry.id,
      name: entry.name,
      email: entry.email || null,
      category: entry.category,
      rating: entry.rating,
      message: entry.message,
      created_at: entry.createdAt,
    }),
  });
  if (!res.ok) throw new Error('Supabase insert failed');
}

async function supabaseDelete(id) {
  const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/feedback?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: {
      apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
    },
  });
  if (!res.ok) throw new Error('Supabase delete failed');
}

function getStorageMode() {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) return 'Supabase';
  if (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) return 'Vercel KV';
  return 'Serverless Memory';
}

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  const adminSecret = process.env.ADMIN_SECRET || 'admin123';
  const storage = getStorageMode();

  try {
    // Admin verification helper
    if (req.method === 'GET' && req.query?.verifyAdmin === '1') {
      const provided = req.headers['x-admin-key'];
      if (provided !== adminSecret) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      return res.status(200).json({ ok: true });
    }

    // GET — List all genuine public feedback (emails stripped)
    if (req.method === 'GET') {
      let rows = [];
      if (storage === 'Supabase') rows = await supabaseGetAll();
      else if (storage === 'Vercel KV') rows = await kvGetAll();
      else rows = memoryStore;

      return res.status(200).json({
        storage,
        items: rows.map(sanitizePublic),
      });
    }

    // POST — Validate and save new feedback
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const name = String(body.name || '').trim().slice(0, 60) || 'Anonymous User';
      const email = String(body.email || '').trim().slice(0, 100);
      const category = String(body.category || '').trim();
      const rating = Number(body.rating);
      const message = String(body.message || '').trim();

      if (!ALLOWED_CATEGORIES.has(category)) {
        return res.status(400).json({ error: 'Invalid feedback category.' });
      }
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        return res.status(400).json({ error: 'Rating must be an integer between 1 and 5.' });
      }
      if (message.length < 10 || message.length > 1000) {
        return res.status(400).json({ error: 'Message must be between 10 and 1000 characters.' });
      }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: 'Invalid email format.' });
      }

      const entry = {
        id: `fb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        name,
        email,
        category,
        rating,
        message,
        createdAt: new Date().toISOString(),
      };

      if (storage === 'Supabase') await supabaseAdd(entry);
      else if (storage === 'Vercel KV') await kvAdd(entry);
      else memoryStore.unshift(entry);

      return res.status(201).json({
        storage,
        item: sanitizePublic(entry),
      });
    }

    // DELETE — Admin moderation
    if (req.method === 'DELETE') {
      const provided = req.headers['x-admin-key'];
      if (provided !== adminSecret) {
        return res.status(401).json({ error: 'Unauthorized admin request.' });
      }
      const id = String(req.query?.id || '').trim();
      if (!id) return res.status(400).json({ error: 'Missing feedback id.' });

      if (storage === 'Supabase') await supabaseDelete(id);
      else if (storage === 'Vercel KV') await kvDelete(id);
      else memoryStore = memoryStore.filter((item) => item.id !== id);

      return res.status(200).json({ deleted: id });
    }

    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: 'Method not allowed.' });
  } catch (err) {
    console.error('Feedback API Error:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  }
}
