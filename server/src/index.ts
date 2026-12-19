import express from 'express';
import http from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
import rateLimit from 'express-rate-limit';
import { connectDB } from './config/db';
import { initSocket } from './sockets/socket';
import authRoutes from './routes/auth.routes';
import menuRoutes from './routes/menu.routes';
import tableRoutes from './routes/table.routes';
import publicRoutes from './routes/public.routes';
import orderRoutes from './routes/order.routes';
import billRoutes from './routes/bill.routes';
import settingsRoutes from './routes/settings.routes';

dotenv.config();

const allowedOrigins = (
  process.env.CLIENT_URL || 'http://localhost:3000,http://10.162.55.176:3000'
)
  .split(',')
  .map((url) => url.trim().replace(/^["']|["']$/g, '').replace(/\/$/, ''))
  .filter(Boolean);

console.log('CORS allowedOrigins:', allowedOrigins);

const app = express();
const server = http.createServer(app);

// Render reverse proxy ke peeche real client IP read karne ke liye
app.set('trust proxy', 1);

initSocket(server, allowedOrigins);

app.use(
  cors({
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  })
);
app.use(express.json());

// Auth rate limiters (CORS ke baad rakhne se 429 response par bhi CORS header milega)
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 10, // per IP max 10 POST attempts
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.method !== 'POST',
  message: {
    message: 'Too many login attempts. Please try again after 15 minutes.',
  },
});

const forgotPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 5, // per IP max 5 reset email requests
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.method !== 'POST',
  message: {
    message: 'Too many reset requests. Please try again after 15 minutes.',
  },
});

app.get('/', (_req, res) => {
  res.send('Restaurant SaaS Backend Server is Live!');
});

app.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'OK',
    message: 'Restaurant SaaS API is running',
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth/login', loginLimiter);
app.use('/api/auth/forgot-password', forgotPasswordLimiter);
app.use('/api/auth', authRoutes);
app.use('/api/menu', menuRoutes);
app.use('/api/tables', tableRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/bills', billRoutes);
app.use('/api/settings', settingsRoutes);

const PORT = Number(process.env.PORT) || 5000;

connectDB().then(() => {
  server.listen(PORT, '0.0.0.0', () => {
    console.log('Server + Socket.io running on:');
    console.log(`  Local:   http://localhost:${PORT}`);
    console.log(`  Network: http://10.162.55.176:${PORT}`);
  });
});