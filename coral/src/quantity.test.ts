import { describe, expect, it } from 'vitest';
import { cpuText, memoryText, parseQuantity, quantityText } from './quantity';

describe('parseQuantity', () => {
  it('reads CPU in cores, keeping decimals', () => {
    expect(parseQuantity('250m')).toBeCloseTo(0.25);
    expect(parseQuantity('1.5')).toBe(1.5);
    expect(parseQuantity('0.5')).toBe(0.5);
    expect(parseQuantity(2)).toBe(2);
    expect(parseQuantity('1234567n')).toBeCloseTo(0.001234567);
    expect(parseQuantity('500u')).toBeCloseTo(0.0005);
  });

  it('reads memory in bytes, binary and decimal', () => {
    expect(parseQuantity('1.5Gi')).toBe(1.5 * 2 ** 30);
    expect(parseQuantity('512Mi')).toBe(512 * 2 ** 20);
    expect(parseQuantity('64Ki')).toBe(64 * 1024);
    expect(parseQuantity('123M')).toBe(123e6);
    expect(parseQuantity('1k')).toBe(1000);
    expect(parseQuantity('128974848')).toBe(128974848);
    expect(parseQuantity('129e6')).toBe(129e6);
    expect(parseQuantity('1Ti')).toBe(2 ** 40);
  });

  it('is undefined for what is not a quantity', () => {
    expect(parseQuantity(undefined)).toBeUndefined();
    expect(parseQuantity(null)).toBeUndefined();
    expect(parseQuantity('')).toBeUndefined();
    expect(parseQuantity('lots')).toBeUndefined();
    expect(parseQuantity('1Xi')).toBeUndefined();
    expect(parseQuantity(Number.NaN)).toBeUndefined();
  });
});

describe('cpuText', () => {
  it('writes whole millicores, as kubectl does', () => {
    expect(cpuText(0.25)).toBe('250m');
    expect(cpuText(1.5)).toBe('1500m');
    expect(cpuText(0.0004)).toBe('0m');
    expect(cpuText(0)).toBe('0m');
  });
});

describe('memoryText', () => {
  it('uses the largest readable binary unit', () => {
    expect(memoryText(1.5 * 2 ** 30)).toBe('1.5Gi');
    expect(memoryText(1.25 * 2 ** 30)).toBe('1.25Gi');
    expect(memoryText(16 * 2 ** 30)).toBe('16Gi');
    expect(memoryText(512 * 2 ** 20)).toBe('512Mi');
    expect(memoryText(123e6)).toBe('117Mi');
    expect(memoryText(2048)).toBe('2Ki');
    expect(memoryText(512)).toBe('512');
  });
});

describe('quantityText', () => {
  it('writes a request and a recommendation alike', () => {
    expect(quantityText('0.5', 'cpu')).toBe('500m');
    expect(quantityText('500m', 'cpu')).toBe('500m');
    expect(quantityText(1, 'cpu')).toBe('1000m');
    expect(quantityText('1Gi', 'memory')).toBe('1Gi');
    expect(quantityText('1073741824', 'memory')).toBe('1Gi');
  });

  it('is undefined when there is nothing to write', () => {
    expect(quantityText(undefined, 'cpu')).toBeUndefined();
    expect(quantityText('', 'memory')).toBeUndefined();
  });
});
