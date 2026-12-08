import { CameraController } from '../rendering/camera-controller';
import { SimulationService } from '../simulation/simulation.service';

/** The two horn buttons: high (H) and low (J) tone; either answers a whistle board. */
export class HornButtons {
  high = false;
  low = false;

  constructor(private readonly simulation: SimulationService) {}

  set(high: boolean, low: boolean): void {
    this.high = high;
    this.low = low;
    this.simulation.setHorn(high || low);
  }
}

/** What a key can work. */
export interface DriverDesk {
  readonly simulation: SimulationService;
  readonly horns: HornButtons;
  camera(): CameraController | undefined;
  /** A new run with the same kind of start as the first one. */
  newRun(): void;
}

interface KeyBinding {
  codes: readonly string[];
  press(desk: DriverDesk): void;
  release?(desk: DriverDesk): void;
}

/** The keys, in the order of the help line; each with its label and what it does there. */
const Bindings: readonly (KeyBinding & { key?: string; help?: string })[] = [
  { codes: ['KeyW'], key: 'W/S', help: 'jõud', press: ({ simulation: s }) => s.setTraction(s.tractionNotch() + 1) },
  { codes: ['KeyS'], press: ({ simulation: s }) => s.setTraction(s.tractionNotch() - 1) },
  { codes: ['KeyE'], key: 'E/D', help: 'pidur', press: ({ simulation: s }) => s.setBrake(s.brakeNotch() + 1) },
  { codes: ['KeyD'], press: ({ simulation: s }) => s.setBrake(s.brakeNotch() - 1) },
  {
    codes: ['KeyH'],
    key: 'H/J',
    help: 'vile',
    press: ({ horns }) => horns.set(true, horns.low),
    release: ({ horns }) => horns.set(false, horns.low),
  },
  { codes: ['KeyJ'], press: ({ horns }) => horns.set(horns.high, true), release: ({ horns }) => horns.set(horns.high, false) },
  {
    codes: ['KeyB'],
    key: 'B',
    help: 'liiv',
    press: ({ simulation }) => simulation.setSanding(true),
    release: ({ simulation }) => simulation.setSanding(false),
  },
  { codes: ['Space'], key: 'Tühik', help: 'valvsus', press: ({ simulation }) => simulation.confirmVigilance() },
  { codes: ['KeyO'], key: 'O', help: 'uksed', press: ({ simulation }) => simulation.toggleDoors() },
  { codes: ['KeyK'], key: 'K', help: 'kutsesignaal', press: ({ simulation }) => simulation.requestCallOn() },
  { codes: ['KeyM'], key: 'M', help: 'dispetšer', press: ({ simulation }) => simulation.toggleAutomaticDispatcher() },
  { codes: ['Digit1', 'Numpad1'], key: '1/2/0', help: 'marsruut', press: ({ simulation }) => simulation.requestRoute(0) },
  { codes: ['Digit2', 'Numpad2'], press: ({ simulation }) => simulation.requestRoute(1) },
  { codes: ['Digit0', 'Numpad0'], press: ({ simulation }) => simulation.cancelRoute() },
  { codes: ['KeyP'], key: 'P', help: 'vooluvõttur', press: ({ simulation }) => simulation.togglePantograph() },
  { codes: ['KeyL'], key: 'L', help: 'kaugtuled', press: ({ simulation }) => simulation.toggleHeadlights() },
  { codes: ['KeyV'], key: 'V', help: 'kabiini vahetus', press: ({ simulation }) => simulation.changeCab() },
  { codes: ['KeyC'], key: 'C', help: 'kaamera', press: ({ camera }) => camera()?.toggleMode() },
  { codes: ['KeyN'], key: 'N', help: 'uus sõit', press: (desk) => desk.newRun() },
];

const byCode = new Map(Bindings.flatMap((binding) => binding.codes.map((code) => [code, binding] as const)));

/** The help line: "W/S jõud · E/D pidur · ...". */
export const KeyHelp = Bindings.filter((b) => b.key)
  .map((b) => `${b.key} ${b.help}`)
  .join(' · ');

/** Works the key; false if it does nothing (the browser may have it then). */
export function pressKey(code: string, desk: DriverDesk): boolean {
  const binding = byCode.get(code);
  binding?.press(desk);
  return binding !== undefined;
}

export function releaseKey(code: string, desk: DriverDesk): void {
  byCode.get(code)?.release?.(desk);
}
