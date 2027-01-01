import type { Request, Response } from 'express';

const GITHUB_OWNER = 'skhs4923';
const GITHUB_REPO_ANDROID = 'music-stream-pro';
const GITHUB_REPO_WEB = 'music-stream-pro-web';

const RATE_WINDOW_MS = 60_000;
const MAX_REPORTS_PER_IP_PER_WINDOW = 6;
const ipHits = new Map<string, number[]>();

const SECRET_SCRUB_PATTERNS: Array<[RegExp, string]> = [
  [/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_API_KEY]'],
  [/(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{15,}/g, '[REDACTED_TOKEN]'],
  [/github_pat_[A-Za-z0-9_]{15,}/g, '[REDACTED_TOKEN]'],
  [/Bearer\s+[A-Za-z0-9\-_.~+/=]+/gi, 'Bearer [REDACTED]'],
  [/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[REDACTED_EMAIL]'],
  [/(https?:\/\/[^\s]*googlevideo\.com\/videoplayback)\?[^\s"']+/gi, '$1?[REDACTED_QUERY]'],
  [/(FIREBASE_API_KEY|GITHUB_ISSUE_TOKEN|GEMINI_API_KEY)\s*[:=]\s*[^\s,"']+/gi, '$1=[REDACTED]'],
];

function sanitizeText(input: unknown, maxLen: number): string {
  const raw = typeof input === 'string' ? input : '';
  let clean = raw;
  for (const [rx, replacement] of SECRET_SCRUB_PATTERNS) {
    clean = clean.replace(rx, replacement);
  }
  return clean.slice(0, maxLen).trim();
}

function sanitizeFingerprint(input: unknown): string {
  const raw = typeof input === 'string' ? input : 'unknown';
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || 'unknown';
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const prev = ipHits.get(ip) ?? [];
  const recent = prev.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= MAX_REPORTS_PER_IP_PER_WINDOW) {
    ipHits.set(ip, recent);
    return true;
  }
  recent.push(now);
  ipHits.set(ip, recent);
  if (ipHits.size > 500) {
    const firstKey = ipHits.keys().next().value;
    if (firstKey) ipHits.delete(firstKey);
  }
  return false;
}

/**
 * Receives sanitized crash / error diagnostics from Music Stream Pro (Android or Web)
 * and files or updates a deduplicated GitHub Issue using server-side GITHUB_ISSUE_TOKEN.
 *
 * Security: GITHUB_ISSUE_TOKEN (fine-grained PAT with Issues: Write only) lives ONLY in
 * Vercel server environment variables and is never bundled into the APK or browser JS.
 */
export async function handleBugReportRequest(req: Request, res: Response): Promise<void> {
  const token = process.env.GITHUB_ISSUE_TOKEN?.trim();
  if (!token) {
    res.status(503).json({
      ok: false,
      configured: false,
      error: 'Auto bug reporting proxy is not configured yet (set GITHUB_ISSUE_TOKEN in Vercel env).',
    });
    return;
  }

  const clientIp =
    (typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
      : undefined) ||
    req.socket?.remoteAddress ||
    'unknown';

  if (isRateLimited(clientIp)) {
    res.status(429).json({ ok: false, error: 'Too many bug reports. Please wait a minute.' });
    return;
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const platform = body.platform === 'web' ? 'web' : 'android';
  const targetRepo = platform === 'web' ? GITHUB_REPO_WEB : GITHUB_REPO_ANDROID;
  const category = sanitizeText(body.category || 'error', 32);
  const appVersion = sanitizeText(body.appVersion || 'unknown', 32);
  const deviceInfo = sanitizeText(body.deviceInfo || 'unknown', 180);
  const fingerprint = sanitizeFingerprint(body.fingerprint);
  const titleBase = sanitizeText(body.title || `Auto-report: ${category}`, 96);
  const summary = sanitizeText(body.summary || '', 2500);
  const recentLogs = sanitizeText(body.recentLogs || '', 12000);

  if (!titleBase) {
    res.status(400).json({ ok: false, error: 'Missing report title.' });
    return;
  }

  const fpMarker = `[fp:${fingerprint}]`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'User-Agent': 'MusicStreamPro-BugReporter/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  try {
    // 1. Check open issues for an existing fingerprint match to avoid duplicate spam
    const searchQ = encodeURIComponent(`repo:${GITHUB_OWNER}/${targetRepo} is:issue is:open "${fpMarker}"`);
    const searchResp = await fetch(`https://api.github.com/search/issues?q=${searchQ}&per_page=1`, { headers });
    let existingIssueNumber: number | null = null;
    let existingIssueUrl: string | null = null;

    if (searchResp.ok) {
      const searchJson = (await searchResp.json()) as {
        items?: Array<{ number?: number; html_url?: string }>;
      };
      const first = searchJson.items?.[0];
      if (typeof first?.number === 'number' && typeof first?.html_url === 'string') {
        existingIssueNumber = first.number;
        existingIssueUrl = first.html_url;
      }
    }

    const reportBody = [
      `Automated diagnostic report ${fpMarker}`,
      '',
      `- **Platform:** ${platform}`,
      `- **Category:** \`${category}\``,
      `- **Version:** \`${appVersion}\``,
      `- **Device / Env:** \`${deviceInfo}\``,
      `- **Timestamp (UTC):** \`${new Date().toISOString()}\``,
      summary ? `\n### Details\n\`\`\`text\n${summary}\n\`\`\`` : '',
      recentLogs ? `\n### Recent Sanitized Logs\n\`\`\`text\n${recentLogs}\n\`\`\`` : '',
    ]
      .filter(Boolean)
      .join('\n');

    if (existingIssueNumber !== null && existingIssueUrl) {
      const commentResp = await fetch(
        `https://api.github.com/repos/${GITHUB_OWNER}/${targetRepo}/issues/${existingIssueNumber}/comments`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            body: `Another occurrence reported:\n\n${reportBody}`,
          }),
        }
      );
      if (!commentResp.ok) {
        const text = await commentResp.text();
        res.status(502).json({ ok: false, error: `GitHub comment failed (${commentResp.status})`, detail: text.slice(0, 200) });
        return;
      }
      res.status(200).json({ ok: true, deduplicated: true, issueNumber: existingIssueNumber, issueUrl: existingIssueUrl });
      return;
    }

    const issueTitle = `[${platform}][${category}] ${titleBase}`.slice(0, 120);
    const createResp = await fetch(`https://api.github.com/repos/${GITHUB_OWNER}/${targetRepo}/issues`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        title: issueTitle,
        body: reportBody,
        labels: ['auto-bug', platform],
      }),
    });

    if (!createResp.ok) {
      // Retry once without labels in case labels haven't been created yet (should auto-create, but safe)
      const fallbackResp = await fetch(`https://api.github.com/repos/${GITHUB_OWNER}/${targetRepo}/issues`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ title: issueTitle, body: reportBody }),
      });
      if (!fallbackResp.ok) {
        res.status(502).json({ ok: false, error: `GitHub issue creation failed (${fallbackResp.status})` });
        return;
      }
      const created = (await fallbackResp.json()) as { number: number; html_url: string };
      res.status(201).json({ ok: true, deduplicated: false, issueNumber: created.number, issueUrl: created.html_url });
      return;
    }

    const created = (await createResp.json()) as { number: number; html_url: string };
    res.status(201).json({ ok: true, deduplicated: false, issueNumber: created.number, issueUrl: created.html_url });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unexpected server error while reporting bug.',
    });
  }
}
