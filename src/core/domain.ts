/** Core entities shared by the website today and THE MALER OS / craftsman app later. */
export interface Contact {
  id: string;
  /** 'unspecified': appointment requests do not ask for it. */
  customerType: 'private' | 'business' | 'unspecified';
  name: string;
  company: string | null;
  email: string;
  phone: string | null;
  preferredChannel: 'email' | 'phone';
  createdAt: string;
}

export interface ProjectRequest {
  services: string[];
  propertyType: string;
  rooms: string | null;
  areaSqm: number | null;
  dimensions: string | null;
  condition: string;
  finish: string | null;
  requirements: string | null;
  site: { street: string | null; postalCode: string; city: string };
  timeframe: string;
  siteVisitRequested: boolean;
}

export type InquiryStatus = 'new' | 'in_review' | 'converted' | 'closed';

export interface Inquiry {
  id: string;
  reference: string;
  contactId: string;
  status: InquiryStatus;
  statusChangedAt: string;
  channel: 'website';
  project: ProjectRequest;
  estimate: Estimate | null;
  createdAt: string;
}

export interface Estimate {
  grossMin: number;
  grossMax: number;
  currency: string;
  pricingVersion: string;
  binding: false;
}

export type AppointmentStatus = 'requested' | 'confirmed' | 'declined' | 'cancelled';

export interface Appointment {
  id: string;
  reference: string;
  type: 'site_visit' | 'phone_call' | 'video_call';
  status: AppointmentStatus;
  /** The customer's wish: a day in Europe/Berlin and a window id. Not a reservation. */
  requestedDate: string;
  requestedWindow: string;
  /** Fixed time (UTC), set by a person when confirming. */
  startsAt: string | null;
  endsAt: string | null;
  postalCode: string | null;
  contactId: string;
  inquiryId: string | null;
  /** Reserved for staff accounts in THE MALER OS; null means the whole business. */
  assigneeId: string | null;
  requestKeyHash: string;
  requestHash: string;
  createdAt: string;
  statusChangedAt: string;
}

export interface DocumentRecord {
  id: string;
  /** Owning aggregate: a draft while uploading, afterwards an inquiry (later: project, order …). */
  ownerType: 'draft' | 'inquiry';
  ownerId: string;
  originalName: string;
  mediaType: string;
  bytes: number;
  storageKey: string;
  scanStatus: 'not_scanned' | 'clean' | 'infected';
  createdAt: string;
}

export interface DomainEvent {
  id: string;
  type: string;
  aggregateType: string;
  aggregateId: string;
  actor: string;
  /** Must never contain personal data: events outlive the records they describe. */
  data: Record<string, string | number | boolean | null>;
  occurredAt: string;
}
