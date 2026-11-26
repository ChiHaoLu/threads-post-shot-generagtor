import { defineConfig } from 'vite';
import { Readable } from 'node:stream';
import { handleEmbed, handleMedia } from './server/proxy.js';

// Serve the same /api/* handlers that Vercel runs, inside `vite` and `vite preview`.
function threadsApi() {
  const middleware = async (req, res, next) => {
    const url = new URL(req.url, 'http://localhost');
    let response;
    if (url.pathname === '/api/embed') response = await handleEmbed(url.href);
    else if (url.pathname === '/api/media') response = await handleMedia(url.href, req.headers.range);
    else return next();

    res.statusCode = response.status;
    response.headers.forEach((v, k) => res.setHeader(k, v));
    if (response.body) Readable.fromWeb(response.body).pipe(res);
    else res.end();
  };
  return {
    name: 'threads-api',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

export default defineConfig({
  plugins: [threadsApi()],
});
