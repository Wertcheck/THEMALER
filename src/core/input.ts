/** Reads untrusted form values; shared by every module that accepts input from outside. */
import type { FieldErrors } from './errors.ts';

const EMAIL = /^[^\s@<>()",;:\\]+@[^\s@<>()",;:\\]+\.[^\s@<>()",;:\\]{2,}$/;
const PHONE = /^\+?[0-9 ()/.-]{6,30}$/;

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export const isEmail = (value: string) => value.length <= 254 && EMAIL.test(value);
export const isPhone = (value: string) => value.length <= 30 && PHONE.test(value) && value.replace(/\D/g, '').length >= 5;

/** German notation: "1.250,5" and "1.250" are above a thousand, "84,5" and "84.5" are not. NaN if it is no number. */
export function parseDecimal(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string' || !value.trim()) return NaN;
  const text = value.trim();
  if (/^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(text)) return Number(text.replaceAll('.', '').replace(',', '.'));
  return /^\d+([.,]\d+)?$/.test(text) ? Number(text.replace(',', '.')) : NaN;
}

/** Square metres with one decimal; null if there is no usable value. */
export function readArea(value: unknown): number | null {
  const n = parseDecimal(value);
  return n >= 1 && n <= 100_000 ? Math.round(n * 10) / 10 : null;
}

export function fieldReader(body: Record<string, unknown>, errors: FieldErrors) {
  const text = (key: string, max: number, required?: string): string | null => {
    const value = body[key];
    // Strip control characters; keep tab and newline for free text.
    const clean = typeof value === 'string' ? value.replace(/\p{Surrogate}/gu, '\ufffd').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '').trim() : '';
    if (!clean) {
      if (required) errors[key] = required;
      return null;
    }
    if (clean.length > max) errors[key] = `Bitte höchstens ${max} Zeichen.`;
    return clean;
  };
  return {
    text,
    oneOf(key: string, options: readonly { id: string }[], message: string): string {
      const value = body[key];
      if (typeof value === 'string' && options.some((o) => o.id === value)) return value;
      errors[key] = message;
      return '';
    },
    email(): string {
      const email = text('email', 254, 'Bitte geben Sie Ihre E-Mail-Adresse an.') ?? '';
      // Length first: the pattern must never run on an oversized value.
      if (email && email.length <= 254 && !isEmail(email)) errors.email = 'Bitte prüfen Sie die E-Mail-Adresse.';
      return email;
    },
    phone(required?: string): string | null {
      const phone = text('phone', 30, required);
      if (phone && phone.length <= 30 && !isPhone(phone)) errors.phone = 'Bitte prüfen Sie die Telefonnummer.';
      return phone;
    },
    postalCode(message: string): string {
      const code = text('postalCode', 5, message) ?? '';
      if (code && !/^\d{5}$/.test(code)) errors.postalCode = 'Die Postleitzahl hat fünf Ziffern.';
      return code;
    },
  };
}
