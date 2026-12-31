/** Single source of truth for selectable values. Website, API, THE MALER OS and app share these ids. */
export interface Option { id: string; label: string; hint?: string }

export const services = [
  { id: 'interior', label: 'Innenanstrich', hint: 'Wände und Decken', icon: 'roller' },
  { id: 'facade', label: 'Fassadenarbeiten', hint: 'Schutz und Gestaltung außen', icon: 'house' },
  { id: 'wallpaper', label: 'Tapezierarbeiten', hint: 'Vlies, Raufaser, Designtapete', icon: 'sheet' },
  { id: 'lacquer', label: 'Lackierarbeiten', hint: 'Türen, Fenster, Holz, Metall', icon: 'brush' },
  { id: 'coating', label: 'Boden & Oberflächen', hint: 'Beschichtungen und Versiegelung', icon: 'layers' },
  { id: 'other', label: 'Individuelle Leistung', hint: 'Sondertechniken und mehr', icon: 'diamond' },
] as const satisfies readonly (Option & { icon: string })[];

export const propertyTypes = [
  { id: 'flat', label: 'Wohnung' },
  { id: 'house', label: 'Haus' },
  { id: 'commercial', label: 'Gewerbefläche' },
  { id: 'multi', label: 'Mehrfamilienhaus / Anlage' },
  { id: 'other', label: 'Anderes Objekt' },
] as const satisfies readonly Option[];

export const surfaceConditions = [
  { id: 'good', label: 'Gut – nur neuer Anstrich' },
  { id: 'worn', label: 'Gebrauchsspuren, kleine Risse' },
  { id: 'damaged', label: 'Schäden, abblätternd oder feucht' },
  { id: 'unknown', label: 'Weiß ich nicht' },
] as const satisfies readonly Option[];

export const timeframes = [
  { id: 'asap', label: 'So bald wie möglich' },
  { id: '1-3m', label: 'In 1 bis 3 Monaten' },
  { id: '3-6m', label: 'In 3 bis 6 Monaten' },
  { id: 'flexible', label: 'Flexibel / noch offen' },
] as const satisfies readonly Option[];

export const customerTypes = [
  { id: 'private', label: 'Privat' },
  { id: 'business', label: 'Geschäftlich' },
] as const satisfies readonly Option[];

export const contactPreferences = [
  { id: 'email', label: 'E-Mail' },
  { id: 'phone', label: 'Telefon' },
] as const satisfies readonly Option[];

/** Video consultation is prepared but stays off until it is enabled in config/appointments.json. */
export const appointmentTypes = [
  { id: 'site_visit', label: 'Vor-Ort-Besichtigung', hint: 'Wir sehen uns die Flächen bei Ihnen an.' },
  { id: 'phone_call', label: 'Telefonische Beratung', hint: 'Wir rufen Sie an.' },
  { id: 'video_call', label: 'Digitale Beratung', hint: 'Gespräch per Video.' },
] as const satisfies readonly Option[];

export const uploadLimits = {
  maxFiles: 10,
  maxFileBytes: 10 * 1024 * 1024,
  maxTotalBytes: 40 * 1024 * 1024,
  accept: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'],
} as const;

export type ServiceId = (typeof services)[number]['id'];
