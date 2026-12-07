/**
 * server/src/http.js
 * 零依赖的极简 HTTP 路由框架:JSON body 解析、路径参数、统一错误处理。
 */
import { createServer } from 'node:http';

const MAX_BODY = 5 * 1024 * 1024; // 标注单字段多,草稿 JSON 放宽到 5MB

export function send(res, status, payload) {
  const body = JSON.stringify(payload ?? {});
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new HttpError(413, '请求体超过 5MB 限制'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf-8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new HttpError(400, '请求体不是合法 JSON'));
      }
    });
    req.on('error', reject);
  });
}

function compilePath(path) {
  const keys = [];
  const pattern = new RegExp(
    `^${path
      .split('/')
      .map((seg) => {
        if (seg.startsWith(':')) {
          keys.push(seg.slice(1));
          return '([^/]+)';
        }
        return seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      })
      .join('/')}/?$`,
  );
  return { pattern, keys };
}

export function createApp() {
  const routes = [];

  const add = (method, path, handler) => routes.push({ method, ...compilePath(path), handler });

  const app = {
    get: (p, h) => add('GET', p, h),
    post: (p, h) => add('POST', p, h),
    patch: (p, h) => add('PATCH', p, h),
    put: (p, h) => add('PUT', p, h),
    listen(port, cb) {
      const server = createServer(async (req, res) => {
        const url = new URL(req.url, 'http://localhost');
        const path = url.pathname.replace(/\/+$/, '') || '/';
        const query = Object.fromEntries(url.searchParams);
        try {
          const route = routes.find(
            (r) => r.method === req.method && r.pattern.test(path),
          );
          if (!route) return send(res, 404, { error: '接口不存在', path });

          const match = route.pattern.exec(path);
          const params = {};
          route.keys.forEach((k, i) => {
            params[k] = decodeURIComponent(match[i + 1]);
          });

          const body = ['POST', 'PATCH', 'PUT'].includes(req.method) ? await readBody(req) : {};
          const ctx = {
            params,
            query,
            body,
            headers: req.headers,
            req,
            res,
            json: (status, payload) => send(res, status, payload),
          };
          await route.handler(ctx);
        } catch (err) {
          if (err instanceof HttpError) {
            return send(res, err.status, { error: err.message, ...(err.extra || {}) });
          }
          console.error('[server error]', err);
          send(res, 500, { error: '服务器内部错误', detail: err.message });
        }
      });
      return server.listen(port, cb);
    },
  };
  return app;
}
