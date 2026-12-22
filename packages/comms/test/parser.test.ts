import { describe, expect, it } from 'vitest';
import { COMMANDS, parseCommand } from '../src/index.js';

describe('línea de órdenes (PLAN §4.8)', () => {
  it('indicativo y varias órdenes, juntas o separadas de su valor', () => {
    expect(parseCommand('LAN345 ri270 n 120 v250')).toEqual({
      callsign: 'LAN345',
      instructions: [
        { kind: 'HEADING', headingDeg: 270, turn: 'LEFT' },
        { kind: 'LEVEL_CHANGE', altitudeFt: 12000, reference: 'FL' },
        { kind: 'SPEED_RESTRICTION', iasKt: 250 },
      ],
      errors: [],
    });
  });

  it('sin indicativo, las órdenes van a la pista seleccionada', () => {
    const parsed = parseCommand('r 360 d asimo sq4521 id');
    expect(parsed.callsign).toBeNull();
    expect(parsed.instructions).toEqual([
      { kind: 'HEADING', headingDeg: 360, turn: null },
      { kind: 'DIRECT', fix: 'ASIMO' },
      { kind: 'SQUAWK', code: '4521' },
      { kind: 'IDENT' },
    ]);
  });

  it('cada orden de la ayuda se entiende con su ejemplo', () => {
    for (const command of COMMANDS) {
      const parsed = parseCommand(command.example);
      expect(parsed.errors, command.example).toEqual([]);
      expect(parsed.instructions, command.example).toHaveLength(1);
    }
  });

  it('rumbo 000 es 360, la altitud con menos de cuatro cifras va en cientos y la frecuencia en kHz', () => {
    expect(parseCommand('r0').instructions).toEqual([{ kind: 'HEADING', headingDeg: 360, turn: null }]);
    expect(parseCommand('a45 a5000').instructions).toEqual([
      { kind: 'LEVEL_CHANGE', altitudeFt: 4500, reference: 'ALT' },
      { kind: 'LEVEL_CHANGE', altitudeFt: 5000, reference: 'ALT' },
    ]);
    expect(parseCommand('c118.1 c 121,375 c121').instructions).toEqual([
      { kind: 'CONTACT', frequencyKhz: 118100 },
      { kind: 'CONTACT', frequencyKhz: 121375 },
      { kind: 'CONTACT', frequencyKhz: 121000 },
    ]);
    expect(parseCommand('vi20 vd 30 vn rn').instructions).toEqual([
      { kind: 'TURN_BY', degrees: 20, turn: 'LEFT' },
      { kind: 'TURN_BY', degrees: 30, turn: 'RIGHT' },
      { kind: 'SPEED_RESTRICTION', iasKt: null },
      { kind: 'RESUME_OWN_NAVIGATION' },
    ]);
  });

  it('espera: publicada o estándar, con viraje, y con acercamiento magnético tras la barra (N-21)', () => {
    expect(parseCommand('es ugola esi KADAK esd LOSAN/177 es DABIT/360 es VTN/0').instructions).toEqual([
      { kind: 'HOLD', fix: 'UGOLA', inboundDeg: null, turn: null },
      { kind: 'HOLD', fix: 'KADAK', inboundDeg: null, turn: 'LEFT' },
      { kind: 'HOLD', fix: 'LOSAN', inboundDeg: 177, turn: 'RIGHT' },
      // Con acercamiento y sin viraje dictado, los virajes son a la derecha, como en OACI.
      { kind: 'HOLD', fix: 'DABIT', inboundDeg: 360, turn: 'RIGHT' },
      { kind: 'HOLD', fix: 'VTN', inboundDeg: 360, turn: 'RIGHT' },
    ]);
    expect(parseCommand('LAN345 es UGOLA/400').errors).toEqual([{ token: 'es UGOLA/400', problem: 'INVALID_VALUE', command: 'HOLD' }]);
    expect(parseCommand('LAN345 es').errors).toEqual([{ token: 'es', problem: 'MISSING_VALUE', command: 'HOLD' }]);
  });

  it('un indicativo en pantalla gana aunque también se lea como orden', () => {
    expect(parseCommand('DAN123 r090').callsign).toBeNull();
    expect(parseCommand('DAN123 r090', { knownCallsigns: ['dan123'] }).callsign).toBe('DAN123');
  });

  it('dice qué está mal y deja pasar lo demás', () => {
    const parsed = parseCommand('LAN345 r400 x12 sq7779 n c108.0 v250');
    expect(parsed.instructions).toEqual([{ kind: 'SPEED_RESTRICTION', iasKt: 250 }]);
    expect(parsed.errors).toEqual([
      { token: 'r400', problem: 'INVALID_VALUE', command: 'HEADING' },
      { token: 'x12', problem: 'UNKNOWN_COMMAND', command: null },
      { token: 'sq7779', problem: 'INVALID_VALUE', command: 'SQUAWK' },
      { token: 'n', problem: 'MISSING_VALUE', command: 'FLIGHT_LEVEL' },
      { token: 'c108.0', problem: 'INVALID_VALUE', command: 'CONTACT' },
    ]);
    expect(parseCommand('   ').errors).toEqual([{ token: '', problem: 'NO_COMMANDS', command: null }]);
  });
});
