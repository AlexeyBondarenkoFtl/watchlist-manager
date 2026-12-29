export function yearText(event: Event): string {
  const input = event.currentTarget;
  if (!(input instanceof HTMLInputElement)) {
    return "";
  }
  const next = input.value.replace(/\D/gu, "").slice(0, 4);
  input.value = next;
  return next;
}
