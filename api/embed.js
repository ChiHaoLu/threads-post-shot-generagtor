// Vercel function: GET /api/embed?url=...
import { handleEmbed } from '../server/proxy.js';

export function GET(request) {
  return handleEmbed(request.url);
}
