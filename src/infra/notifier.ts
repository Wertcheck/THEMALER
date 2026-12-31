import type { Notifier } from '../core/ports.ts';

/** Posts only the reference number to an optional webhook (e.g. mail relay or chat). */
export function createNotifier(webhookUrl: string | undefined, log: (message: string) => void): Notifier {
  const send = async (event: string, reference: string) => {
    if (!webhookUrl) {
      log(`${event}: ${reference} (keine Benachrichtigung konfiguriert)`);
      return;
    }
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ event, reference }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`webhook responded ${response.status}`);
  };
  return {
    inquiryReceived: (reference) => send('inquiry.received', reference),
    appointmentRequested: (reference) => send('appointment.requested', reference),
  };
}
