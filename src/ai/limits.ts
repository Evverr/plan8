// Explicit selection is bounded by the encoded context, not the number of targets.
// Separate safeguards bound generated work even for tiny commands like "duplicate".
export const selectionBytes=256_000;
export const commandBudget=256;
