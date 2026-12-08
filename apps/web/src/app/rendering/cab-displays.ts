import * as THREE from 'three';
import {
  clockText,
  delayText,
  distanceAhead,
  Eastbound,
  NoId,
  SignalAspect,
  signalAspectShortName,
  signalTypeName,
} from '@raudtee/simulation';
import { canvas2d, canvasTexture } from './geometry';
import { CabView } from './scene-view';

// The three live screens on the cab desk (C++ CabDisplays and constants/CabScreens.hpp), in
// screen pixels.
const Width = 400;
const Height = 360;
const RedrawIntervalSeconds = 1 / 15;
const TitleBarHeight = 46;
const RightEdgeX = 386;
const Font = '"Segoe UI", system-ui, sans-serif';
/** The route footer says "Graafikus" within this either way. */
const OnTimeSeconds = 30;

const Colors = {
  titleBar: '#2c4674',
  titleText: '#ffffff',
  ink: '#181e28',
  inkMuted: '#464e5a',
  inkNote: '#3c3c3c',
  routeBackground: '#d6dce4',
  routeNextRow: '#fad65a',
  routePassedInk: '#828a96',
  routeFooter: '#bec6d2',
  routeOnTimeInk: '#146e2d',
  routeLateInk: '#b92319',
  signalBackground: '#eaecee',
  aspectRed: '#e43428',
  aspectGreen: '#30b250',
  aspectYellow: '#f0bc20',
  aspectTextOnYellow: '#1e1e1e',
  aspectText: '#ffffff',
  statusAlarm: '#c8281e',
  statusWarning: '#d67800',
  statusCallOn: '#505050',
  statusText: '#ffffff',
  dialBackground: '#141820',
  dialPermittedBand: '#78808c',
  dialBand: '#242832',
  dialTick: '#e6eaf0',
  dialNumbers: '#dce2ea',
  dialHook: '#fac828',
  dialHookExceeded: '#f03c28',
  dialNeedle: '#ecf0f6',
  dialNeedleExceeded: '#f05032',
  dialHub: '#ecf0f6',
  dialDigits: '#141820',
  dialUnit: '#c8ced6',
};

const Labels = {
  routeTitle: 'Liin  |  Sõiduplaan',
  stationKind: 'jaam',
  haltKind: 'ooteplats',
  lineEnd: 'Liini lõpp',
  onTime: 'Graafikus',
  late: 'Hilineb ',
  early: 'Ees ',
  departsAt: 'välj. ',
  arrivesAt: 'saab. ',
  signalTitle: 'Järgmine foor',
  callOnNote: '+ kutsesignaal',
  routeArrow: '-> ',
  distance: 'Kaugus',
  lineEndAhead: 'Ees on liini lõpp',
  permittedSpeed: 'Lubatud kiirus',
  collision: 'KOKKUPÕRGE',
  spad: 'PUNASE FOORI MÖÖDASÕIT',
  emergencyBrake: 'HÄDAPIDURDUS',
  overspeed: 'KIIRUSE ÜLETUS',
  callOnMode: 'KUTSESIGNAAL  20 km/h',
  speedUnit: 'km/h',
};

// The speed dial: 270 degrees from 135 degrees left of straight up.
const Dial = {
  maxKmh: 160,
  startDegrees: -135,
  sweepDegrees: 270,
  centerX: 210,
  centerY: 190,
  radius: 150,
  bandInset: 6,
  bandDotRadius: 4,
  tickStepKmh: 10,
  majorTickStepKmh: 20,
  tickOuterInset: 14,
  majorTickInnerInset: 32,
  minorTickInnerInset: 24,
  majorTickWidth: 4,
  minorTickWidth: 2,
  numberInset: 52,
  hookRadius: 9,
  overspeedMarginKmh: 2,
  needleInset: 30,
  needleWidth: 6,
  hubRadius: 34,
};

type Align = 'left' | 'center' | 'right';

/** "1,25 km" - the Estonian decimal comma. */
const decimal = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');

const aspectColor = (aspect: SignalAspect) =>
  aspect === SignalAspect.Red ? Colors.aspectRed : aspect === SignalAspect.Green ? Colors.aspectGreen : Colors.aspectYellow;

/**
 * The left screen shows the route list and punctuality, the centre one the next signal and what
 * the train protection allows, the right one a speed dial with the permitted-speed hook. They
 * are drawn on canvases and redrawn a few times a second.
 */
export class CabDisplays {
  readonly left: THREE.CanvasTexture;
  readonly centre: THREE.CanvasTexture;
  readonly right: THREE.CanvasTexture;
  private readonly contexts: CanvasRenderingContext2D[] = [];
  private lastDrawSeconds = -Infinity;

  constructor() {
    const make = () => {
      const [element, context] = canvas2d(Width, Height);
      this.contexts.push(context);
      return canvasTexture(element);
    };
    this.left = make();
    this.centre = make();
    this.right = make();
  }

  update(run: CabView): void {
    const now = run.simulationTimeSeconds;
    if (now - this.lastDrawSeconds < RedrawIntervalSeconds && now >= this.lastDrawSeconds) return;
    this.lastDrawSeconds = now;
    this.drawLeft(this.contexts[0], run);
    this.drawCentre(this.contexts[1], run);
    this.drawRight(this.contexts[2], run);
    this.left.needsUpdate = true;
    this.centre.needsUpdate = true;
    this.right.needsUpdate = true;
  }

  dispose(): void {
    this.left.dispose();
    this.centre.dispose();
    this.right.dispose();
  }

  /** The route list for the line, like the timetable display on the left of the desk. */
  private drawLeft(c: CanvasRenderingContext2D, run: CabView): void {
    fill(c, 0, 0, Width, Height, Colors.routeBackground);
    titleBar(c, Labels.routeTitle);

    // Stations and the signals for the travel direction, in the order the train meets them; of
    // those already passed only the last one stays on the list.
    const train = run.playerTrain;
    const track = run.track;
    const eastbound = train.direction === Eastbound;
    const start = run.startClockSeconds;
    const stopTime = (name: string): string => {
      const stop = run.timetable.stops.find((s) => s.name === name);
      if (!stop) return '';
      if (stop.arrivalSeconds !== null && stop.departureSeconds !== null)
        return `${clockText(stop.arrivalSeconds, false, start)}–${clockText(stop.departureSeconds, false, start)}`;
      if (stop.departureSeconds !== null) return Labels.departsAt + clockText(stop.departureSeconds, false, start);
      if (stop.arrivalSeconds !== null) return Labels.arrivesAt + clockText(stop.arrivalSeconds, false, start);
      return '';
    };
    interface Row {
      name: string;
      kind: string;
      position: number;
      time: string;
    }
    let rows: Row[] = [];
    for (const station of track.stations)
      rows.push({ name: station.name, kind: Labels.stationKind, position: eastbound ? station.startMeters : station.endMeters, time: stopTime(station.name) });
    for (const halt of track.halts)
      rows.push({ name: halt.name, kind: Labels.haltKind, position: eastbound ? halt.startMeters : halt.endMeters, time: stopTime(halt.name) });
    for (const signal of track.signals)
      if (signal.direction === train.direction) rows.push({ name: signal.name, kind: signalTypeName(signal.type), position: signal.positionMeters, time: '' });
    rows.push({ name: Labels.lineEnd, kind: '', position: eastbound ? track.lengthMeters : 0, time: '' });
    rows.sort((a, b) => distanceAhead(train, a.position) - distanceAhead(train, b.position));
    const firstAhead = rows.findIndex((row) => distanceAhead(train, row.position) > 0);
    if (firstAhead > 1) rows = rows.slice(firstAhead - 1);

    const next = run.nextSignalForPlayer;
    let y = 58;
    for (const row of rows) {
      if (y > 300) break;
      const passed = distanceAhead(train, row.position) <= 0;
      const isNext = next !== null && row.name === next.signal.name && row.position === next.signal.positionMeters;
      if (isNext) fill(c, 6, y - 4, 388, 36, Colors.routeNextRow);
      const ink = passed ? Colors.routePassedInk : Colors.ink;
      text(c, row.name, 21, 16, y, ink);
      text(c, row.kind, 15, 130, y + 4, ink);
      text(c, row.time || `${decimal(row.position / 1000, 2)} km`, 19, RightEdgeX, y + 1, ink, 'right');
      y += 40;
    }

    fill(c, 0, 318, Width, 42, Colors.routeFooter);
    // Punctuality: within half a minute either way is on time.
    const delay = run.delaySeconds;
    let punctuality = Labels.onTime;
    let ink = Colors.routeOnTimeInk;
    if (delay >= OnTimeSeconds) {
      punctuality = Labels.late + delayText(delay);
      ink = Colors.routeLateInk;
    } else if (delay <= -OnTimeSeconds) {
      punctuality = Labels.early + delayText(delay);
      ink = Colors.ink;
    }
    text(c, punctuality, 19, 14, 328, ink);
    text(c, clockText(run.simulationTimeSeconds, true, run.startClockSeconds), 19, RightEdgeX, 328, Colors.ink, 'right');
  }

  /** The next signal and what the train protection allows. */
  private drawCentre(c: CanvasRenderingContext2D, run: CabView): void {
    fill(c, 0, 0, Width, Height, Colors.signalBackground);
    titleBar(c, Labels.signalTitle);
    const protection = run.protectionStatus;
    const next = run.nextSignalForPlayer;
    if (next) {
      text(c, next.signal.name, 76, 24, 62, Colors.ink);
      text(c, signalTypeName(next.signal.type), 17, 24, 150, Colors.inkMuted);
      // The aspect the driver sees out of the window (after the relay delay).
      const shown = run.lineside.aspect(run.signalStates.indexOf(next));
      fill(c, 190, 70, 196, 64, aspectColor(shown));
      text(c, signalAspectShortName(shown), 28, 288, 86, shown === SignalAspect.Yellow ? Colors.aspectTextOnYellow : Colors.aspectText, 'center');
      if (next.callOn) text(c, Labels.callOnNote, 17, 288, 140, Colors.inkNote, 'center');
      else if (run.playerRoute !== NoId) text(c, Labels.routeArrow + run.track.routes[run.playerRoute].destination, 17, 288, 140, Colors.inkNote, 'center');
      text(c, Labels.distance, 20, 24, 190, Colors.inkMuted);
      text(c, `${decimal(distanceAhead(run.playerTrain, next.signal.positionMeters), 0)} m`, 30, RightEdgeX, 184, Colors.ink, 'right');
    } else {
      text(c, Labels.lineEndAhead, 30, 24, 90, Colors.ink);
    }
    text(c, Labels.permittedSpeed, 20, 24, 236, Colors.inkMuted);
    text(c, `${decimal(protection.permittedSpeedKmh, 0)} km/h`, 30, RightEdgeX, 230, Colors.ink, 'right');

    let status = '';
    let statusColor = Colors.statusAlarm;
    if (run.collided) status = Labels.collision;
    else if (protection.spad) status = Labels.spad;
    else if (protection.emergencyBrake) status = Labels.emergencyBrake;
    else if (protection.overspeedWarning) {
      status = Labels.overspeed;
      statusColor = Colors.statusWarning;
    } else if (protection.callOnMode) {
      status = Labels.callOnMode;
      statusColor = Colors.statusCallOn;
    }
    if (status) {
      fill(c, 0, 296, Width, 64, statusColor);
      text(c, status, 26, 200, 314, Colors.statusText, 'center');
    }
  }

  /** A speed dial in the style of a driver machine interface. */
  private drawRight(c: CanvasRenderingContext2D, run: CabView): void {
    fill(c, 0, 0, Width, Height, Colors.dialBackground);
    const speed = run.playerTrain.speedKmh;
    const permitted = run.protectionStatus.permittedSpeedKmh;
    const { centerX, centerY, radius } = Dial;

    // The permitted-speed band along the rim: grey up to the permitted speed.
    for (let v = 0; v <= Dial.maxKmh; v += 1) {
      const [x, y] = onDial(v, radius - Dial.bandInset);
      circle(c, x, y, Dial.bandDotRadius, v <= permitted ? Colors.dialPermittedBand : Colors.dialBand);
    }
    // Ticks and numbers.
    c.lineCap = 'butt';
    for (let v = 0; v <= Dial.maxKmh; v += Dial.tickStepKmh) {
      const major = v % Dial.majorTickStepKmh === 0;
      const [ox, oy] = onDial(v, radius - Dial.tickOuterInset);
      const [ix, iy] = onDial(v, radius - (major ? Dial.majorTickInnerInset : Dial.minorTickInnerInset));
      line(c, ox, oy, ix, iy, major ? Dial.majorTickWidth : Dial.minorTickWidth, Colors.dialTick);
      if (major) {
        const [nx, ny] = onDial(v, radius - Dial.numberInset);
        text(c, String(v), 17, nx, ny - 9, Colors.dialNumbers, 'center');
      }
    }
    // The permitted-speed hook: yellow, red when exceeded.
    const exceeded = speed > permitted + Dial.overspeedMarginKmh;
    const [hx, hy] = onDial(permitted, radius - Dial.bandInset);
    circle(c, hx, hy, Dial.hookRadius, exceeded ? Colors.dialHookExceeded : Colors.dialHook);

    // Needle and digital speed.
    const [tx, ty] = onDial(speed, radius - Dial.needleInset);
    line(c, centerX, centerY, tx, ty, Dial.needleWidth, exceeded ? Colors.dialNeedleExceeded : Colors.dialNeedle);
    circle(c, centerX, centerY, Dial.hubRadius, Colors.dialHub);
    text(c, String(Math.round(speed)), 32, centerX, centerY - 18, Colors.dialDigits, 'center');
    text(c, Labels.speedUnit, 16, centerX, centerY + 56, Colors.dialUnit, 'center');
  }
}

/** A point on the dial for a speed, `radius` from the centre. */
function onDial(kmh: number, radius: number): [number, number] {
  const a = ((Dial.startDegrees + (Dial.sweepDegrees * Math.min(Math.max(kmh, 0), Dial.maxKmh)) / Dial.maxKmh) * Math.PI) / 180;
  return [Dial.centerX + Math.sin(a) * radius, Dial.centerY - Math.cos(a) * radius];
}

function fill(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}

function circle(c: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string): void {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, radius, 0, Math.PI * 2);
  c.fill();
}

function line(c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, width: number, color: string): void {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(x0, y0);
  c.lineTo(x1, y1);
  c.stroke();
}

/** Text with its top at y (as SFML places text by its bounds). */
function text(c: CanvasRenderingContext2D, value: string, size: number, x: number, y: number, color: string, align: Align = 'left'): void {
  if (!value) return;
  c.font = `${size}px ${Font}`;
  c.fillStyle = color;
  c.textAlign = align;
  c.textBaseline = 'top';
  c.fillText(value, x, y);
}

function titleBar(c: CanvasRenderingContext2D, title: string): void {
  fill(c, 0, 0, Width, TitleBarHeight, Colors.titleBar);
  text(c, title, 22, 14, 12, Colors.titleText);
}
