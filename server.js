import express from 'express';
import cors from 'cors';
import { google } from 'googleapis';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3001;
// Where the browser lands after a successful (or failed) OAuth round trip —
// the Vite dev server's default port.
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';

const {
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  GOOGLE_REDIRECT_URI
} = process.env;

if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REDIRECT_URI) {
  console.warn('⚠️  Missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REDIRECT_URI in .env — the OAuth routes will fail until these are set.');
}

const oauth2Client = new google.auth.OAuth2(
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  GOOGLE_REDIRECT_URI
);

// Personal, single-user utility tool — tokens are held in memory only,
// never sent to the browser, and never persisted to disk/a database. This
// is intentionally simple (no sessions, no multi-user support): restarting
// the server means reconnecting Gmail again.
let storedTokens = null;

// Keeps storedTokens current if Google silently rotates the access token
// (and occasionally the refresh token) during automatic refreshes.
oauth2Client.on('tokens', (tokens) => {
  storedTokens = { ...(storedTokens || {}), ...tokens };
});

const isConnected = () => Boolean(storedTokens?.refresh_token || storedTokens?.access_token);

// Step 1 of the OAuth flow: send the browser to Google's consent screen.
// gmail.readonly only — this tool never needs to send or delete anything.
app.get('/auth/google', (req, res) => {
  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline', // required to receive a refresh_token
    prompt: 'consent', // forces a refresh_token on every connect, not just the first time
    scope: ['https://www.googleapis.com/auth/gmail.readonly']
  });
  res.redirect(authUrl);
});

// Step 2: Google redirects back here with a one-time authorization code.
// Must exactly match the redirect URI registered in Google Cloud Console.
app.get('/auth/google/callback', async (req, res) => {
  const { code, error } = req.query;

  if (error) {
    console.error('Google OAuth consent error:', error);
    return res.redirect(`${FRONTEND_URL}/?gmail_error=${encodeURIComponent(String(error))}`);
  }
  if (!code || typeof code !== 'string') {
    return res.redirect(`${FRONTEND_URL}/?gmail_error=missing_code`);
  }

  try {
    const { tokens } = await oauth2Client.getToken(code);
    storedTokens = tokens;
    oauth2Client.setCredentials(tokens);
    return res.redirect(`${FRONTEND_URL}/?connected=true`);
  } catch (err) {
    console.error('Failed to exchange authorization code for tokens:', err);
    return res.redirect(`${FRONTEND_URL}/?gmail_error=token_exchange_failed`);
  }
});

// Lets the frontend check connection state without triggering a Gmail
// fetch (and without ever seeing the tokens themselves).
app.get('/api/status', (req, res) => {
  res.json({ connected: isConnected() });
});

// Pulls one header's value out of a Gmail message resource's header list.
const getHeader = (headers, name) => {
  const match = (headers || []).find((h) => h.name?.toLowerCase() === name.toLowerCase());
  return match?.value || '';
};

// Last 20 messages: sender, subject, preview snippet, date.
app.get('/api/emails', async (req, res) => {
  if (!isConnected()) {
    return res.status(401).json({ error: 'Not connected to Gmail yet. Visit /auth/google first.' });
  }

  oauth2Client.setCredentials(storedTokens);
  const gmail = google.gmail({ version: 'v1', auth: oauth2Client });

  try {
    const listResponse = await gmail.users.messages.list({
      userId: 'me',
      maxResults: 20
    });

    const messageRefs = listResponse.data.messages || [];

    const emails = await Promise.all(
      messageRefs.map(async ({ id }) => {
        const { data } = await gmail.users.messages.get({
          userId: 'me',
          id,
          format: 'metadata',
          metadataHeaders: ['From', 'Subject', 'Date']
        });

        return {
          id: data.id,
          from: getHeader(data.payload?.headers, 'From'),
          subject: getHeader(data.payload?.headers, 'Subject') || '(no subject)',
          snippet: data.snippet || '',
          date: getHeader(data.payload?.headers, 'Date')
        };
      })
    );

    return res.json({ emails });
  } catch (err) {
    console.error('Gmail API error:', err);
    // A 401 here usually means the stored token was revoked/expired beyond
    // refresh — clear it so the frontend correctly falls back to "Connect
    // Gmail" instead of retrying the same dead token forever.
    if (err.code === 401 || err.response?.status === 401) {
      storedTokens = null;
      return res.status(401).json({ error: 'Gmail connection expired. Please reconnect.' });
    }
    return res.status(500).json({ error: 'Failed to fetch emails from Gmail.' });
  }
});

app.listen(PORT, () => console.log(`📧 Gmail Viewer backend running on http://localhost:${PORT}`));
