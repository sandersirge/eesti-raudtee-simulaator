/** The driver's levers. */
export interface TrainControls {
  /** 0 = off, 4 = full power. */
  tractionNotch: number;
  /** 0 = released, 4 = emergency. */
  brakeNotch: number;
}

export const NoControls: Readonly<TrainControls> = { tractionNotch: 0, brakeNotch: 0 };
