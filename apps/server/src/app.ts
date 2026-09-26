import Fastify, { type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import staticFiles from '@fastify/static';
import { z, ZodError } from 'zod';
import { DomainError } from '@absolute/domain';
import { loginSchema, pushSchema } from '@absolute/contracts';
import { ServiceError, SyncService, type ServerSyncStore } from './modules/sync';
import type { Sessions } from './modules/sessions';

export interface AppOptions {
  syncStore: ServerSyncStore;
  sessions?: Sessions;
  allowedOrigins: string[];
  secureCookies?: boolean;
  staticRoot?: string;
  logger?: boolean;
}
export async function buildApp(options: AppOptions) {
  const app = Fastify({
    logger: options.logger
      ? { redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'] }
      : false,
    bodyLimit: 4 * 1024 * 1024,
    trustProxy: false,
  });
  const sync = new SyncService(options.syncStore);
  await app.register(cookie);
  await app.register(cors, {
    origin: options.sessions ? options.allowedOrigins : true,
    credentials: true,
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
  });
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: null,
      },
    },
    crossOriginEmbedderPolicy: false,
  });
  await app.register(rateLimit, { max: 600, timeWindow: '1 minute' });
  app.addHook('onSend', async (request, reply) => {
    if (request.url.startsWith('/api/')) reply.header('Cache-Control', 'no-store');
  });
  function authenticate(request: FastifyRequest, write = false) {
    if (!options.sessions) return undefined;
    const bearer = request.headers.authorization?.startsWith('Bearer ')
      ? request.headers.authorization.slice(7)
      : undefined;
    const session = options.sessions.authenticate(bearer ?? request.cookies.session);
    if (write && !bearer && request.headers['x-csrf-token'] !== session.csrf)
      throw new ServiceError(403, 'invalid', 'Invalid request token. Refresh and try again.');
    return session;
  }
  app.get('/api/v1/health', async () => ({ status: 'ok' }));
  app.get('/api/v1/workspace', async (request) => {
    authenticate(request);
    return options.syncStore.info();
  });
  if (options.sessions) {
    const sessions = options.sessions;
    app.post(
      '/api/v1/auth/login',
      { config: { rateLimit: { max: 8, timeWindow: '1 minute' } } },
      async (request, reply) => {
        if (request.headers.origin && !options.allowedOrigins.includes(request.headers.origin))
          throw new ServiceError(403, 'invalid', 'Origin is not allowed.');
        const input = loginSchema.parse(request.body);
        const { token, session } = await sessions.login(input.password, input.deviceName);
        if (!input.native)
          reply.setCookie('session', token, {
            httpOnly: true,
            secure: options.secureCookies,
            sameSite: 'strict',
            path: '/',
            maxAge: 30 * 24 * 60 * 60,
          });
        return {
          ...options.syncStore.info(),
          csrf: session.csrf,
          expiresAt: session.expiresAt,
          deviceName: session.deviceName,
          ...(input.native ? { token } : {}),
        };
      },
    );
    app.get('/api/v1/auth/session', async (request) => {
      const session = authenticate(request)!;
      return {
        ...options.syncStore.info(),
        csrf: session.csrf,
        expiresAt: session.expiresAt,
        deviceName: session.deviceName,
      };
    });
    app.post('/api/v1/auth/logout', async (request, reply) => {
      sessions.logout(authenticate(request, true)!);
      reply.clearCookie('session', { path: '/' });
      return { ok: true };
    });
  }
  app.get('/api/v1/sync/changes', async (request) => {
    authenticate(request);
    const query = z
      .object({
        cursor: z.coerce.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
        generation: z.string().min(1).max(100),
      })
      .parse(request.query);
    return sync.changes(query.cursor, query.generation);
  });
  app.get('/api/v1/sync/snapshot', async (request) => {
    authenticate(request);
    return sync.snapshot();
  });
  app.post('/api/v1/sync/mutations', async (request) => {
    authenticate(request, true);
    const input = pushSchema.parse(request.body);
    return sync.apply(input.mutation, input.generation);
  });
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ServiceError)
      return reply.code(error.status).send({ code: error.code, message: error.message });
    if (error instanceof ZodError || error instanceof DomainError)
      return reply.code(400).send({
        code: 'invalid',
        message:
          error instanceof DomainError
            ? error.message
            : 'Invalid request. Check the supplied fields.',
      });
    const statusCode =
      typeof error === 'object' && error !== null && 'statusCode' in error
        ? Number(error.statusCode)
        : 500;
    if (statusCode === 429)
      return reply
        .code(429)
        .send({ code: 'rate_limit', message: 'Too many requests. Try again in a minute.' });
    if (statusCode >= 400 && statusCode < 500)
      return reply
        .code(statusCode)
        .send({ code: 'invalid', message: 'Request could not be accepted.' });
    app.log.error(
      { error: error instanceof Error ? error.name : 'UnknownError' },
      'Request failed',
    );
    return reply.code(500).send({
      code: 'server',
      message: 'The server could not save this change. Your local copy is retained.',
    });
  });
  if (options.staticRoot) {
    await app.register(staticFiles, { root: options.staticRoot, index: 'index.html' });
    app.setNotFoundHandler((request, reply) =>
      request.url.startsWith('/api/')
        ? reply.code(404).send({ code: 'not_found', message: 'Endpoint not found.' })
        : reply.sendFile('index.html'),
    );
  }
  return app;
}
