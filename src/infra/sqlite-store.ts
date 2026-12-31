import { mkdirSync, chmodSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Appointment, Contact, DocumentRecord, DomainEvent, Inquiry, InquiryStatus } from '../core/domain.ts';
import type { Draft, Store } from '../core/ports.ts';

type Row = Record<string, any>;

export function openSqliteStore(path: string): Store & { close(): void } {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  if (path !== ':memory:') chmodSync(path, 0o600);
  db.exec(`
    PRAGMA busy_timeout = 3000;
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA secure_delete = ON;
    CREATE TABLE IF NOT EXISTS contacts (
      id TEXT PRIMARY KEY, customer_type TEXT NOT NULL, name TEXT NOT NULL, company TEXT,
      email TEXT NOT NULL, phone TEXT, preferred_channel TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS inquiries (
      id TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE, contact_id TEXT NOT NULL REFERENCES contacts(id),
      status TEXT NOT NULL, status_changed_at TEXT NOT NULL, channel TEXT NOT NULL, project TEXT NOT NULL, estimate TEXT, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS drafts (
      id TEXT PRIMARY KEY, token_hash TEXT NOT NULL, created_at TEXT NOT NULL, inquiry_id TEXT);
    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY, owner_type TEXT NOT NULL, owner_id TEXT NOT NULL, original_name TEXT NOT NULL,
      media_type TEXT NOT NULL, bytes INTEGER NOT NULL, storage_key TEXT NOT NULL,
      scan_status TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS documents_owner ON documents(owner_type, owner_id);
    CREATE TABLE IF NOT EXISTS appointments (
      id TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE, type TEXT NOT NULL, status TEXT NOT NULL,
      requested_date TEXT NOT NULL, requested_window TEXT NOT NULL, starts_at TEXT, ends_at TEXT, postal_code TEXT,
      contact_id TEXT NOT NULL REFERENCES contacts(id), inquiry_id TEXT REFERENCES inquiries(id) ON DELETE SET NULL,
      assignee_id TEXT, request_key_hash TEXT NOT NULL UNIQUE, request_hash TEXT NOT NULL,
      created_at TEXT NOT NULL, status_changed_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS appointments_time ON appointments(status, starts_at);
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY, type TEXT NOT NULL, aggregate_type TEXT NOT NULL, aggregate_id TEXT NOT NULL,
      actor TEXT NOT NULL, data TEXT NOT NULL, occurred_at TEXT NOT NULL);
  `);

  const run = (sql: string, ...args: any[]) => db.prepare(sql).run(...args);
  const one = (sql: string, ...args: any[]) => db.prepare(sql).get(...args) as Row | undefined;
  const all = (sql: string, ...args: any[]) => db.prepare(sql).all(...args) as Row[];

  const toDraft = (r: Row): Draft => ({ id: r.id, tokenHash: r.token_hash, createdAt: r.created_at, inquiryId: r.inquiry_id });
  const toInquiry = (r: Row): Inquiry => ({
    id: r.id, reference: r.reference, contactId: r.contact_id, status: r.status, statusChangedAt: r.status_changed_at, channel: r.channel,
    project: JSON.parse(r.project), estimate: r.estimate ? JSON.parse(r.estimate) : null, createdAt: r.created_at,
  });

  const toAppointment = (r: Row): Appointment => ({
    id: r.id, reference: r.reference, type: r.type, status: r.status, requestedDate: r.requested_date, requestedWindow: r.requested_window,
    startsAt: r.starts_at, endsAt: r.ends_at, postalCode: r.postal_code, contactId: r.contact_id, inquiryId: r.inquiry_id, assigneeId: r.assignee_id,
    requestKeyHash: r.request_key_hash, requestHash: r.request_hash, createdAt: r.created_at, statusChangedAt: r.status_changed_at,
  });
  const insertContact = (c: Contact) => run('INSERT INTO contacts VALUES (?,?,?,?,?,?,?,?)',
    c.id, c.customerType, c.name, c.company, c.email, c.phone, c.preferredChannel, c.createdAt);
  const deleteUnusedContact = (id: string) => run(`DELETE FROM contacts WHERE id = ?
    AND NOT EXISTS (SELECT 1 FROM inquiries WHERE contact_id = ?) AND NOT EXISTS (SELECT 1 FROM appointments WHERE contact_id = ?)`, id, id, id);

  return {
    transaction(work) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = work();
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    insertDraft: (d) => void run('INSERT INTO drafts VALUES (?,?,?,?)', d.id, d.tokenHash, d.createdAt, d.inquiryId),
    getDraft: (id) => { const r = one('SELECT * FROM drafts WHERE id = ?', id); return r ? toDraft(r) : null; },
    consumeDraft: (id, inquiryId) => void run('UPDATE drafts SET inquiry_id = ? WHERE id = ?', inquiryId, id),
    deleteDraft: (id) => void run('DELETE FROM drafts WHERE id = ?', id),
    draftsCreatedBefore: (iso) => all('SELECT * FROM drafts WHERE created_at < ?', iso).map(toDraft),
    insertInquiry(i: Inquiry, c: Contact) {
      insertContact(c);
      run('INSERT INTO inquiries VALUES (?,?,?,?,?,?,?,?,?)', i.id, i.reference, i.contactId, i.status, i.statusChangedAt, i.channel,
        JSON.stringify(i.project), i.estimate ? JSON.stringify(i.estimate) : null, i.createdAt);
    },
    getInquiry: (id) => { const r = one('SELECT * FROM inquiries WHERE id = ?', id); return r ? toInquiry(r) : null; },
    findInquiry: (ref) => { const r = one('SELECT * FROM inquiries WHERE reference = ?', ref); return r ? toInquiry(r) : null; },
    listInquiries: () => all('SELECT * FROM inquiries ORDER BY created_at DESC').map(toInquiry),
    getContact(id) {
      const r = one('SELECT * FROM contacts WHERE id = ?', id);
      return r ? {
        id: r.id, customerType: r.customer_type, name: r.name, company: r.company, email: r.email,
        phone: r.phone, preferredChannel: r.preferred_channel, createdAt: r.created_at,
      } : null;
    },
    setInquiryStatus: (id, status: InquiryStatus, changedAt) => void run('UPDATE inquiries SET status = ?, status_changed_at = ? WHERE id = ?', status, changedAt, id),
    deleteInquiry(id) {
      const r = one('SELECT contact_id FROM inquiries WHERE id = ?', id);
      run('DELETE FROM inquiries WHERE id = ?', id);
      run('DELETE FROM drafts WHERE inquiry_id = ?', id);
      if (r) deleteUnusedContact(r.contact_id);
    },
    insertAppointment(a, c) {
      insertContact(c);
      run('INSERT INTO appointments VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', a.id, a.reference, a.type, a.status, a.requestedDate, a.requestedWindow,
        a.startsAt, a.endsAt, a.postalCode, a.contactId, a.inquiryId, a.assigneeId, a.requestKeyHash, a.requestHash, a.createdAt, a.statusChangedAt);
    },
    findAppointment: (ref) => { const r = one('SELECT * FROM appointments WHERE reference = ?', ref); return r ? toAppointment(r) : null; },
    findAppointmentByKey: (key) => { const r = one('SELECT * FROM appointments WHERE request_key_hash = ?', key); return r ? toAppointment(r) : null; },
    listAppointments: () => all('SELECT * FROM appointments ORDER BY requested_date, created_at').map(toAppointment),
    appointmentsForInquiry: (id) => all('SELECT * FROM appointments WHERE inquiry_id = ?', id).map(toAppointment),
    confirmedBetween: (from, to) => all("SELECT * FROM appointments WHERE status = 'confirmed' AND starts_at < ? AND ends_at > ?", to, from).map(toAppointment),
    updateAppointment: (id, a) => void run('UPDATE appointments SET status = ?, starts_at = ?, ends_at = ?, status_changed_at = ? WHERE id = ?',
      a.status, a.startsAt, a.endsAt, a.statusChangedAt, id),
    deleteAppointment(id) {
      const r = one('SELECT contact_id FROM appointments WHERE id = ?', id);
      run('DELETE FROM appointments WHERE id = ?', id);
      if (r) deleteUnusedContact(r.contact_id);
    },
    insertDocument: (d: DocumentRecord) => void run('INSERT INTO documents VALUES (?,?,?,?,?,?,?,?,?)',
      d.id, d.ownerType, d.ownerId, d.originalName, d.mediaType, d.bytes, d.storageKey, d.scanStatus, d.createdAt),
    documentsFor: (type, id) => all('SELECT * FROM documents WHERE owner_type = ? AND owner_id = ?', type, id).map((r) => ({
      id: r.id, ownerType: r.owner_type, ownerId: r.owner_id, originalName: r.original_name, mediaType: r.media_type,
      bytes: r.bytes, storageKey: r.storage_key, scanStatus: r.scan_status, createdAt: r.created_at,
    })),
    moveDocuments: (draftId, inquiryId) => void run("UPDATE documents SET owner_type = 'inquiry', owner_id = ? WHERE owner_type = 'draft' AND owner_id = ?", inquiryId, draftId),
    deleteDocument: (id) => void run('DELETE FROM documents WHERE id = ?', id),
    totalDocumentBytes: (type) => Number((type
      ? one('SELECT COALESCE(SUM(bytes), 0) AS total FROM documents WHERE owner_type = ?', type)
      : one('SELECT COALESCE(SUM(bytes), 0) AS total FROM documents'))!.total),
    allStorageKeys: () => new Set(all('SELECT storage_key FROM documents').map((r) => r.storage_key as string)),
    compact: () => one('PRAGMA wal_checkpoint(TRUNCATE)')!.busy === 0,
    appendEvent: (e: DomainEvent) => void run('INSERT INTO events VALUES (?,?,?,?,?,?,?)',
      e.id, e.type, e.aggregateType, e.aggregateId, e.actor, JSON.stringify(e.data), e.occurredAt),
    close: () => db.close(),
  };
}
