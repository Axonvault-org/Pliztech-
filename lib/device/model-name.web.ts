/** Browsers do not report an iPhone or Android model name. */
export function deviceModelName(): string | null {
  return null;
}

export function deviceModelHeaders(): Record<string, string> {
  return {};
}
