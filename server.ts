import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { createServer as createViteServer } from 'vite';

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

type PlanCycle = 'weekly' | 'monthly' | 'annual';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const PORT = Number(process.env.PORT) || 3000;

function loadFirebaseConfig(): FirebaseAppletConfig {
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf8');
  return JSON.parse(raw) as FirebaseAppletConfig;
}

const firebaseConfig = loadFirebaseConfig();
if (
  !firebaseConfig.projectId ||
  firebaseConfig.projectId === 'remixed-project-id' ||
  firebaseConfig.firestoreDatabaseId === 'remixed-firestore-database-id'
) {
  throw new Error('Firebase is not provisioned. Valid firebase-applet-config.json is required.');
}

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });

const adminAuth = getAuth(adminApp);
const adminDb =
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? getFirestore(adminApp, firebaseConfig.firestoreDatabaseId)
    : getFirestore(adminApp);

function getWhopConfig() {
  const apiKey = (process.env.WHOP_API_KEY || '').trim();
  const webhookSecret = (process.env.WHOP_WEBHOOK_SECRET || '').trim();
  const accountId = (process.env.WHOP_ACCOUNT_ID || 'biz_aprdeWzyNfV4CA').trim();
  const plans: Record<PlanCycle, string> = {
    weekly: (process.env.WHOP_PLAN_WEEKLY_ID || 'plan_ptC579J5X3eh4').trim(),
    monthly: (process.env.WHOP_PLAN_MONTHLY_ID || 'plan_0si4b7bcEAHiI').trim(),
    annual: (process.env.WHOP_PLAN_ANNUAL_ID || 'plan_eQuubSwyIVJxX').trim(),
  };
  const allowedPlanIds = Object.values(plans).filter(Boolean);
  return { apiKey, webhookSecret, accountId, plans, allowedPlanIds };
}

function resolveBaseUrl(req: Request): string {
  const envAppUrl = (process.env.APP_URL || '').trim();
  if (envAppUrl && envAppUrl !== 'MY_APP_URL') {
    try {
      const parsed = new URL(envAppUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Fallback to request host below
    }
  }
  const host = req.get('host');
  const proto = req.protocol === 'https' || req.get('x-forwarded-proto') === 'https' ? 'https' : 'http';
  return host ? `${proto}://${host}` : `http://localhost:${PORT}`;
}

function verifyWhopSignature(
  rawBody: string,
  headers: Request['headers'],
  webhookSecret: string
): boolean {
  const webhookId = headers['webhook-id'];
  const webhookTimestamp = headers['webhook-timestamp'];
  const webhookSignature = headers['webhook-signature'];

  if (
    typeof webhookId !== 'string' ||
    typeof webhookTimestamp !== 'string' ||
    typeof webhookSignature !== 'string'
  ) {
    return false;
  }

  const tsSeconds = Number(webhookTimestamp);
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(tsSeconds) || Math.abs(nowSeconds - tsSeconds) > 300) {
    return false;
  }

  const signedContent = `${webhookId}.${webhookTimestamp}.${rawBody}`;
  const expectedSig = crypto
    .createHmac('sha256', webhookSecret)
    .update(signedContent)
    .digest('base64');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');

  const signatures = webhookSignature.split(' ');
  return signatures.some((entry) => {
    const parts = entry.split(',');
    if (parts.length !== 2 || parts[0] !== 'v1' || !parts[1]) {
      return false;
    }
    const candidateBuf = Buffer.from(parts[1], 'utf8');
    if (candidateBuf.length !== expectedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(expectedBuf, candidateBuf);
  });
}

async function requireVerifiedUser(req: Request, res: Response): Promise<DecodedIdToken | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Authorization Bearer token.' });
    return null;
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Empty Firebase ID token.' });
    return null;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    if (!decoded.email_verified || !VALID_ID_RE.test(decoded.uid)) {
      res.status(403).json({ error: 'Verified member account required.' });
      return null;
    }
    return decoded;
  } catch {
    res.status(401).json({ error: 'Invalid or expired sign-in session.' });
    return null;
  }
}

async function setUserPremierePlan(
  uid: string,
  nextPlan: 'free' | 'premiere',
  fallbackUser?: { email?: string; displayName?: string }
): Promise<void> {
  const userRef = adminDb.collection('users').doc(uid);
  const snap = await userRef.get();
  if (snap.exists) {
    await userRef.update({
      plan: nextPlan,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return;
  }

  const authUser = await adminAuth.getUser(uid);
  const email = (authUser.email || fallbackUser?.email || '').slice(0, 254);
  if (!email) return;
  const displayName = (
    authUser.displayName ||
    fallbackUser?.displayName ||
    email.split('@')[0] ||
    'Member'
  ).slice(0, 80);

  await userRef.set({
    uid,
    displayName,
    email,
    role: 'member',
    plan: nextPlan,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Whop Webhook MUST receive the raw body before express.json() parses it
  app.post(
    '/api/whop/webhook',
    express.raw({ type: 'application/json', limit: '256kb' }),
    async (req: Request, res: Response) => {
      const { webhookSecret, allowedPlanIds } = getWhopConfig();
      if (!webhookSecret) {
        res.status(503).json({ error: 'Whop webhook secret is not configured.' });
        return;
      }

      if (!Buffer.isBuffer(req.body)) {
        res.status(400).json({ error: 'Raw webhook body required.' });
        return;
      }

      const rawBody = req.body.toString('utf8');
      if (!verifyWhopSignature(rawBody, req.headers, webhookSecret)) {
        res.status(401).json({ error: 'Invalid webhook signature.' });
        return;
      }

      let payload: {
        type?: string;
        data?: {
          id?: string;
          status?: string;
          plan_id?: string;
          plan?: { id?: string };
          metadata?: Record<string, unknown>;
          member?: { email?: string };
          user?: { email?: string };
        };
      };
      try {
        payload = JSON.parse(rawBody);
      } catch {
        res.status(400).json({ error: 'Malformed JSON payload.' });
        return;
      }

      const eventType = payload.type;
      if (eventType !== 'membership.went_valid' && eventType !== 'membership.went_invalid') {
        res.status(200).json({ received: true, ignored: eventType ?? 'unknown' });
        return;
      }

      const membership = payload.data;
      if (!membership) {
        res.status(400).json({ error: 'Missing membership data.' });
        return;
      }

      const planId = String(membership.plan?.id || membership.plan_id || '').trim();
      if (allowedPlanIds.length > 0 && (!planId || !allowedPlanIds.includes(planId))) {
        res.status(200).json({ received: true, ignored: 'unrelated_plan' });
        return;
      }

      const rawUid = membership.metadata?.firebaseUid;
      let targetUid = typeof rawUid === 'string' && VALID_ID_RE.test(rawUid) ? rawUid : null;
      let resolvedEmail: string | undefined;

      if (!targetUid) {
        const candidateEmail = (membership.member?.email || membership.user?.email || '').trim();
        if (candidateEmail) {
          try {
            const authUser = await adminAuth.getUserByEmail(candidateEmail);
            if (authUser.emailVerified && VALID_ID_RE.test(authUser.uid)) {
              targetUid = authUser.uid;
              resolvedEmail = authUser.email;
            }
          } catch {
            // No matching verified Firebase user
          }
        }
      }

      if (!targetUid) {
        res.status(200).json({ received: true, ignored: 'user_not_matched' });
        return;
      }

      const nextPlan = eventType === 'membership.went_valid' ? 'premiere' : 'free';
      try {
        await setUserPremierePlan(targetUid, nextPlan, { email: resolvedEmail });
        if (typeof membership.id === 'string' && VALID_ID_RE.test(membership.id)) {
          await adminDb
            .collection('whop_memberships')
            .doc(membership.id)
            .set(
              {
                membershipId: membership.id,
                firebaseUid: targetUid,
                planId,
                status: String(membership.status || (nextPlan === 'premiere' ? 'active' : 'expired')),
                eventType,
                updatedAt: FieldValue.serverTimestamp(),
              },
              { merge: true }
            );
        }
        res.status(200).json({ received: true, plan: nextPlan });
      } catch (error) {
        console.error('Webhook Firestore update failed:', error);
        res.status(500).json({ error: 'Failed to update user membership state.' });
      }
    }
  );

  app.use(express.json({ limit: '64kb' }));

  app.get('/api/whop/status', (_req: Request, res: Response) => {
    const { apiKey, accountId, plans } = getWhopConfig();
    const configuredPlans = {
      weekly: Boolean(plans.weekly),
      monthly: Boolean(plans.monthly),
      annual: Boolean(plans.annual),
    };
    const checkoutConfigured = Boolean(
      apiKey && accountId && (configuredPlans.weekly || configuredPlans.monthly || configuredPlans.annual)
    );
    res.json({ checkoutConfigured, configuredPlans });
  });

  app.post('/api/whop/checkout', async (req: Request, res: Response) => {
    const decoded = await requireVerifiedUser(req, res);
    if (!decoded) return;

    const cycle = req.body?.cycle;
    if (cycle !== 'weekly' && cycle !== 'monthly' && cycle !== 'annual') {
      res.status(400).json({ error: 'Invalid billing cycle requested.' });
      return;
    }

    const { apiKey, accountId, plans } = getWhopConfig();
    const variantId = plans[cycle as PlanCycle];
    if (!apiKey || !accountId || !variantId) {
      res.status(503).json({
        error: `Whop checkout for the ${cycle} plan is not configured yet. Add WHOP_API_KEY, WHOP_ACCOUNT_ID, and WHOP_PLAN_${cycle.toUpperCase()}_ID in Secrets.`,
      });
      return;
    }

    const redirectUrl = `${resolveBaseUrl(req)}/?view=premiere&whop_return=1`;
    try {
      const whopResp = await fetch('https://api.whop.com/api/v1/checkout_configurations', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          account_id: accountId,
          variant_id: variantId,
          mode: 'payment',
          redirect_url: redirectUrl,
          metadata: {
            firebaseUid: decoded.uid,
            planCycle: cycle,
          },
        }),
      });

      const data = (await whopResp.json().catch(() => null)) as {
        purchase_url?: unknown;
        error?: { message?: string };
        message?: string;
      } | null;

      if (!whopResp.ok || !data || typeof data.purchase_url !== 'string') {
        const msg = data?.error?.message || data?.message || 'Unable to create Whop checkout session.';
        res.status(502).json({ error: msg });
        return;
      }

      const checkoutParsed = new URL(data.purchase_url);
      if (checkoutParsed.protocol !== 'https:') {
        res.status(502).json({ error: 'Invalid checkout URL returned by Whop.' });
        return;
      }

      res.json({ checkoutUrl: checkoutParsed.toString() });
    } catch (error) {
      console.error('Whop checkout creation failed:', error);
      res.status(502).json({ error: 'Failed to connect to Whop checkout API.' });
    }
  });

  app.post('/api/whop/sync', async (req: Request, res: Response) => {
    const decoded = await requireVerifiedUser(req, res);
    if (!decoded) return;

    const { apiKey, accountId, allowedPlanIds } = getWhopConfig();
    if (!apiKey || !accountId) {
      res.status(503).json({ error: 'Whop API credentials are not configured on the server.' });
      return;
    }

    try {
      const url = new URL('https://api.whop.com/api/v1/memberships');
      url.searchParams.set('account_id', accountId);
      url.searchParams.append('statuses[]', 'active');
      url.searchParams.append('statuses[]', 'trialing');
      url.searchParams.set('first', '100');

      const whopResp = await fetch(url.toString(), {
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
      });

      const payload = (await whopResp.json().catch(() => null)) as {
        data?: Array<{
          id?: string;
          status?: string;
          plan_id?: string;
          plan?: { id?: string };
          metadata?: Record<string, unknown>;
          member?: { email?: string };
          user?: { email?: string };
        }>;
      } | null;

      if (!whopResp.ok || !payload || !Array.isArray(payload.data)) {
        res.status(502).json({ error: 'Could not verify Whop membership status.' });
        return;
      }

      const verifiedEmail = (decoded.email || '').toLowerCase();
      const activeMembership = payload.data.find((m) => {
        if (m.status !== 'active' && m.status !== 'trialing') return false;
        const planId = String(m.plan?.id || m.plan_id || '').trim();
        if (allowedPlanIds.length > 0 && (!planId || !allowedPlanIds.includes(planId))) {
          return false;
        }
        const metaUid = typeof m.metadata?.firebaseUid === 'string' ? m.metadata.firebaseUid : '';
        if (metaUid && metaUid === decoded.uid) return true;
        const memberEmail = (m.member?.email || m.user?.email || '').trim().toLowerCase();
        return Boolean(verifiedEmail && memberEmail && memberEmail === verifiedEmail);
      });

      if (!activeMembership) {
        res.json({ active: false, plan: 'free' });
        return;
      }

      await setUserPremierePlan(decoded.uid, 'premiere', { email: decoded.email });
      res.json({ active: true, plan: 'premiere' });
    } catch (error) {
      console.error('Whop sync failed:', error);
      res.status(500).json({ error: 'Failed to verify Whop membership.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MovieVault server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
