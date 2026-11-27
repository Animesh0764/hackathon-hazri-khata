/**
 * Money is always stored as integer paise to avoid floating point errors.
 * ₹1 = 100 paise.
 */
export type Paise = number;

export const rupees = (r: number): Paise => Math.round(r * 100);

export const toRupees = (p: Paise): number => p / 100;

/** Indian digit grouping: 1234567 paise → "₹12,345.67", whole rupees print without decimals. */
export function formatINR(p: Paise): string {
  const negative = p < 0;
  const abs = Math.abs(p);
  const whole = Math.floor(abs / 100);
  const fraction = abs % 100;
  const s = String(whole);
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3);
  const grouped = rest ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${last3}` : last3;
  const decimals = fraction ? `.${String(fraction).padStart(2, "0")}` : "";
  return `${negative ? "-" : ""}₹${grouped}${decimals}`;
}
