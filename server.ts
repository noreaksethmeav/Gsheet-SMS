import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';

const ALLOWED_MODELS = new Set(['gemini-helium', 'gemini-3.5-flash-lite']);
const MAX_HISTORY_ITEMS = 20;
const MAX_TEXT_LENGTH = 8000;
const MAX_SYSTEM_LENGTH = 3000;
const MAX_CONTEXT_LENGTH = 4000;

interface ChatHistoryItem {
  role: 'user' | 'model';
  text: string;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

function extractInteractionText(interaction: {
  output_text?: string;
  steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
}): string {
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim().length > 0) {
    return interaction.output_text;
  }
  const parts: string[] = [];
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output' && Array.isArray(step.content)) {
      for (const c of step.content) {
        if (c.type === 'text' && typeof c.text === 'string') {
          parts.push(c.text);
        }
      }
    }
  }
  return parts.join('');
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.post('/api/chat', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(500).json({
        error:
          'GEMINI_API_KEY is not configured. Please check your API key in Settings > Secrets.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      model?: unknown;
      systemInstruction?: unknown;
      schoolContext?: unknown;
      history?: unknown;
      message?: unknown;
    };

    const requestedModel = typeof body.model === 'string' ? body.model.trim() : 'gemini-helium';
    if (!ALLOWED_MODELS.has(requestedModel)) {
      res.status(400).json({
        error: `Unsupported model "${requestedModel}". Allowed models: gemini-helium, gemini-3.5-flash-lite.`,
      });
      return;
    }

    const message = sanitizeText(body.message, MAX_TEXT_LENGTH);
    if (!message) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }

    const baseInstruction = sanitizeText(body.systemInstruction, MAX_SYSTEM_LENGTH);
    const schoolContext = sanitizeText(body.schoolContext, MAX_CONTEXT_LENGTH);
    const systemInstruction = [
      baseInstruction ||
        'You are a helpful bilingual (Khmer and English) assistant for Sok An Tram Knar High School.',
      schoolContext ? `\nSchool Summary Context (aggregate data only):\n${schoolContext}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const rawHistory = Array.isArray(body.history) ? body.history : [];
    const safeHistory: ChatHistoryItem[] = rawHistory
      .slice(-MAX_HISTORY_ITEMS)
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const role = (item as { role?: unknown }).role;
        const text = sanitizeText((item as { text?: unknown }).text, MAX_TEXT_LENGTH);
        if ((role === 'user' || role === 'model') && text) {
          return { role, text };
        }
        return null;
      })
      .filter((x): x is ChatHistoryItem => x !== null);

    // Build stateless multi-turn input array for ai.interactions.create (store: false)
    const input = [
      ...safeHistory.map((turn) =>
        turn.role === 'user'
          ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: turn.text }] }
          : { type: 'model_output' as const, content: [{ type: 'text' as const, text: turn.text }] }
      ),
      { type: 'user_input' as const, content: [{ type: 'text' as const, text: message }] },
    ];

    try {
      const interaction = await ai.interactions.create({
        model: requestedModel,
        input,
        system_instruction: systemInstruction,
        store: false,
        ...(requestedModel === 'gemini-3.5-flash-lite'
          ? { generation_config: { thinking_level: 'minimal' as const } }
          : {}),
      });

      const reply = extractInteractionText(interaction).trim();
      if (!reply) {
        res.status(502).json({ error: 'Gemini returned an empty response. Please try again.' });
        return;
      }

      res.json({ reply, model: requestedModel });
    } catch (err: unknown) {
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: unknown }).status) || 500
          : 500;
      const rawMessage = err instanceof Error ? err.message : 'Gemini request failed.';
      let userMessage = rawMessage;

      if (status === 403 || rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')) {
        userMessage =
          'Gemini API key error. Please check your API key in Settings > Secrets.';
      } else if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
        userMessage =
          'Rate limit reached. Please wait a moment and try again, or switch to gemini-3.5-flash-lite.';
      }

      res.status(status >= 400 && status < 600 ? status : 500).json({ error: userMessage });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
