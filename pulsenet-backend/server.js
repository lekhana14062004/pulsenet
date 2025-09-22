require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const csv = require('csv-parser');

const app = express();
app.use(cors());
app.use(bodyParser.json());

const JWT_SECRET = process.env.JWT_SECRET || 'secret123';
const REFRESH_SECRET = process.env.REFRESH_SECRET || 'refreshsecret123';
const TOKEN_EXPIRE = '15m';
const REFRESH_EXPIRE = '7d';

const PORT = 5000;

// ----- LOAD DONORS FROM CSV -----
let donors = [];

function loadDonorsFromCSV(filepath) {
  return new Promise((resolve, reject) => {
    const donorsArr = [];
    fs.createReadStream(filepath)
      .pipe(csv())
      .on('data', (row) => {
        donorsArr.push({
          donor_id: Number(row.donor_id),
          full_name: row.full_name,
          blood_group: row.blood_group,
          latitude: Number(row.latitude),
          longitude: Number(row.longitude),
          available: row.available === 'true',
          response_score: Number(row.response_score),
          phone: row.phone,
          area: row.area,
          created_at: row.created_at,
        });
      })
      .on('end', () => {
        console.log(`Loaded ${donorsArr.length} donors from CSV.`);
        resolve(donorsArr);
      })
      .on('error', (err) => {
        reject(err);
      });
  });
}

// ----- AUTHENTICATION STORAGE -----
const users = [];
const refreshTokens = [];

// ----- UTILITY: HAVERSINE DISTANCE -----
function haversineDist(lat1, lon1, lat2, lon2) {
  const toRad = x => (x * Math.PI) / 180;
  const R = 6371; // Earth radius km
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// ----- MATCHING WITH HEURISTIC SCORING -----
function matchDonors(donorsList, request) {
  return donorsList
    .map(donor => {
      if (!donor.available) return null;

      const bloodMatch = donor.blood_group === request.blood_group_needed ? 1 : 0;
      if (!bloodMatch) return null;

      const distToRecipient = haversineDist(donor.latitude, donor.longitude, request.latitude, request.longitude);

      const others = donorsList.filter(d => d !== donor);
      const avgDistToOthers = others.length > 0
        ? others.reduce((sum, d) => sum + haversineDist(d.latitude, d.longitude, donor.latitude, donor.longitude), 0) / others.length
        : 0;

      const score = 5 * bloodMatch - 0.5 * distToRecipient - 0.3 * avgDistToOthers + 2 * (donor.available ? 1 : 0);

      return { ...donor, score, distance_km: distToRecipient.toFixed(2) };
    })
    .filter(Boolean)
    .filter(donor => donor.distance_km <= (request.urgency_level === 'high' ? 2 : 20))
    .sort((a, b) => b.score - a.score);
}

// ----- TOKEN HELPERS -----
function generateAccessToken(user) {
  return jwt.sign({ email: user.email, user_type: user.user_type }, JWT_SECRET, { expiresIn: TOKEN_EXPIRE });
}
function generateRefreshToken(user) {
  return jwt.sign({ email: user.email, user_type: user.user_type }, REFRESH_SECRET, { expiresIn: REFRESH_EXPIRE });
}
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  if (!authHeader) return res.status(401).json({ msg: 'Missing auth header' });
  const token = authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ msg: 'Missing token' });
  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(401).json({ msg: 'Invalid or expired token' });
    req.user = user;
    next();
  });
}

// ----- ROUTES -----

// Signup
app.post('/api/auth/signup', async (req, res) => {
  const { email, password, user_type } = req.body;
  if (!email || !password || !user_type) return res.status(400).json({ msg: 'Missing fields' });
  if (users.find(u => u.email === email)) return res.status(400).json({ msg: 'User already exists' });
  const passwordHash = await bcrypt.hash(password, 10);
  users.push({ email, passwordHash, user_type });
  res.json({ msg: 'Signup successful' });
});

// Login
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  const user = users.find(u => u.email === email);
  if (!user) return res.status(401).json({ msg: 'Invalid credentials' });
  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) return res.status(401).json({ msg: 'Invalid credentials' });
  const access_token = generateAccessToken(user);
  const refresh_token = generateRefreshToken(user);
  refreshTokens.push(refresh_token);
  res.json({ access_token, refresh_token });
});

// Refresh token
app.post('/api/auth/refresh', (req, res) => {
  const authHeader = req.headers['authorization'];
  if (!authHeader) return res.status(401).json({ msg: 'Missing auth header' });
  const refreshToken = authHeader.split(' ')[1];
  if (!refreshToken || !refreshTokens.includes(refreshToken)) return res.status(401).json({ msg: 'Invalid refresh token' });
  jwt.verify(refreshToken, REFRESH_SECRET, (err, user) => {
    if (err) return res.status(401).json({ msg: 'Invalid or expired refresh token' });
    const newAccessToken = generateAccessToken(user);
    res.json({ access_token: newAccessToken });
  });
});

// Create donor profile
app.post('/api/data/donor/profile', authenticateToken, (req, res) => {
  if (req.user.user_type !== 'donor') return res.status(403).json({ msg: 'Unauthorized' });
  const { full_name, blood_group, phone, city, latitude, longitude, available } = req.body;
  if (!full_name || !blood_group || !phone || !city || latitude == null || longitude == null) {
    return res.status(400).json({ msg: 'Missing donor profile fields' });
  }
  const existingIndex = donors.findIndex(d => d.phone === phone);
  if (existingIndex !== -1) donors.splice(existingIndex, 1);
  donors.push({ full_name, blood_group, phone, city, latitude, longitude, available: !!available });
  res.json({ msg: 'Donor profile saved successfully' });
});

// Submit recipient request with matching
app.post('/api/data/recipient/request', authenticateToken, (req, res) => {
  if (req.user.user_type !== 'recipient') return res.status(403).json({ msg: 'Unauthorized' });
  const { blood_group_needed, hospital_name, city, latitude, longitude, urgency_level } = req.body;
  if (!blood_group_needed || !hospital_name || !city || latitude == null || longitude == null || !urgency_level) {
    return res.status(400).json({ msg: 'Missing recipient request fields' });
  }
  const request = { blood_group_needed, hospital_name, city, latitude, longitude, urgency_level };

  const matched = matchDonors(donors, request);

  res.json({ msg: 'Recipient request submitted successfully', matchedDonors: matched });
});

(async () => {
  // Load donors first before starting server
  try {
    donors = await loadDonorsFromCSV('./data_generation/expanded_synthetic_donors_50k_with_rh.csv');
    app.listen(PORT, () => {
      console.log(`Backend running on port ${PORT}`);
    });
  } catch (err) {
    console.error("Failed to load donors CSV:", err);
  }
})();
