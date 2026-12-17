import express from 'express';
import http from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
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
  .map((url) => url.trim())
  .filter(Boolean);

const app = express();
const server = http.createServer(app);

initSocket(server, allowedOrigins);

app.use(
  cors({
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  })
);
app.use(express.json());

app.get('/', (_req, res) => {
  res.send('Restaurant SaaS Backend Server is Live!');
});

app.get('/health', (_req, res) => {
  res.json({ status: 'OK', message: 'Restaurant SaaS API is running' });
});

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