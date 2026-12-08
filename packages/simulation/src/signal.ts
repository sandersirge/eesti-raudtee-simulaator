// Signal types and aspects (signalisatsioonijuhend), ported from Signal.hpp / Signal.cpp.

/** Juhend 4.1 signal purposes used on this line. */
export enum SignalType {
  Entry = 'entry', // sissesõidufoor
  Exit = 'exit', // väljasõidufoor
  Block = 'block', // läbisõidufoor
}

/** Aspects used on this line (juhend 4.4, 5.1, 7.1, 9.1). */
export enum SignalAspect {
  Red = 'red', // stop
  Yellow = 'yellow', // prepared to stop, next signal closed
  Green = 'green', // line speed, next signal open
  YellowFlashing = 'yellowFlashing', // line speed, next signal open at reduced speed
  TwoYellows = 'twoYellows', // reduced speed onto a side track, next signal closed
  TwoYellowsUpperFlashing = 'twoYellowsUpperFlashing', // reduced speed onto a side track, next open
}

/** Lamps of a colour-light signal, top to bottom. Station signals add the lower yellow. */
export enum SignalLamp {
  UpperYellow = 'upperYellow',
  Green = 'green',
  Red = 'red',
  LowerYellow = 'lowerYellow',
}

export function signalTypeName(type: SignalType): string {
  switch (type) {
    case SignalType.Entry:
      return 'Sissesõidufoor';
    case SignalType.Exit:
      return 'Väljasõidufoor';
    case SignalType.Block:
      return 'Läbisõidufoor';
  }
}

export function signalAspectName(aspect: SignalAspect): string {
  switch (aspect) {
    case SignalAspect.Red:
      return 'PUNANE - möödasõit keelatud';
    case SignalAspect.Yellow:
      return 'KOLLANE - valmisolekuga peatumiseks, järgmine foor suletud';
    case SignalAspect.Green:
      return 'ROHELINE - piirkiirusega, järgmine foor avatud';
    case SignalAspect.YellowFlashing:
      return 'KOLLANE VILKUV - piirkiirusega, järgmine foor lubab vähendatud kiirust';
    case SignalAspect.TwoYellows:
      return 'KAKS KOLLAST - vähendatud kiirusega kõrvalteele, järgmine foor suletud';
    case SignalAspect.TwoYellowsUpperFlashing:
      return 'KAKS KOLLAST, ülemine vilkuv - vähendatud kiirusega kõrvalteele, järgmine foor avatud';
  }
}

/** Short colour word(s) for displays, e.g. "KAKS KOLLAST". */
export function signalAspectShortName(aspect: SignalAspect): string {
  switch (aspect) {
    case SignalAspect.Red:
      return 'PUNANE';
    case SignalAspect.Yellow:
      return 'KOLLANE';
    case SignalAspect.Green:
      return 'ROHELINE';
    case SignalAspect.YellowFlashing:
      return 'KOLLANE VILKUV';
    case SignalAspect.TwoYellows:
      return 'KAKS KOLLAST';
    case SignalAspect.TwoYellowsUpperFlashing:
      return '2 KOLLAST, VILKUV';
  }
}

/** Whether a lamp is lit for an aspect; blinkOn is the current phase of flashing lamps. */
export function isLampLit(aspect: SignalAspect, lamp: SignalLamp, blinkOn: boolean): boolean {
  switch (aspect) {
    case SignalAspect.Red:
      return lamp === SignalLamp.Red;
    case SignalAspect.Green:
      return lamp === SignalLamp.Green;
    case SignalAspect.Yellow:
      return lamp === SignalLamp.UpperYellow;
    case SignalAspect.YellowFlashing:
      return lamp === SignalLamp.UpperYellow && blinkOn;
    case SignalAspect.TwoYellows:
      return lamp === SignalLamp.UpperYellow || lamp === SignalLamp.LowerYellow;
    case SignalAspect.TwoYellowsUpperFlashing:
      return lamp === SignalLamp.LowerYellow || (lamp === SignalLamp.UpperYellow && blinkOn);
  }
}

/** The signal may be passed (anything but red). */
export const isProceedAspect = (aspect: SignalAspect): boolean => aspect !== SignalAspect.Red;

/** The signal limits the train to the reduced (diverging) speed from here on. */
export const isReducedSpeedAspect = (aspect: SignalAspect): boolean =>
  aspect === SignalAspect.TwoYellows || aspect === SignalAspect.TwoYellowsUpperFlashing;
