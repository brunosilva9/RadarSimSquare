import { describe, expect, it } from 'vitest';

import type { Configuration } from '@brunosilva9/atcsims-core';

import { findGaps, impossibleReason, isBlocking, missingCount, type Gap, type GapKey } from '../src/navdata/gaps.js';
import type { NavBase } from '../src/navdata/types.js';
import { base, fix, procedure, radar, runway, TMA } from './fixtures.js';

function gap(nav: NavBase, key: GapKey): Gap {
  const found = findGaps(nav).gaps.find((g) => g.key === key);
  if (!found) throw new Error(`falta la brecha ${key}`);
  return found;
}

const ids = (g: Gap) => g.records.map((r) => r.id);

describe('findGaps', () => {
  it('ordena las brechas por la prioridad de REQUISITOS.md §21', () => {
    const priorities = findGaps(base()).gaps.map((g) => g.priority);
    expect(priorities).toEqual([...priorities].sort((a, b) => a - b));
    expect(findGaps(base()).gaps.map((g) => g.key)).toEqual([
      'antennas',
      'aerodrome',
      'fixes',
      'impossibleCoordinates',
      'thresholds',
      'magneticVariation',
      'tmaPolygon',
      'telephony',
    ]);
  });

  it('lista los radares sin antena por su nombre de equipo', () => {
    const g = gap(base(), 'antennas');
    expect(g.checked).toBe(3);
    expect(g.records.map((r) => [r.id, r.reason])).toEqual([
      ['MSSR Santiago - Cerro Colorado', 'noPosition'],
      ['MSSR Santiago - Yerbas Buenas', 'noPosition'],
      ['PSR Santiago - Cerro Colorado', 'noPosition'],
    ]);
  });

  it('pide la elevación de una antena que ya tiene posición', () => {
    const nav = base({ radars: [radar('PSR', { lat: -33.35, lon: -70.6 }), radar('MSSR', { lat: -33.35, lon: -70.6, elevationFt: 9200 })] });
    expect(gap(nav, 'antennas').records).toEqual([{ id: 'PSR', reason: 'noElevation' }]);
  });

  it('avisa si no hay ningún radar', () => {
    expect(gap(base({ radars: [] }), 'antennas').records).toEqual([{ id: 'radars', reason: 'collectionEmpty' }]);
  });

  it('revisa el aeródromo del TMA: existencia, posición y elevación', () => {
    expect(gap(base(), 'aerodrome').records).toEqual([{ id: 'SCEL', reason: 'noPosition' }]);
    expect(gap(base({ aerodromes: [] }), 'aerodrome').records).toEqual([{ id: 'SCEL', reason: 'recordMissing' }]);
    const sinElevacion = base({ aerodromes: [{ icao: 'SCEL', name: null, lat: -33.39, lon: -70.79 }] });
    expect(gap(sinElevacion, 'aerodrome').records).toEqual([{ id: 'SCEL', reason: 'noElevation' }]);
    const completo = base({ aerodromes: [{ icao: 'SCEL', name: null, lat: -33.39, lon: -70.79, elevationFt: 1555 }] });
    expect(gap(completo, 'aerodrome').records).toEqual([]);
  });

  it('clasifica los fixes sin coordenadas según su tipo y dice qué procedimientos los usan', () => {
    const g = gap(base(), 'fixes');
    expect(g.checked).toBe(8);
    expect(g.records).toEqual([
      { id: '4000FT', reason: 'altitudePoint', configurations: ['SUR'] },
      { id: 'ARSEV', reason: 'noPosition', configurations: ['NORTE', 'SUR'] },
      { id: 'D25AMB', reason: 'dmeWithoutDefinition', configurations: ['SUR'] },
      { id: 'D43AMB', reason: 'noType', configurations: ['SUR'] },
      { id: 'LEJOS', reason: 'noPosition' },
    ]);
  });

  it('un punto DME ya definido pero sin posición dice que falta guardarlo de nuevo (ATCsimS N-13)', () => {
    const definido = { ...fix('D25AMB', 'DME_FIX', null, null), dmeNavaid: 'AMB', dmeRadialDeg: 178, dmeDistanceNm: 25 };
    const fixes = base().fixes.map((f) => (f.ident === 'D25AMB' ? definido : f));
    const record = gap(base({ fixes }), 'fixes').records.find((r) => r.id === 'D25AMB');
    expect(record).toEqual({ id: 'D25AMB', reason: 'dmeNotPlaced', configurations: ['SUR'] });
  });

  it('no cuenta el punto de altitud como faltante, aunque lo liste', () => {
    const g = gap(base(), 'fixes');
    expect(g.records).toHaveLength(5);
    expect(missingCount(g)).toBe(4);
    expect(g.records.filter((r) => !isBlocking(r)).map((r) => r.id)).toEqual(['4000FT']);
  });

  it('detecta coordenadas imposibles en fixes, radares, aeródromos y umbrales', () => {
    const nav = base({
      radars: [radar('MSSR Norte', { lat: -33.1, lon: -33.1, elevationFt: 1000 })],
      aerodromes: [{ icao: 'SCEL', name: null, lat: -33.39, lon: -70.79, elevationFt: 1555 }, { icao: 'XXXX', name: null, lat: -33, lon: -50 }],
      runways: [runway('17L', { thresholdLat: 33.38, thresholdLon: -70.79, thresholdElevationFt: 1555 })],
    });
    const g = gap(nav, 'impossibleCoordinates');
    expect(g.records.map((r) => [r.kind, r.id, r.reason])).toEqual([
      ['fix', 'DEP', 'positiveLatitude'],
      ['radar', 'MSSR Norte', 'longitudeEqualsLatitude'],
      ['runway', 'SCEL 17L', 'positiveLatitude'],
      ['fix', 'TOY', 'longitudeEqualsLatitude'],
      ['aerodrome', 'XXXX', 'outsideRegion'],
    ]);
    // Se revisan solo los registros con coordenadas: AMB, DEP, TOY, el radar, dos aeródromos y un umbral.
    expect(g.checked).toBe(7);
    expect(g.records.find((r) => r.id === 'TOY')?.coordinates).toEqual({ lat: -30.2763889, lon: -30.2763889 });
  });

  it('da el motivo más específico de una coordenada imposible', () => {
    expect(impossibleReason({ lat: 33.4, lon: -70.8 })).toBe('positiveLatitude');
    expect(impossibleReason({ lat: -30.28, lon: -30.28 })).toBe('longitudeEqualsLatitude');
    expect(impossibleReason({ lat: -33.4, lon: -50 })).toBe('outsideRegion');
    expect(impossibleReason({ lat: -27.1, lon: -109.4 })).toBeNull(); // Rapa Nui
    expect(impossibleReason({ lat: -32.8, lon: -68.8 })).toBeNull(); // Mendoza, aerovías que cruzan
  });

  it('pide los umbrales de las pistas del aeródromo del TMA y no de otros', () => {
    expect(ids(gap(base(), 'thresholds'))).toEqual(['17L', '17R', '35L', '35R']);
    const conUmbral = base({
      runways: [
        runway('17L', { thresholdLat: -33.37, thresholdLon: -70.79, thresholdElevationFt: 1555 }),
        runway('35R', { thresholdLat: -33.42, thresholdLon: -70.79 }),
      ],
    });
    expect(gap(conUmbral, 'thresholds').records).toEqual([{ id: '35R', reason: 'noElevation' }]);
  });

  it('toma la variación magnética del aeródromo, donde la guarda ATCsimS', () => {
    expect(gap(base(), 'magneticVariation').records).toEqual([{ id: 'SCEL', reason: 'noVariation' }]);
    const enAerodromo = base({ aerodromes: [{ icao: 'SCEL', name: null, magneticVariationDeg: 1.2 }] });
    expect(gap(enAerodromo, 'magneticVariation').records).toEqual([]);
  });

  it('distingue entre colección inexistente y TMA sin polígono', () => {
    expect(gap(base(), 'tmaPolygon').records).toEqual([{ id: 'TMA Santiago', reason: 'collectionMissing' }]);
    expect(gap(base({ airspaces: [] }), 'tmaPolygon').records).toEqual([{ id: 'TMA Santiago', reason: 'noTmaPolygon' }]);
    const triangulo = [
      { lat: -33, lon: -71 },
      { lat: -34, lon: -71 },
      { lat: -34, lon: -70 },
    ];
    const conPoligono = base({ airspaces: [{ id: 'tma-scel', type: 'TMA', name: 'TMA Santiago', polygon: triangulo }] });
    expect(gap(conPoligono, 'tmaPolygon').records).toEqual([]);
  });

  it('lista los operadores sin designador radiotelefónico, incluido el que solo tiene espacios', () => {
    expect(ids(gap(base(), 'telephony'))).toEqual(['ARG', 'SKU']);
  });

  it('resume los fixes de procedimientos sin coordenadas por configuración', () => {
    expect(findGaps(base()).procedureFixes).toEqual([
      { configuration: 'NORTE', total: 2, withoutCoordinates: 1 },
      { configuration: 'SUR', total: 6, withoutCoordinates: 4 },
    ]);
  });

  it('usa SCEL aunque el documento tma traiga otro valor en `aerodrome`', () => {
    // Así estaba en Firestore el 2026-12-08.
    const nav = base({ tma: { ...TMA, aerodrome: 'TMA SANTIAGO' } });
    expect(gap(nav, 'aerodrome').records).toEqual([{ id: 'SCEL', reason: 'noPosition' }]);
    expect(ids(gap(nav, 'thresholds'))).toEqual(['17L', '17R', '35L', '35R']);
  });

  it('deja fuera de la cuenta un procedimiento sin configuración y lo informa', () => {
    // NEBEG7A tenía `configuration: null` en Firestore el 2026-12-08.
    const sinConfiguracion = { ...procedure('NEBEG7A', 'SUR', ['LEJOS', 'AMB']), configuration: null as unknown as Configuration };
    const nav = base({ procedures: [...base().procedures, sinConfiguracion] });
    const report = findGaps(nav);
    expect(report.unconfiguredProcedures).toEqual(['NEBEG7A']);
    expect(report.procedureFixes.map((s) => s.configuration)).toEqual(['NORTE', 'SUR']);
    expect(gap(nav, 'fixes').records.find((r) => r.id === 'LEJOS')).toEqual({ id: 'LEJOS', reason: 'noPosition' });
  });

  it('con la base completa no falta nada', () => {
    const completa = base({
      fixes: [fix('AMB', 'VOR', -33.0, -70.8), fix('4000FT', 'ALTITUDE_POINT', null, null)],
      procedures: [procedure('UNO1A', 'SUR', ['4000FT', 'AMB'])],
      runways: [runway('17L', { thresholdLat: -33.37, thresholdLon: -70.79, thresholdElevationFt: 1555 })],
      radars: [radar('MSSR', { lat: -33.35, lon: -70.6, elevationFt: 9200 })],
      aerodromes: [{ icao: 'SCEL', name: null, lat: -33.39, lon: -70.79, elevationFt: 1555, magneticVariationDeg: 1.2 }],
      operators: [{ icaoPrefix: 'LAN', name: 'LATAM', country: 'Chile', telephony: 'LAN' }],
      airspaces: [
        { id: 'tma', type: 'TMA', name: 'TMA Santiago', polygon: [{ lat: -33, lon: -71 }, { lat: -34, lon: -71 }, { lat: -34, lon: -70 }] },
      ],
    });
    expect(findGaps(completa).gaps.map((g) => [g.key, missingCount(g)])).toEqual([
      ['antennas', 0],
      ['aerodrome', 0],
      ['fixes', 0],
      ['impossibleCoordinates', 0],
      ['thresholds', 0],
      ['magneticVariation', 0],
      ['tmaPolygon', 0],
      ['telephony', 0],
    ]);
  });
});
