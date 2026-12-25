import { Quantity } from './kube';

/*
 * Kubernetes quantities. Headlamp's own unit parsers drop decimals ('1.5' CPU reads as 1), so the
 * plugin parses them here: one number in base units, cores for CPU and bytes for memory.
 */

const SUFFIXES: Record<string, number> = {
  n: 1e-9,
  u: 1e-6,
  m: 1e-3,
  '': 1,
  k: 1e3,
  M: 1e6,
  G: 1e9,
  T: 1e12,
  P: 1e15,
  E: 1e18,
  Ki: 2 ** 10,
  Mi: 2 ** 20,
  Gi: 2 ** 30,
  Ti: 2 ** 40,
  Pi: 2 ** 50,
  Ei: 2 ** 60,
};

const FORM = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)(Ki|Mi|Gi|Ti|Pi|Ei|[numkMGTPE])?$/;

/** A quantity in base units (cores, bytes), or undefined when it is missing or not a quantity. */
export function parseQuantity(value?: Quantity | null): number | undefined {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined;
  }
  const match = FORM.exec((value ?? '').trim());
  if (!match) {
    return undefined;
  }
  return Number(match[1]) * SUFFIXES[match[2] ?? ''];
}

function trimmed(value: number, places: number): string {
  return String(Number(value.toFixed(places)));
}

/** CPU as kubectl shows it: whole millicores. */
export function cpuText(cores: number): string {
  return `${Math.round(cores * 1000)}m`;
}

/** Memory in the largest binary unit that keeps it readable: Gi, Mi or Ki. */
export function memoryText(bytes: number): string {
  if (bytes >= 2 ** 30) {
    return `${trimmed(bytes / 2 ** 30, 2)}Gi`;
  }
  if (bytes >= 2 ** 20) {
    return `${Math.round(bytes / 2 ** 20)}Mi`;
  }
  if (bytes >= 2 ** 10) {
    return `${Math.round(bytes / 2 ** 10)}Ki`;
  }
  return `${Math.round(bytes)}`;
}

/** A written quantity in the plugin's form, so a request and a recommendation read alike. */
export function quantityText(
  value: Quantity | undefined | null,
  resource: 'cpu' | 'memory'
): string | undefined {
  const parsed = parseQuantity(value);
  if (parsed === undefined) {
    return undefined;
  }
  return resource === 'cpu' ? cpuText(parsed) : memoryText(parsed);
}
