import { requireOptionalNativeModule } from 'expo-modules-core';

const MODEL_LIMIT = 50;

function clean(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

/** Marketing name the phone reports, such as "iPhone 12 Pro Max" or "Pixel 7". */
export function deviceModelName(): string | null {
  try {
    const native = requireOptionalNativeModule<{
      modelName?: string | null;
      brand?: string | null;
      manufacturer?: string | null;
      osName?: string | null;
    }>('ExpoDevice');
    if (!native) return null;

    const model = clean(native.modelName);
    if (!model) return null;

    const os = clean(native.osName).toLowerCase();
    const brand = clean(native.brand) || clean(native.manufacturer);
    const labeled =
      os !== 'ios' &&
      os !== 'ipados' &&
      brand &&
      !model.toLowerCase().startsWith(brand.toLowerCase())
        ? `${brand} ${model}`
        : model;

    return labeled.slice(0, MODEL_LIMIT);
  } catch {
    return null;
  }
}

export function deviceModelHeaders(): Record<string, string> {
  const model = deviceModelName();
  return model ? { 'x-device-model': model } : {};
}
