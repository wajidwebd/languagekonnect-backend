import express from 'express';
import cors from 'cors';
import multer from 'multer';
import dotenv from 'dotenv';
import Stripe from 'stripe';
import path from 'path';
import fs from 'fs';

dotenv.config();
const app = express();
const PORT = process.env.PORT || 10000;
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: '2024-06-20' });

app.use(cors({ origin: process.env.FRONTEND_URL }));
app.use(express.json());

// Static hosting for uploaded videos
const uploadDir = path.join(process.cwd(), 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir);
app.use('/uploads', express.static(uploadDir));

// In-memory stores (for staging)
const entries = []; // {id, username, videoUrl, votes, rating, createdAt}
const raffle = new Map(); // referralId -> tickets

// Stripe Checkout (test) for $19 product
app.post('/create-checkout-session', async (req, res) => {
  try {
    const amountUsd = Number(process.env.PRICE_AMOUNT_USD || 19);
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [{
        price_data: {
          currency: 'usd',
          product_data: { name: "Founders’ Lifetime Access" },
          unit_amount: amountUsd * 100
        },
        quantity: 1
      }],
      success_url: `${FRONTEND_URL}/profile?status=success`,
      cancel_url: `${FRONTEND_URL}/`,
    });
    res.json({ url: session.url });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'stripe_session_failed' });
  }
});

// Contest upload
const storage = multer.diskStorage({
  destination: function (req, file, cb) { cb(null, uploadDir); },
  filename: function (req, file, cb) {
    const safe = `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9_.-]/g,'_')}`;
    cb(null, safe);
  }
});
const upload = multer({ storage });

app.post('/contest/entry', upload.single('video'), (req, res) => {
  try {
    const username = req.body.username || 'Anonymous';
    if (!req.file) return res.status(400).json({ ok:false, error:'no_file' });
    const entry = {
      id: Math.random().toString(36).slice(2,10),
      username,
      videoUrl: `${req.protocol}://${req.get('host')}/uploads/${req.file.filename}`,
      votes: Math.floor(Math.random()*100), // demo data
      rating: Math.round((3 + Math.random()*2) * 10) / 10, // 3.0 - 5.0
      createdAt: new Date().toISOString()
    };
    entries.unshift(entry);
    res.json({ ok:true, entry });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok:false });
  }
});

app.get('/contest/leaderboard', (req, res) => {
  const sort = req.query.sort || 'recent';
  const sorted = [...entries];
  if (sort === 'votes') sorted.sort((a,b)=> b.votes - a.votes);
  else if (sort === 'rating') sorted.sort((a,b)=> b.rating - a.rating);
  else sorted.sort((a,b)=> new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ entries: sorted });
});

// Referral / raffle
app.post('/raffle-entry', (req, res) => {
  const { referralId } = req.body || {};
  if (!referralId) return res.status(400).json({ error:'missing_referralId' });
  const current = raffle.get(referralId) || 0;
  const next = current + 1;
  raffle.set(referralId, next);
  res.json({ referralId, tickets: next });
});

app.get('/', (req,res)=> res.json({ ok:true, service:'languagekonnect-backend' }));

app.listen(PORT, () => {
  console.log('Server listening on', PORT);
});
