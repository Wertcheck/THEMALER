/** Deterministic, configurable price logic. No figure is ever produced without validated parameters. */
import type { Estimate } from '../../core/domain.ts';

export interface PricingConfig {
  version: string;
  validated: boolean;
  validatedBy: string | null;
  validatedAt: string | null;
  currency: string;
  vatRate: number;
  rangeSpread: number;
  conditionFactors: Record<string, number | null>;
  services: Record<string, { netPerSqm: number | null; netMinimum: number | null }>;
}

export interface EstimateRequest { services: string[]; areaSqm: number | null; condition: string }

const positive = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

/** Returns null whenever an honest figure cannot be derived; a human then calculates. */
export function estimate(config: PricingConfig, request: EstimateRequest): Estimate | null {
  if (config.validated !== true || !config.validatedBy || !config.validatedAt) return null;
  if (!(config.vatRate >= 0 && config.vatRate < 1)) return null;
  if (!(config.rangeSpread >= 0 && config.rangeSpread < 1)) return null;
  // One area value cannot be split across several services without guessing.
  if (request.services.length !== 1 || !positive(request.areaSqm)) return null;
  const rate = config.services[request.services[0]!];
  const factor = config.conditionFactors[request.condition];
  if (!rate || !positive(rate.netPerSqm) || !positive(rate.netMinimum) || !positive(factor)) return null;

  const net = Math.max(rate.netMinimum, rate.netPerSqm * request.areaSqm * factor);
  const gross = net * (1 + config.vatRate);
  return {
    grossMin: Math.floor((gross * (1 - config.rangeSpread)) / 10) * 10,
    grossMax: Math.ceil((gross * (1 + config.rangeSpread)) / 10) * 10,
    currency: config.currency,
    pricingVersion: config.version,
    binding: false,
  };
}
