/** Versioned JSON API used by the website; the same contract is meant for THE MALER OS and the app. */
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  appointmentTypes, contactPreferences, customerTypes, propertyTypes, services, surfaceConditions, timeframes, uploadLimits,
} from '../core/catalog.ts';
import { ServiceError, ValidationError } from '../core/errors.ts';
import { PermissionError } from '../core/identity.ts';
import { isObject, readArea } from '../core/input.ts';
import type { AppointmentService } from '../modules/appointments/service.ts';
import type { InquiryService } from '../modules/inquiries/service.ts';
import { clientKey, createRateLimiter, readBody, sendJson } from './http.ts';

const MAX_JSON = 32 * 1024;
const MAX_PARALLEL_UPLOADS = 8;
const MAX_PARALLEL_PER_CLIENT = 3;
const DAILY_UPLOAD_BYTES = 200 * 1024 * 1024;
const HOUR = 3_600_000;

export interface Services { inquiries: InquiryService; appointments: AppointmentService }

export function createApi({ inquiries: service, appointments }: Services, options: { trustProxy: boolean; publicOrigin: string | null; log: (m: string) => void }) {
  const limiter = createRateLimiter();
  let uploads = 0;
  const perClient = new Map<string, number>();

  const limit = (req: IncomingMessage, bucket: string, max: number) => {
    if (!limiter.take(`${bucket}:${clientKey(req, options.trustProxy)}`, max, HOUR)) {
      throw new ServiceError(429, 'rate_limited', 'Zu viele Anfragen. Bitte versuchen Sie es später erneut.');
    }
  };

  /** Browsers attach Origin to cross-site writes; reject anything that is not this site. */
  const requireSameOrigin = (req: IncomingMessage) => {
    const origin = req.headers.origin;
    const foreign = origin !== undefined && origin !== options.publicOrigin
      && (!URL.canParse(origin) || new URL(origin).host !== req.headers.host);
    if (foreign || req.headers['sec-fetch-site'] === 'cross-site') {
      throw new ServiceError(403, 'forbidden_origin', 'Anfrage von fremder Herkunft abgelehnt.');
    }
  };

  const json = async (req: IncomingMessage): Promise<Record<string, unknown>> => {
    if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) {
      throw new ServiceError(415, 'unsupported_type', 'Erwartet wird application/json.');
    }
    const body = await readBody(req, MAX_JSON);
    let value: unknown;
    try {
      value = JSON.parse(body.toString('utf8'));
    } catch {
      throw new ServiceError(400, 'invalid_json', 'Ungültige Anfrage.');
    }
    if (!isObject(value)) throw new ServiceError(400, 'invalid_json', 'Ungültige Anfrage.');
    return value;
  };

  const bearer = (req: IncomingMessage) => /^Bearer ([A-Za-z0-9_-]{20,})$/.exec(req.headers.authorization ?? '')?.[1] ?? '';

  async function route(req: IncomingMessage, res: ServerResponse, path: string) {
    const method = req.method ?? 'GET';
    if (method === 'GET' && path === '/api/v1/health') return sendJson(res, 200, { status: 'ok' });
    if (method === 'GET' && path === '/api/v1/catalog') {
      return sendJson(res, 200, { services, propertyTypes, surfaceConditions, timeframes, customerTypes, contactPreferences, appointmentTypes, uploadLimits });
    }
    if (method === 'GET' && path === '/api/v1/appointments/availability') {
      limit(req, 'availability', 120);
      return sendJson(res, 200, appointments.availability());
    }
    if (method !== 'GET' && method !== 'HEAD') requireSameOrigin(req);

    if (method === 'POST' && path === '/api/v1/estimates') {
      limit(req, 'estimate', 60);
      const body = await json(req);
      const result = service.previewEstimate({
        services: Array.isArray(body.services) ? body.services.filter((s): s is string => typeof s === 'string') : [],
        areaSqm: readArea(body.areaSqm),
        condition: typeof body.condition === 'string' ? body.condition : '',
      });
      return sendJson(res, 200, { available: result !== null, estimate: result });
    }
    if (method === 'POST' && path === '/api/v1/drafts') {
      limit(req, 'draft', 20);
      await json(req);
      return sendJson(res, 201, service.createDraft());
    }
    const files = /^\/api\/v1\/drafts\/([0-9a-f-]{36})\/files(?:\/([0-9a-f-]{36}))?$/.exec(path);
    if (files && method === 'PUT' && !files[2]) {
      limit(req, 'upload', 60);
      const [draftId, token, client] = [files[1]!, bearer(req), clientKey(req, options.trustProxy)];
      service.assertMayUpload(draftId, token);
      const running = perClient.get(client) ?? 0;
      if (uploads >= MAX_PARALLEL_UPLOADS || running >= MAX_PARALLEL_PER_CLIENT) {
        throw new ServiceError(503, 'busy', 'Gerade sind viele Uploads aktiv. Bitte gleich erneut versuchen.');
      }
      uploads++;
      perClient.set(client, running + 1);
      try {
        const data = await readBody(req, uploadLimits.maxFileBytes);
        if (!limiter.take(`bytes:${client}`, DAILY_UPLOAD_BYTES, 24 * HOUR, data.length)) {
          throw new ServiceError(429, 'rate_limited', 'Das Upload-Kontingent für heute ist erreicht. Bitte senden Sie die Anfrage ohne weitere Dateien.');
        }
        let name = 'datei';
        try { name = decodeURIComponent(String(req.headers['x-file-name'] ?? name)); } catch { /* keep default */ }
        return sendJson(res, 201, await service.addFile(draftId, token, name, data));
      } finally {
        uploads--;
        const left = perClient.get(client)! - 1;
        if (left) perClient.set(client, left);
        else perClient.delete(client);
      }
    }
    if (files && method === 'DELETE' && files[2]) {
      limit(req, 'remove', 60);
      await service.removeFile(files[1]!, bearer(req), files[2]);
      res.writeHead(204).end();
      return;
    }
    if (method === 'POST' && path === '/api/v1/inquiries') {
      limit(req, 'inquiry', 8);
      const body = await json(req);
      // Honeypot: the field is invisible to people.
      if (body.hp_field) throw new ServiceError(422, 'rejected', 'Die Anfrage konnte nicht verarbeitet werden.');
      const keepFiles = Array.isArray(body.fileIds) ? body.fileIds.filter((id): id is string => typeof id === 'string') : undefined;
      const draft = typeof body.draftId === 'string' ? { id: body.draftId, token: bearer(req), keepFiles } : undefined;
      const result = service.submit(body, draft);
      return sendJson(res, result.duplicate ? 200 : 201, { reference: result.reference, estimate: result.estimate });
    }
    if (method === 'POST' && path === '/api/v1/appointments') {
      limit(req, 'appointment', 8);
      const body = await json(req);
      if (body.hp_field) throw new ServiceError(422, 'rejected', 'Die Anfrage konnte nicht verarbeitet werden.');
      const { duplicate, ...result } = appointments.request(body);
      return sendJson(res, duplicate ? 200 : 201, result);
    }
    throw new ServiceError(404, 'not_found', 'Nicht gefunden.');
  }

  return async function handle(req: IncomingMessage, res: ServerResponse, path: string) {
    try {
      await route(req, res, path);
    } catch (error) {
      // A client that hangs up is not a server error.
      if (res.headersSent || req.socket.destroyed) return void res.destroy();
      // Unread request bodies must not be reused on a kept-alive connection.
      if (!req.complete) res.setHeader('connection', 'close');
      if (error instanceof ValidationError) {
        return sendJson(res, 422, { error: { code: 'validation', message: 'Bitte prüfen Sie Ihre Angaben.', fields: error.fields } });
      }
      if (error instanceof ServiceError) return sendJson(res, error.status, { error: { code: error.code, message: error.message } });
      if (error instanceof PermissionError) return sendJson(res, 403, { error: { code: 'forbidden', message: 'Nicht erlaubt.' } });
      options.log(`API-Fehler ${req.method} ${path}: ${error instanceof Error ? error.stack : 'unbekannt'}`);
      sendJson(res, 500, { error: { code: 'internal', message: 'Da ist etwas schiefgegangen. Bitte versuchen Sie es erneut.' } });
    }
  };
}
