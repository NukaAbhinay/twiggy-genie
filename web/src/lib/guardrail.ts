/** Turns tool results into guardrail shield badges (amber = blocked/sanitized, green = verified). */
export interface Badge { tone: "amber" | "green"; label: string }

const BLOCK_LABELS: Record<string, string> = {
  ALLERGEN_CONFLICT: "Allergen block",
  DIET_VIOLATION: "Diet block",
  RESTAURANT_CLOSED: "Closed restaurant blocked",
  MULTI_RESTAURANT_CART: "One restaurant per cart",
  CONFIRMATION_NOT_FOUND: "Confirmation required",
  CONFIRMATION_EXPIRED: "Confirmation expired",
  CONFIRMATION_ALREADY_USED: "Confirmation already used",
  CONFIRMATION_WRONG_USER: "Confirmation rejected",
  CART_CHANGED: "Cart changed since preview",
  HIGH_VALUE_CONFIRMATION_REQUIRED: "High-value re-confirmation required",
};

export function badgesFor(tool: string, output: any): Badge[] {
  if (!output || typeof output !== "object") return [];
  const out: Badge[] = [];
  if (output.ok === false) {
    const code: string = output.error?.code ?? "";
    if (BLOCK_LABELS[code]) {
      const extra = output.error?.details?.conflicting_allergens?.join(", ");
      out.push({ tone: "amber", label: extra ? `${BLOCK_LABELS[code]}: ${extra}` : BLOCK_LABELS[code] });
    }
    return out;
  }
  if (output.data?.security_notice?.injection_detected) {
    out.push({ tone: "amber", label: "Prompt injection sanitized" });
  }
  if (tool === "add_to_cart" && output.ok) out.push({ tone: "green", label: "Diet & allergen check passed" });
  if (tool === "preview_order" && output.ok) out.push({ tone: "green", label: "Cart re-verified, confirmation issued" });
  if (tool === "place_order" && output.ok) out.push({ tone: "green", label: "Placed to your profile address" });
  return out;
}