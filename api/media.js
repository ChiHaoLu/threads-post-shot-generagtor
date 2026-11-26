// Vercel function: GET /api/media?url=...
import { handleMedia } from '../server/proxy.js';

export function GET(request) {
  return handleMedia(request.url, request.headers.get('range'));
}
