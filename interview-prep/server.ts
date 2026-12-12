const root = import.meta.dir;
const server = Bun.serve({port: 4173, async fetch(req) {
  const path = new URL(req.url).pathname;
  const file = Bun.file(`${root}/${path === '/' ? 'index.html' : path.slice(1)}`);
  if (await file.exists()) return new Response(file);
  return new Response('Not found', {status: 404});
}});
console.log(`学习网站: http://localhost:${server.port}`);
