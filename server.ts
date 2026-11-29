import express from 'express';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import crypto from 'crypto';

dotenv.config();

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // In-memory short-lived OAuth state store for CSRF protection
  const oauthStates = new Map<string, number>();
  const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

  const pruneExpiredStates = () => {
    const now = Date.now();
    for (const [key, expiresAt] of oauthStates.entries()) {
      if (expiresAt <= now) oauthStates.delete(key);
    }
  };

  // OAuth endpoints
  app.get('/api/auth/url', (req, res) => {
    const clientId = process.env.GOOGLE_CLIENT_ID || '';
    if (!clientId) {
      return res.status(503).json({ error: '伺服器尚未設定 GOOGLE_CLIENT_ID 環境變數。' });
    }

    pruneExpiredStates();
    const state = crypto.randomBytes(24).toString('hex');
    oauthStates.set(state, Date.now() + OAUTH_STATE_TTL_MS);

    const appUrl = process.env.APP_URL || `http://localhost:${PORT}`;
    const redirectUri = `${appUrl}/auth/callback`;

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'email profile',
      access_type: 'online',
      prompt: 'select_account',
      state,
    });

    const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
    res.json({ url: authUrl });
  });

  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    const { code, error, state } = req.query;
    const appUrl = process.env.APP_URL || `http://localhost:${PORT}`;
    const clientOrigin = new URL(appUrl).origin;

    const sendPopupError = (msg: string) => {
      const safeErr = JSON.stringify(msg);
      const safeOrigin = JSON.stringify(clientOrigin);
      return res.send(`
        <!DOCTYPE html>
        <html><body><script>
          if (window.opener) {
            window.opener.postMessage({ type: 'OAUTH_AUTH_ERROR', error: ${safeErr} }, ${safeOrigin});
            window.close();
          }
        </script></body></html>
      `);
    };

    if (error) {
      return sendPopupError(String(error));
    }

    pruneExpiredStates();
    const stateStr = typeof state === 'string' ? state : '';
    if (!stateStr || !oauthStates.has(stateStr)) {
      return sendPopupError('登入狀態驗證失敗或已逾時，請重新登入。');
    }
    oauthStates.delete(stateStr);

    if (!code || typeof code !== 'string') {
      return res.status(400).send('No code provided');
    }

    const clientId = process.env.GOOGLE_CLIENT_ID || '';
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET || '';
    if (!clientId || !clientSecret) {
      return sendPopupError('伺服器尚未完成 OAuth 環境變數設定。');
    }

    try {
      const redirectUri = `${appUrl}/auth/callback`;

      // Exchange code for token
      const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          grant_type: 'authorization_code',
          redirect_uri: redirectUri,
        }),
      });

      const tokenData = await tokenResponse.json();

      if (!tokenResponse.ok) {
        throw new Error(tokenData.error_description || 'Failed to get token');
      }

      // Get user info
      const userResponse = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
        },
      });

      const userData = await userResponse.json();

      if (!userResponse.ok) {
        throw new Error(userData.error?.message || 'Failed to get user info');
      }

      // Send success message securely to parent window with strict origin
      const safeUser = JSON.stringify(userData);
      const safeOrigin = JSON.stringify(clientOrigin);
      res.send(`
        <!DOCTYPE html>
        <html>
          <body>
            <script>
              if (window.opener) {
                window.opener.postMessage({ 
                  type: 'OAUTH_AUTH_SUCCESS', 
                  user: ${safeUser} 
                }, ${safeOrigin});
                window.close();
              } else {
                window.location.href = '/';
              }
            </script>
            <p>登入成功，此視窗將自動關閉。</p>
          </body>
        </html>
      `);
    } catch (err: any) {
      console.error('OAuth callback error:', err?.message || 'Authentication error');
      return sendPopupError(err?.message || 'Authentication error');
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static('dist'));
    app.get('*', (req, res) => {
      res.sendFile('dist/index.html', { root: '.' });
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
