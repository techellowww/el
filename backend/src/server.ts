import express from 'express';
import http from 'http';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import crypto from 'crypto';
import { prisma } from './lib/prisma';
import { initChatSocketServer, broadcastChatMessage } from './chat/socketServer';
import { initBackgroundScheduler } from './lib/cronScheduler';
import { resolveJwtSecret } from './lib/jwtSecret';

dotenv.config();

const app = express();
const CHAT_PORT = process.env.CHAT_SERVER_PORT || process.env.PORT || 5001;
const CLIENT_URL = process.env.CLIENT_URL || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

const allowedOrigins = [
  CLIENT_URL,
  process.env.NEXT_PUBLIC_APP_URL,
  ...(process.env.CORS_ORIGINS || '').split(',').map((o) => o.trim()),
].filter(Boolean) as string[];
const isProduction = process.env.NODE_ENV === 'production';

/** Same derivation as the Next.js app's getInternalApiSecret(). */
function getInternalApiSecret(): string | null {
  const explicit = process.env.INTERNAL_API_SECRET || process.env.CRON_SECRET;
  if (explicit && explicit.trim()) return explicit.trim();
  const jwtSecret = resolveJwtSecret();
  if (!jwtSecret) return null;
  return crypto.createHmac('sha256', jwtSecret).update('el-internal-api-v1').digest('hex');
}

function isInternalRequest(req: express.Request): boolean {
  const expected = getInternalApiSecret();
  if (!expected) return false;
  const header = req.get('x-internal-secret') || '';
  const auth = req.get('authorization') || '';
  const given = header || (auth.startsWith('Bearer ') ? auth.slice(7).trim() : '');
  if (!given) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

app.use(
  cors({
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      if (!origin) return callback(null, true);
      try {
        const url = new URL(origin);
        if (
          allowedOrigins.includes(origin) ||
          (!isProduction && (url.hostname === 'localhost' || url.hostname === '127.0.0.1'))
        ) {
          return callback(null, true);
        }
      } catch {}
      // Not allowed: answer without CORS headers (the browser blocks it) instead of a 500 error
      return callback(null, false);
    },
    credentials: true,
  })
);

app.use(cookieParser());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ limit: '1mb', extended: true }));

// Internal broadcast endpoint (called by the Next.js app only, authenticated with the internal API secret)
app.post('/api/internal/chat/broadcast', (req: express.Request, res: express.Response) => {
  try {
    if (!isInternalRequest(req)) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    const { accountId, conversationId, message, event } = req.body || {};
    if (!accountId || !conversationId || !message) {
      return res.status(400).json({ error: 'Missing accountId, conversationId, or message' });
    }
    const allowedEvents = ['new_message', 'message_updated', 'message_deleted'];
    const sent = broadcastChatMessage(
      accountId,
      conversationId,
      message,
      allowedEvents.includes(event) ? event : 'new_message'
    );
    res.json({ success: sent });
  } catch (err: any) {
    res.status(500).json({ error: 'Broadcast failed' });
  }
});

// Health Check Endpoint
app.get('/health', async (req: express.Request, res: express.Response) => {
  try {
    // Quick DB ping
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      status: 'ok',
      service: 'EL App Real-time Socket.IO Chat & Background Scheduler',
      port: Number(CHAT_PORT),
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
      database: 'connected',
    });
  } catch (dbErr: any) {
    res.status(500).json({
      status: 'error',
      service: 'EL App Real-time Socket.IO Chat & Background Scheduler',
      error: 'Database connection failed',
    });
  }
});

const httpServer = http.createServer(app);

// Initialize Dedicated Socket.io Real-time Chat Server
initChatSocketServer(httpServer);

// Initialize Background Worker & Scheduler
initBackgroundScheduler();

httpServer.listen(CHAT_PORT, () => {
  console.log(`🚀 EL App Real-time Chat Server running on http://localhost:${CHAT_PORT}`);
  console.log(`💬 Socket.IO chat endpoint listening on port ${CHAT_PORT}`);
  console.log(`⏰ Background scheduler active for office cutoff, screenshots, and automated email reports.`);
});

export default httpServer;
