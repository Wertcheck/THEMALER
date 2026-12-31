/** Business logic of the inquiry process. Independent of HTTP so OS and app can reuse it. */
import { isDeepStrictEqual } from 'node:util';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { uploadLimits } from '../../core/catalog.ts';
import type { Contact, DocumentRecord, Inquiry, InquiryStatus } from '../../core/domain.ts';
import { ServiceError } from '../../core/errors.ts';
import { assertCan, publicVisitor, type Actor } from '../../core/identity.ts';
import { COMPACT_LATER, type FileStore, type Notifier, type Store } from '../../core/ports.ts';
import { detectType, MalformedFileError, stripMetadata } from '../uploads/inspect.ts';
import { estimate, type PricingConfig } from './pricing.ts';
import { validateInquiry } from './validation.ts';

export const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

interface Deps {
  store: Store;
  files: FileStore;
  notifier: Notifier;
  pricing: PricingConfig;
  retentionDays: number;
  storageQuotaBytes?: number;
  log?: (message: string) => void;
  now?: () => Date;
}

const hash = (value: string) => createHash('sha256').update(value).digest('hex');

export function createInquiryService(deps: Deps) {
  const { store, files, notifier, pricing } = deps;
  const now = deps.now ?? (() => new Date());
  const quota = deps.storageQuotaBytes ?? 2 * 1024 * 1024 * 1024;
  // Unsubmitted uploads may only use a quarter, so they cannot block real inquiries.
  const draftQuota = Math.floor(quota / 4);
  const log = deps.log ?? (() => {});

  function event(type: string, aggregateType: string, aggregateId: string, actor: Actor, data: Record<string, string | number | boolean | null> = {}) {
    store.appendEvent({ id: randomUUID(), type, aggregateType, aggregateId, actor: actor.id, data, occurredAt: now().toISOString() });
  }

  function authorizeDraft(draftId: string, token: string) {
    const draft = store.getDraft(draftId);
    const expired = draft && now().getTime() - Date.parse(draft.createdAt) > DRAFT_TTL_MS;
    if (!draft || expired || !timingSafeEqual(Buffer.from(draft.tokenHash), Buffer.from(hash(token)))) {
      throw new ServiceError(404, 'draft_not_found', 'Die Sitzung für Ihre Uploads ist abgelaufen. Bitte laden Sie die Dateien erneut hoch.');
    }
    return draft;
  }

  async function removeDocuments(documents: DocumentRecord[]) {
    for (const d of documents) {
      await files.remove(d.storageKey);
      store.deleteDocument(d.id);
    }
  }

  /** Retention: linked appointments follow their own period. Erasure on request takes them along. */
  async function deleteInquiry(actor: Actor, inquiry: Inquiry, withAppointments = false) {
    await removeDocuments(store.documentsFor('inquiry', inquiry.id));
    store.transaction(() => {
      for (const a of withAppointments ? store.appointmentsForInquiry(inquiry.id) : []) {
        store.deleteAppointment(a.id);
        event('appointment.deleted', 'appointment', a.id, actor);
      }
      store.deleteInquiry(inquiry.id);
      event('inquiry.deleted', 'inquiry', inquiry.id, actor);
    });
  }

  function usableDraft(draftId: string, token: string) {
    if (authorizeDraft(draftId, token).inquiryId) throw new ServiceError(409, 'already_submitted', 'Ihre Anfrage ist bereits bei uns eingegangen. Diese Datei gehört nicht mehr dazu.');
  }

  function requireInquiry(reference: string) {
    const inquiry = store.findInquiry(reference);
    if (!inquiry) throw new ServiceError(404, 'not_found', 'Anfrage nicht gefunden.');
    return inquiry;
  }

  return {
    createDraft() {
      const token = randomBytes(32).toString('base64url');
      const id = randomUUID();
      store.insertDraft({ id, tokenHash: hash(token), createdAt: now().toISOString(), inquiryId: null });
      return { draftId: id, token };
    },

    /** Lets the transport reject an upload before it accepts a single byte of the body. */
    assertMayUpload: usableDraft,

    async addFile(draftId: string, token: string, originalName: string, data: Buffer) {
      usableDraft(draftId, token);
      const type = detectType(data);
      if (!type) throw new ServiceError(415, 'unsupported_type', 'Erlaubt sind JPG, PNG, WebP, HEIC und PDF.');
      let clean: Buffer;
      try {
        clean = stripMetadata(data, type);
      } catch (error) {
        if (error instanceof MalformedFileError) throw new ServiceError(422, 'malformed_file', 'Die Datei ist beschädigt und kann nicht verarbeitet werden.');
        throw error;
      }
      const storageKey = await files.save(clean);
      // Limits are checked after the last await so that parallel uploads cannot slip past them.
      try {
        usableDraft(draftId, token);
        const existing = store.documentsFor('draft', draftId);
        if (existing.length >= uploadLimits.maxFiles) throw new ServiceError(413, 'too_many_files', `Höchstens ${uploadLimits.maxFiles} Dateien.`);
        if (existing.reduce((sum, d) => sum + d.bytes, clean.length) > uploadLimits.maxTotalBytes) {
          throw new ServiceError(413, 'total_too_large', 'Die Dateien sind zusammen zu groß (höchstens 40 MB).');
        }
        const used = store.totalDocumentBytes() + clean.length;
        if (used > quota * 0.8) log('Warnung: Upload-Speicher zu mehr als 80 % belegt.');
        if (used > quota || store.totalDocumentBytes('draft') + clean.length > draftQuota) throw new ServiceError(503, 'storage_full', 'Uploads sind derzeit nicht möglich. Bitte senden Sie die Anfrage ohne Dateien.');
        const document: DocumentRecord = {
          id: randomUUID(), ownerType: 'draft', ownerId: draftId,
          originalName: safeName(originalName, type),
          mediaType: type, bytes: clean.length, storageKey, scanStatus: 'not_scanned', createdAt: now().toISOString(),
        };
        store.insertDocument(document);
        return { id: document.id, name: document.originalName, bytes: document.bytes, mediaType: type };
      } catch (error) {
        await files.remove(storageKey);
        throw error;
      }
    },

    async removeFile(draftId: string, token: string, fileId: string) {
      usableDraft(draftId, token);
      const document = store.documentsFor('draft', draftId).find((d) => d.id === fileId);
      if (!document) return;
      await removeDocuments([document]);
      if (!store.compact()) log(COMPACT_LATER);
    },

    previewEstimate(request: { services: string[]; areaSqm: number | null; condition: string }) {
      return estimate(pricing, request);
    },

    /** Idempotent per draft: a retried submit returns the first reference instead of a duplicate. */
    submit(raw: unknown, draft?: { id: string; token: string; keepFiles?: string[] }) {
      assertCan(publicVisitor, 'inquiry.create');
      const known = draft ? authorizeDraft(draft.id, draft.token) : null;
      const input = validateInquiry(raw);
      const earlier = known?.inquiryId ? store.getInquiry(known.inquiryId) : null;
      if (earlier) {
        // The answer to the first attempt was lost. Corrections made since then must not vanish behind a "thank you".
        const { id: _, createdAt: __, ...contact } = store.getContact(earlier.contactId)!;
        const files = store.documentsFor('inquiry', earlier.id).map((d) => d.id);
        const sameFiles = !draft!.keepFiles || isDeepStrictEqual([...new Set(draft!.keepFiles)].sort(), files.sort());
        if (!isDeepStrictEqual([earlier.project, contact], [input.project, input.contact]) || !sameFiles) {
          throw new ServiceError(409, 'already_received', `Ihre erste Anfrage ist bereits eingegangen (${earlier.reference}), aber ohne Ihre letzten Änderungen. Senden Sie erneut, um die geänderten Angaben als neue Anfrage zu schicken.${files.length ? ' Die Dateien der ersten Anfrage liegen uns vor; unter dieser Nummer löschen wir sie auf Wunsch.' : ''}`);
        }
        return { reference: earlier.reference, estimate: earlier.estimate, duplicate: true };
      }
      const createdAt = now().toISOString();
      const contact: Contact = { id: randomUUID(), ...input.contact, createdAt };
      const inquiry: Inquiry = {
        id: randomUUID(),
        reference: `TM-${createdAt.slice(2, 10).replaceAll('-', '')}-${randomBytes(4).toString('hex').toUpperCase()}`,
        contactId: contact.id,
        status: 'new',
        statusChangedAt: createdAt,
        channel: 'website',
        project: input.project,
        estimate: estimate(pricing, input.project),
        createdAt,
      };
      // A file the visitor removed must not be sent, even if the removal request never arrived.
      const discarded = draft?.keepFiles
        ? store.documentsFor('draft', draft.id).filter((d) => !draft.keepFiles!.includes(d.id))
        : [];
      store.transaction(() => {
        store.insertInquiry(inquiry, contact);
        if (draft) {
          for (const d of discarded) store.deleteDocument(d.id);
          store.moveDocuments(draft.id, inquiry.id);
          store.consumeDraft(draft.id, inquiry.id);
        }
        event('inquiry.received', 'inquiry', inquiry.id, publicVisitor, {
          siteVisit: inquiry.project.siteVisitRequested,
          customerType: contact.customerType,
        });
      });
      for (const d of discarded) files.remove(d.storageKey).catch(() => log('Verworfene Datei wird beim nächsten Löschlauf entfernt.'));
      // A failing integration must not lose or reject a stored inquiry.
      notifier.inquiryReceived(inquiry.reference).catch(() => {
        log(`Benachrichtigung für ${inquiry.reference} fehlgeschlagen. Bitte mit "npm run inquiries -- list" prüfen.`);
        event('notification.failed', 'inquiry', inquiry.id, publicVisitor);
      }).catch(() => {
        log('Ereignis konnte nicht gespeichert werden.'); // must never end the process
      });
      return { reference: inquiry.reference, estimate: inquiry.estimate, duplicate: false };
    },

    list(actor: Actor) {
      assertCan(actor, 'inquiry.read');
      return store.listInquiries();
    },

    /** For access and erasure requests: everything stored under an e-mail address. */
    findByEmail(actor: Actor, email: string) {
      assertCan(actor, 'inquiry.read');
      const wanted = email.trim().toLowerCase();
      return store.listInquiries().filter((i) => store.getContact(i.contactId)?.email.toLowerCase() === wanted);
    },

    get(actor: Actor, reference: string) {
      assertCan(actor, 'inquiry.read');
      const inquiry = requireInquiry(reference);
      return { inquiry, contact: store.getContact(inquiry.contactId), documents: store.documentsFor('inquiry', inquiry.id), appointments: store.appointmentsForInquiry(inquiry.id) };
    },

    setStatus(actor: Actor, reference: string, status: InquiryStatus) {
      assertCan(actor, 'inquiry.update');
      const inquiry = requireInquiry(reference);
      store.transaction(() => {
        store.setInquiryStatus(inquiry.id, status, now().toISOString());
        event('inquiry.status_changed', 'inquiry', inquiry.id, actor, { status });
      });
    },

    async delete(actor: Actor, reference: string) {
      assertCan(actor, 'inquiry.delete');
      await deleteInquiry(actor, requireInquiry(reference), true);
      if (!store.compact()) log(COMPACT_LATER);
    },

    /**
     * Deletion concept: abandoned drafts after 24 h; every inquiry that did not become an order once
     * the retention period has passed since its last status change. One failure does not stop the run.
     */
    async purge(actor: Actor) {
      assertCan(actor, 'data.purge');
      // A missing or zero period would erase every open inquiry.
      if (!(deps.retentionDays >= 1)) throw new Error('inquiryRetentionDays muss mindestens 1 sein; Löschlauf abgebrochen.');
      let drafts = 0;
      let inquiries = 0;
      let failed = 0;
      const attempt = async (work: () => Promise<void>) => {
        try { await work(); return 1; } catch (error) {
          failed++;
          log(`Löschen fehlgeschlagen: ${error instanceof Error ? error.message : 'unbekannt'}`);
          return 0;
        }
      };
      for (const draft of store.draftsCreatedBefore(new Date(now().getTime() - DRAFT_TTL_MS).toISOString())) {
        drafts += await attempt(async () => {
          await removeDocuments(store.documentsFor('draft', draft.id));
          store.deleteDraft(draft.id);
        });
      }
      const limit = new Date(now().getTime() - deps.retentionDays * 86_400_000).toISOString();
      for (const inquiry of store.listInquiries()) {
        if (inquiry.status !== 'converted' && inquiry.statusChangedAt < limit) {
          inquiries += await attempt(() => deleteInquiry(actor, inquiry));
        }
      }
      // Files without a record (crash between write and insert).
      const known = store.allStorageKeys();
      for (const key of await files.listOlderThan(now().getTime() - DRAFT_TTL_MS)) {
        if (!known.has(key)) await attempt(() => files.remove(key));
      }
      if (!store.compact()) log(COMPACT_LATER);
      return { drafts, inquiries, failed };
    },
  };
}

/** Display name only; strips control and direction characters and makes the extension match the content. */
function safeName(original: string, type: string): string {
  const extensions: Record<string, string[]> = {
    'image/jpeg': ['jpg', 'jpeg'], 'image/png': ['png'], 'image/webp': ['webp'], 'image/heic': ['heic', 'heif'], 'application/pdf': ['pdf'],
  };
  const name = original.replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069/\\]/g, '').slice(0, 120) || 'datei';
  const allowed = extensions[type]!;
  return allowed.includes(name.split('.').at(-1)!.toLowerCase()) ? name : `${name}.${allowed[0]}`;
}

export type InquiryService = ReturnType<typeof createInquiryService>;
