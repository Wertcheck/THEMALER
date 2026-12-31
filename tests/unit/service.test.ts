import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { publicVisitor, PermissionError, systemActor } from '../../src/core/identity.ts';
import { uploadLimits } from '../../src/core/catalog.ts';
import { diskFileStore } from '../../src/infra/disk-files.ts';
import { openSqliteStore } from '../../src/infra/sqlite-store.ts';
import { ServiceError } from '../../src/core/errors.ts';
import { createInquiryService } from '../../src/modules/inquiries/service.ts';
import { jpegWithGps, operator, pdf, setup, testPricing, validInquiry } from '../helpers.ts';

const rejects = (promise: Promise<unknown>, code: string) =>
  assert.rejects(promise, (e: unknown) => e instanceof ServiceError && e.code === code);

test('submission stores structured records, links files and records an event', async (t) => {
  const c = setup({ pricing: testPricing });
  t.after(c.cleanup);
  const draft = c.service.createDraft();
  await c.service.addFile(draft.draftId, draft.token, '../../etc/pass\0wd.pdf', pdf());
  const result = c.service.submit(validInquiry(), { id: draft.draftId, token: draft.token });
  assert.match(result.reference, /^TM-\d{6}-[0-9A-F]{8}$/);
  assert.equal(result.estimate!.binding, false);
  const { inquiry, contact, documents } = c.service.get(operator, result.reference);
  assert.equal(contact!.email, 'test@example.org');
  assert.equal(inquiry.status, 'new');
  assert.equal(documents.length, 1);
  assert.equal(documents[0]!.originalName, '....etcpasswd.pdf');
  assert.equal(documents[0]!.scanStatus, 'not_scanned');
  assert.notEqual(documents[0]!.storageKey, documents[0]!.originalName);
});

test('a repeated submit returns the same reference', async (t) => {
  const c = setup();
  t.after(c.cleanup);
  const d = c.service.createDraft();
  const draft = { id: d.draftId, token: d.token };
  const first = c.service.submit(validInquiry(), draft);
  const second = c.service.submit(validInquiry(), draft);
  assert.equal(second.reference, first.reference);
  assert.equal(second.duplicate, true);
  assert.throws(() => c.service.submit({ ...validInquiry(), email: 'neu@example.org' }, draft), (e: any) => e.status === 409 && e.code === 'already_received' && e.message.includes(first.reference));
  assert.equal(c.service.list(operator).length, 1);
  await rejects(c.service.addFile(d.draftId, d.token, 'late.pdf', pdf()), 'already_submitted');
  await rejects(c.service.removeFile(d.draftId, d.token, 'x'), 'already_submitted');
});

test('drafts require their token and expire after 24 hours', async (t) => {
  let time = new Date('2026-05-01T10:00:00Z');
  const c = setup({ now: () => time });
  t.after(c.cleanup);
  const d = c.service.createDraft();
  await rejects(c.service.addFile(d.draftId, 'wrong-token-wrong-token', 'a.pdf', pdf()), 'draft_not_found');
  time = new Date('2026-05-02T10:00:01Z');
  await rejects(c.service.addFile(d.draftId, d.token, 'a.pdf', pdf()), 'draft_not_found');
});

test('upload limits hold, including for parallel uploads, and rejected data is not kept', async (t) => {
  const c = setup();
  t.after(c.cleanup);
  const d = c.service.createDraft();
  await rejects(c.service.addFile(d.draftId, d.token, 'x.html', Buffer.from('<html><script>1</script></html>')), 'unsupported_type');
  await rejects(c.service.addFile(d.draftId, d.token, 'x.jpg', jpegWithGps().subarray(0, 30)), 'malformed_file');
  const results = await Promise.allSettled(Array.from({ length: uploadLimits.maxFiles + 3 }, (_, i) => c.service.addFile(d.draftId, d.token, `${i}.pdf`, pdf())));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, uploadLimits.maxFiles);
  assert.equal(c.storedFiles().length, uploadLimits.maxFiles);
});

test('total size and storage quota', async (t) => {
  const c = setup({ quota: 400 }); // drafts may use a quarter
  t.after(c.cleanup);
  const d = c.service.createDraft();
  await c.service.addFile(d.draftId, d.token, 'a.pdf', pdf());
  await c.service.addFile(d.draftId, d.token, 'b.pdf', pdf());
  await rejects(c.service.addFile(d.draftId, d.token, 'c.pdf', pdf()), 'storage_full');
  const big = Buffer.alloc(uploadLimits.maxTotalBytes + 1);
  pdf().copy(big);
  await rejects(c.service.addFile(d.draftId, d.token, 'big.pdf', big), 'total_too_large');
  assert.equal(c.storedFiles().length, 2);
});

test('reading and deleting require the operator role; AI agents get no implicit rights', async (t) => {
  const c = setup();
  t.after(c.cleanup);
  const { reference } = c.service.submit(validInquiry());
  for (const actor of [publicVisitor, systemActor, { id: 'agent', role: 'ai_agent' as const }]) {
    assert.throws(() => c.service.list(actor), PermissionError);
    assert.throws(() => c.service.get(actor, reference), PermissionError);
    assert.throws(() => c.service.setStatus(actor, reference, 'closed'), PermissionError);
    await assert.rejects(c.service.delete(actor, reference), PermissionError);
  }
});

test('erasure removes inquiry, contact and files', async (t) => {
  const c = setup();
  t.after(c.cleanup);
  const d = c.service.createDraft();
  await c.service.addFile(d.draftId, d.token, 'a.pdf', pdf());
  const { reference } = c.service.submit(validInquiry(), { id: d.draftId, token: d.token });
  const { contact } = c.service.get(operator, reference);
  await c.service.delete(operator, reference);
  assert.equal(c.store.getContact(contact!.id), null);
  assert.equal(c.store.getDraft(d.draftId), null);
  assert.equal(c.storedFiles().length, 0);
});

test('purge deletes abandoned drafts and old unconverted inquiries only', async (t) => {
  let time = new Date('2026-01-01T00:00:00Z');
  const c = setup({ now: () => time, retentionDays: 30 });
  t.after(c.cleanup);
  const abandoned = c.service.createDraft();
  await c.service.addFile(abandoned.draftId, abandoned.token, 'a.pdf', pdf());
  const stale = c.service.submit(validInquiry()).reference;
  const won = c.service.submit(validInquiry()).reference;
  const forgotten = c.service.submit(validInquiry()).reference;
  c.service.setStatus(operator, forgotten, 'in_review');
  c.service.setStatus(operator, won, 'converted');
  time = new Date('2026-03-01T00:00:00Z');
  const fresh = c.service.submit(validInquiry()).reference;
  assert.deepEqual(await c.service.purge(systemActor), { drafts: 1, inquiries: 2, failed: 0 });
  assert.deepEqual(c.service.list(operator).map((i) => i.reference).sort(), [won, fresh].sort());
  assert.ok(!c.service.list(operator).some((i) => i.reference === stale));
  assert.equal(c.storedFiles().length, 0);
});

test('a failing notification keeps the inquiry', async (t) => {
  const c = setup({ notifier: { inquiryReceived: async () => { throw new Error('down'); }, appointmentRequested: async () => {} } });
  t.after(c.cleanup);
  assert.ok(c.service.submit(validInquiry()).reference);
  await new Promise((r) => setImmediate(r));
  assert.equal(c.service.list(operator).length, 1);
});

test('erased data does not stay in the database journal', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'themaler-wal-'));
  const path = join(dir, 'db.sqlite');
  const store = openSqliteStore(path);
  t.after(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });
  const service = createInquiryService({ store, files: diskFileStore(join(dir, 'u')), notifier: { inquiryReceived: async () => {}, appointmentRequested: async () => {} }, pricing: testPricing, retentionDays: 1 });
  const { reference } = service.submit({ ...validInquiry(), email: 'erase-me@example.org' });
  await service.delete(operator, reference);
  for (const file of readdirSync(dir).filter((f) => f.startsWith('db.sqlite'))) {
    assert.ok(!readFileSync(join(dir, file)).includes('erase-me@example.org'), file);
  }
});

test('one broken file does not stop the purge; orphaned files are swept', async (t) => {
  let time = new Date();
  const c = setup({ now: () => time, retentionDays: 1 });
  t.after(c.cleanup);
  const d = c.service.createDraft();
  await c.service.addFile(d.draftId, d.token, 'a.pdf', pdf());
  const [key] = c.storedFiles();
  rmSync(join(c.uploads, key!));
  mkdirSync(join(c.uploads, key!)); // removing a directory without "recursive" fails
  c.service.submit(validInquiry());
  writeFileSync(join(c.uploads, '00000000-0000-0000-0000-000000000000'), 'orphan');
  time = new Date(Date.now() + 3 * 86_400_000);
  const result = await c.service.purge(systemActor);
  assert.equal(result.inquiries, 1);
  assert.ok(result.failed >= 1);
  assert.ok(!c.storedFiles().includes('00000000-0000-0000-0000-000000000000'));
});

test('an invalid retention period never purges anything', async (t) => {
  const c = setup({ retentionDays: 0 });
  t.after(c.cleanup);
  c.service.submit(validInquiry());
  await assert.rejects(c.service.purge(systemActor), /mindestens 1/);
  assert.equal(c.service.list(operator).length, 1);
});
