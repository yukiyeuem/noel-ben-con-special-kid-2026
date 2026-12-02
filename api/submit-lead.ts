import type {IncomingMessage, ServerResponse} from 'http';
import {handleLeadSubmission} from '../server/leadService.ts';

interface VercelRequest extends IncomingMessage {
  body?: unknown;
}

interface VercelResponse extends ServerResponse {
  status: (code: number) => VercelResponse;
  json: (data: unknown) => void;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ok: false, message: 'Method not allowed'});
    return;
  }

  const forwarded = req.headers['x-forwarded-for'];
  const clientIp =
    typeof forwarded === 'string'
      ? forwarded.split(',')[0].trim()
      : Array.isArray(forwarded)
        ? forwarded[0]
        : req.socket?.remoteAddress || 'unknown';

  const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body ?? {});
  const result = await handleLeadSubmission(body as Record<string, unknown>, clientIp);
  res.status(result.status).json(result.body);
}
