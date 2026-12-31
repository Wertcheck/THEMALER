/** Persistence and integration boundaries. Swap implementations without touching business logic. */
import type { Appointment, Contact, DocumentRecord, DomainEvent, Inquiry, InquiryStatus } from './domain.ts';

export interface Draft { id: string; tokenHash: string; createdAt: string; inquiryId: string | null }

export interface Store {
  transaction<T>(work: () => T): T;
  insertDraft(draft: Draft): void;
  getDraft(id: string): Draft | null;
  consumeDraft(id: string, inquiryId: string): void;
  deleteDraft(id: string): void;
  draftsCreatedBefore(iso: string): Draft[];
  insertInquiry(inquiry: Inquiry, contact: Contact): void;
  getInquiry(id: string): Inquiry | null;
  findInquiry(reference: string): Inquiry | null;
  listInquiries(): Inquiry[];
  getContact(id: string): Contact | null;
  setInquiryStatus(id: string, status: InquiryStatus, changedAt: string): void;
  deleteInquiry(id: string): void;
  insertAppointment(appointment: Appointment, contact: Contact): void;
  findAppointment(reference: string): Appointment | null;
  findAppointmentByKey(requestKeyHash: string): Appointment | null;
  listAppointments(): Appointment[];
  appointmentsForInquiry(inquiryId: string): Appointment[];
  /** Confirmed appointments overlapping the half-open interval [from, to). */
  confirmedBetween(from: string, to: string): Appointment[];
  updateAppointment(id: string, change: Pick<Appointment, 'status' | 'startsAt' | 'endsAt' | 'statusChangedAt'>): void;
  /** Also removes the contact unless something else uses it. */
  deleteAppointment(id: string): void;
  insertDocument(document: DocumentRecord): void;
  documentsFor(ownerType: DocumentRecord['ownerType'], ownerId: string): DocumentRecord[];
  moveDocuments(draftId: string, inquiryId: string): void;
  deleteDocument(id: string): void;
  totalDocumentBytes(ownerType?: DocumentRecord['ownerType']): number;
  allStorageKeys(): Set<string>;
  /** Removes erased data from journal files. False while another process is reading. */
  compact(): boolean;
  appendEvent(event: DomainEvent): void;
}

export const COMPACT_LATER = 'Gelöscht; Reste in der Journaldatei verschwinden erst, wenn kein anderer Prozess mehr liest (stündlicher Löschlauf oder "purge").';

export interface FileStore {
  save(data: Buffer): Promise<string>;
  remove(storageKey: string): Promise<void>;
  /** Keys of files last written before the given time. */
  listOlderThan(time: number): Promise<string[]>;
}

export interface Notifier {
  /** Receives identifiers only, never personal data. */
  inquiryReceived(reference: string): Promise<void>;
  appointmentRequested(reference: string): Promise<void>;
}
