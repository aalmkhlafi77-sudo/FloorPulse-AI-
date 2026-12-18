import { PricingInput, PricingSummary } from '../../types';
import { isFiniteNonNegative, round2, ValidationResult } from '../cutting/cuttingEngine';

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
 * Computes consistent 2-decimal rounded pricing separating purchased roll area
 * (material) from net installed floor area (underlay + installation).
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

  const materialCost = round2(input.orderedAreaM2 * input.materialPricePerM2);
  const underlayCost = round2(input.netAreaM2 * input.underlayPricePerM2);
  const installCost = round2(input.netAreaM2 * input.installPricePerM2);
  const extrasCost = round2(underlayCost + installCost);
  const transportCost = round2(input.transportCost);

  const rawBeforeDiscount = round2(materialCost + extrasCost + transportCost);
  const appliedDiscount = round2(Math.min(rawBeforeDiscount, Math.max(0, input.discountAmount)));
  if (input.discountAmount > rawBeforeDiscount) {
    warnings.push('تم تقييد الخصم ليطابق إجمالي العرض قبل الضريبة.');
  }

  const subtotalBeforeTax = round2(Math.max(0, rawBeforeDiscount - appliedDiscount));
  const vatAmount = round2(subtotalBeforeTax * (input.vatRatePct / 100));
  const grandTotal = round2(subtotalBeforeTax + vatAmount);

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
