import { PricingInput, PricingSummary } from '../../types';
import { isFiniteNonNegative, ValidationResult } from '../cutting/cuttingEngine';

/**
 * Exact decimal Half-Up rounding to 2 decimal places (currency/SAR).
 * Eliminates IEEE 754 binary noise such as `13.70 * 0.15 = 2.0549999999999997`
 * so 15% VAT on 13.70 reliably yields `2.06` (grand total `15.76`).
 */
export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const sign = value < 0 ? -1 : 1;
  const abs = Math.abs(value);
  if (abs === 0) return 0;
  if (abs >= 1e14) {
    return sign * (Math.round((abs + 1e-9) * 100) / 100);
  }
  const fixed = abs.toFixed(10);
  const dot = fixed.indexOf('.');
  const intPart = dot === -1 ? fixed : fixed.slice(0, dot);
  const fracPart = dot === -1 ? '000' : fixed.slice(dot + 1);
  const cents = BigInt(intPart) * 100n + BigInt(fracPart.slice(0, 2));
  const thirdDigit = Number(fracPart[2] ?? '0');
  const roundedCents = thirdDigit >= 5 ? cents + 1n : cents;
  return sign * (Number(roundedCents) / 100);
}

export function validatePricingInput(values: {
  materialPricePerM2: number;
  underlayPricePerM2: number;
  installPricePerM2: number;
  transportCost: number;
  discountAmount: number;
  vatRatePct: number;
}): ValidationResult<void> {
  if (!isFiniteNonNegative(values.materialPricePerM2)) {
    return { ok: false, error: 'سعر المتر للخامة يجب أن يكون رقماً صالحاً غير سالب.' };
  }
  if (!isFiniteNonNegative(values.underlayPricePerM2)) {
    return { ok: false, error: 'سعر اللباد للمتر يجب أن يكون رقماً صالحاً غير سالب.' };
  }
  if (!isFiniteNonNegative(values.installPricePerM2)) {
    return { ok: false, error: 'سعر التركيب للمتر يجب أن يكون رقماً صالحاً غير سالب.' };
  }
  if (!isFiniteNonNegative(values.transportCost)) {
    return { ok: false, error: 'تكلفة النقل لا يمكن أن تكون سالبة أو غير صالحة.' };
  }
  if (!isFiniteNonNegative(values.discountAmount)) {
    return { ok: false, error: 'قيمة الخصم لا يمكن أن تكون سالبة أو غير صالحة.' };
  }
  if (!isFiniteNonNegative(values.vatRatePct) || values.vatRatePct > 100) {
    return { ok: false, error: 'نسبة الضريبة يجب أن تكون بين 0% و 100%.' };
  }
  return { ok: true };
}

/**
 * Computes consistent 2-decimal Half-Up rounded pricing separating purchased
 * roll area (material) from net installed floor area (underlay + installation).
 */
export function calculatePricing(input: PricingInput): PricingSummary {
  const warnings: string[] = [];

  if (!input.hasRooms || input.netAreaM2 <= 0) {
    if (input.transportCost > 0) {
      warnings.push('لا توجد غرف مضافة؛ لا يُحتسب النقل كعرض تجاري منفرد لمشروع فارغ.');
    }
    return {
      materialCost: 0,
      underlayCost: 0,
      installCost: 0,
      extrasCost: 0,
      transportCost: 0,
      discountAmount: 0,
      subtotalBeforeTax: 0,
      vatAmount: 0,
      grandTotal: 0,
      warnings,
    };
  }

  const materialCost =
    input.materialCostOverride !== undefined
      ? roundCurrency(Math.max(0, input.materialCostOverride))
      : roundCurrency(input.orderedAreaM2 * input.materialPricePerM2);
  const underlayCost = roundCurrency(input.netAreaM2 * input.underlayPricePerM2);
  const installCost = roundCurrency(input.netAreaM2 * input.installPricePerM2);
  const extraFixed = roundCurrency(Math.max(0, input.extraFixedCost ?? 0));
  const extrasCost = roundCurrency(underlayCost + installCost + extraFixed);
  const transportCost = roundCurrency(input.transportCost);

  const rawBeforeDiscount = roundCurrency(materialCost + extrasCost + transportCost);
  const appliedDiscount = roundCurrency(Math.min(rawBeforeDiscount, Math.max(0, input.discountAmount)));
  if (input.discountAmount > rawBeforeDiscount) {
    warnings.push('تم تقييد الخصم ليطابق إجمالي العرض قبل الضريبة.');
  }

  const subtotalBeforeTax = roundCurrency(Math.max(0, rawBeforeDiscount - appliedDiscount));
  const vatAmount = roundCurrency((subtotalBeforeTax * input.vatRatePct) / 100);
  const grandTotal = roundCurrency(subtotalBeforeTax + vatAmount);

  return {
    materialCost,
    underlayCost,
    installCost,
    extrasCost,
    transportCost,
    discountAmount: appliedDiscount,
    subtotalBeforeTax,
    vatAmount,
    grandTotal,
    warnings,
  };
}
