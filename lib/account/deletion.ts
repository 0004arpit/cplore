/**
 * Account deletion validation logic.
 */

export function validateDeletionConfirmation(
  confirmInput: string | null | undefined,
  linkedHandle: string | null | undefined
): boolean {
  if (!confirmInput || typeof confirmInput !== "string") {
    return false;
  }
  const input = confirmInput.trim();
  if (linkedHandle && linkedHandle.trim()) {
    return input.toLowerCase() === linkedHandle.trim().toLowerCase();
  }
  return input === "DELETE";
}
