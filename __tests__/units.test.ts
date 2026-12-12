import { compatibleUnits, convert, formatQty, isUnit, parseQuantity, qtyToInput, UNITS } from '../src/domain/units';

describe('convert', () => {
  it('converts within the same dimension', () => {
    expect(convert(1, 'kg', 'g')).toBe(1000);
    expect(convert(250, 'g', 'kg')).toBe(0.25);
    expect(convert(1, 'l', 'ml')).toBe(1000);
    expect(convert(2, 'taza', 'ml')).toBe(480);
    expect(convert(3, 'cdta', 'cda')).toBe(1);
    expect(convert(1, 'docena', 'u')).toBe(12);
    expect(convert(6, 'u', 'docena')).toBe(0.5);
    expect(convert(1, 'lb', 'g')).toBeCloseTo(453.59237, 6);
    expect(convert(16, 'oz', 'lb')).toBeCloseTo(1, 9);
  });
  it('refuses weight↔volume without density and count↔anything', () => {
    expect(convert(1, 'taza', 'g')).toBeNull();
    expect(convert(1, 'kg', 'l')).toBeNull();
    expect(convert(1, 'u', 'g', 1)).toBeNull();
    expect(convert(1, 'g', 'docena', 1)).toBeNull();
    expect(convert(1, 'taza', 'g', 0)).toBeNull();
    expect(convert(1, 'taza', 'g', -1)).toBeNull();
    expect(convert(NaN, 'g', 'kg')).toBeNull();
  });
  it('uses density (g/ml) both ways', () => {
    const flour = 120 / 240; // 1 cup = 120 g
    expect(convert(1, 'taza', 'g', flour)).toBeCloseTo(120, 9);
    expect(convert(2, 'taza', 'kg', flour)).toBeCloseTo(0.24, 9);
    expect(convert(120, 'g', 'taza', flour)).toBeCloseTo(1, 9);
    expect(convert(1, 'kg', 'taza', flour)).toBeCloseTo(1000 / 120, 9);
    expect(convert(1, 'cda', 'g', flour)).toBeCloseTo(7.5, 9);
  });
  it('round trip is stable for every pair of compatible units', () => {
    for (const a of UNITS) for (const b of UNITS) {
      const v = convert(3.7, a.code, b.code, 0.8);
      if (v === null) continue;
      expect(convert(v, b.code, a.code, 0.8)).toBeCloseTo(3.7, 9);
    }
  });
});

describe('compatibleUnits', () => {
  it('lists same-dimension units, or all weight+volume with a density', () => {
    expect(compatibleUnits('kg', null)).toEqual(['g', 'kg', 'lb', 'oz']);
    expect(compatibleUnits('l', null)).toEqual(['ml', 'l', 'taza', 'cda', 'cdta']);
    expect(compatibleUnits('u', null)).toEqual(['u', 'docena']);
    expect(compatibleUnits('u', 2)).toEqual(['u', 'docena']);
    expect(compatibleUnits('kg', 0.5)).toEqual(['g', 'kg', 'lb', 'oz', 'ml', 'l', 'taza', 'cda', 'cdta']);
  });
  it('isUnit', () => {
    expect(isUnit('kg')).toBe(true);
    expect(isUnit('KG')).toBe(false);
    expect(isUnit(null)).toBe(false);
    expect(isUnit('__proto__')).toBe(false);
  });
});

describe('parseQuantity', () => {
  it.each([
    ['250', 250],
    ['1,5', 1.5],
    ['1.5', 1.5],
    ['0,250', 0.25],
    ['1,250', 1.25],
    ['1.250', 1.25],
    [',5', 0.5],
    ['1/2', 0.5],
    ['1 1/2', 1.5],
    ['3/4', 0.75],
    ['1.000.000', 1000000],
    ['1.234,5', 1234.5],
    ['1,234.5', 1234.5],
    [' 12 ', 12],
    ['0.333333333', 0.333333],
  ])('%s -> %d', (s, v) => expect(parseQuantity(s)).toBe(v));

  it.each([[''], ['0'], ['0,0'], ['-1'], ['abc'], ['1/0'], ['1e3'], ['1,2,3'], ['1.2.3'], ['1.'], ['1,'], ['1.234.5'], ['12,34.5,6'], ['1 2'], ['9999999999']])(
    'rejects %s',
    (s) => expect(parseQuantity(s)).toBeNull(),
  );
});

describe('parseQuantity for small units', () => {
  it.each([
    ['1.000', 'g', 1000], ['2,500', 'ml', 2500], ['1.500', 'u', 1500], ['1.000', 'kg', 1], ['1,250', 'kg', 1.25], ['1.5', 'g', 1.5],
    ['0,250', 'g', 0.25], ['12.50', 'g', 12.5], ['1.000', 'l', 1], ['250', 'g', 250],
  ] as const)('%s %s -> %d', (s, u, v) => expect(parseQuantity(s, u)).toBe(v));
});

describe('formatting', () => {
  it('formatQty trims decimals and adds the unit', () => {
    expect(formatQty(1.5, 'kg')).toBe('1,5 kg');
    expect(formatQty(250, 'g')).toBe('250 g');
    expect(formatQty(12.345, 'u')).toBe('12,3 u');
    expect(formatQty(0.125)).toBe('0,13');
    expect(formatQty(2, 'tortas')).toBe('2 tortas');
  });
  it('qtyToInput uses a decimal comma and round trips through parseQuantity', () => {
    expect(qtyToInput(1.5)).toBe('1,5');
    expect(qtyToInput(250)).toBe('250');
    for (const v of [0.1, 0.25, 1.75, 12, 999.5, 0.333333]) expect(parseQuantity(qtyToInput(v))).toBe(v);
  });
});

import { singular } from '../src/domain/units';

describe('singular', () => {
  it.each([
    ['unidades', 'unidad'], ['porciones', 'porción'], ['tortas', 'torta'], ['docenas', 'docena'], ['kg', 'kg'], ['frascos', 'frasco'],
    ['cajas', 'caja'], ['u', 'unidad'], ['alfajores', 'alfajor'], ['panes', 'pan'], ['cupcakes', 'cupcake'], ['Porciones', 'Porción'],
  ])('%s -> %s', (a, b) => expect(singular(a)).toBe(b));
});
