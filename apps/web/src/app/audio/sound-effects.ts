import { DoorState, EmergencyBrakeNotch, MaxTractionNotch, RailwaySimulation } from '@raudtee/simulation';
import { clamp, muffler, output, randomSource, startVoice } from './audio-nodes';
import { BufferName, ClackSeconds, ClackSlots, ClackSlotSeconds, generateBuffers, GeneratedBeepLoopSeconds, generatedHorns } from './generated-sounds';
import { RecordedDrive } from './recorded-drive';
import { BeepRecording, HornRecordings, loadRecording, RecordingName, Recordings } from './recordings';
import { TractionMotorSound } from './traction-motor';
import { TurnoutPasses } from './turnout-passes';
import { Beeper, HornVoice, LoopingSound } from './voices';

// Volumes are SFML volumes (0-100, more to boost a quiet recording), as in the C++ SoundSettings.
const HornLowVolume = 100;
/** The high tone is recorded quieter than the low one; in the cab both are about as loud. */
const HornHighVolume = 190;
// The level crossing bell, louder nearer.
const BellVolume = 70;
const BellRangeMeters = 600;
const BellHalfVolumeMeters = 60;
// The safety system's beep: a short one when the cab signal changes; while vigilance waits for
// the button it sounds without a break, and fades away once the button is pressed.
const BeepSeconds = 0.23;
const BeepVolume = 55;
const HissVolume = 60;
const ArcVolume = 85;
const SparkVolume = 70;
const SparkPitchSpread = 0.25;
const PantographAirVolume = 38;
const PantographLowerAirPitch = 1.35;
const ClunkVolume = 70;
// The electric train's drive (traction-motor.ts), under power and under the electric brake.
const TractionVolume = 75;
/** The recorded drive and running (recorded-drive.ts), which replace the generated ones. */
const RecordedDriveVolume = 100;
// Wheels on the (continuously welded) rails: a rumble rising with the speed.
const RumbleVolumeAtLineSpeed = 56;
const RumbleLineSpeedKmh = 120;
const RumblePitchAtStandstill = 0.6;
const RumblePitchPerKmh = 0.006;
/** Heard through the cab's floor and walls, the rumble is muffled: no hiss above this. */
const RumbleMuffleHz = 260;
/**
 * Sounds from outside the cab (the wheels on the turnouts, the pantograph on the roof) are heard
 * through its body: their highs fall away above this, the clatter's knock comes through.
 */
const OutsideMuffleHz = 1700;
// Turnouts (recordings turnout_clacks and turnout_scrape): each wheelset clatters over the switch
// points and the frog, quieter further back along the train. On a diverging route the flanges
// now and then scrape as a wheelset runs over the frog: the whole recorded scrape, played once.
const ClackVolume = 190;
const PointsClackShare = 0.6;
const ClackHalfVolumeMeters = 15;
const ClackPitchSpread = 0.12;
const ScrapeVolume = 85;
const ScrapeFullSpeedKmh = 30;
/** How likely a wheelset's run over a diverging frog is to scrape. */
const ScrapeChance = 0.45;
/** A new scrape starts only once the last one has mostly died away. */
const ScrapeGapSeconds = 0.6;
const ScrapePitchSpread = 0.08;
// The doors. The closing recording ends with the lock; the generated one gets a separate clunk.
const DoorOpenVolume = 70;
const DoorCloseVolume = 70;
const DoorLockVolume = 35;
const DoorLockPitch = 1.6;
const ChimeVolume = 30;
const SandVolume = 18;

const SampleRate = 44100;

/** What the sounds follow from frame to frame: a change from the last frame sets one off. */
function moment(run: RailwaySimulation) {
  const protection = run.protectionStatus;
  return {
    cabAspect: protection.cabAspect,
    emergency: protection.emergencyBrake || run.driverControls.brakeNotch >= EmergencyBrakeNotch,
    arcAge: run.secondsSinceArc,
    sparkCount: run.sparkCount,
    pantographRaised: run.playerTrain.pantographRaised,
    pantographHeight: run.playerTrain.pantographHeight,
    doors: run.doors.state,
    announcements: run.passengerInfo.count,
  };
}

/** Everything that sounds, made once the browser allows sound. */
function createSounds(context: AudioContext) {
  const buffers = generateBuffers(context);
  const horns = generatedHorns(context);
  return {
    context,
    buffers,
    /** Where sounds from outside the cab go: muffled by its body. */
    outside: muffler(context, OutsideMuffleHz, 0.6),
    traction: new TractionMotorSound(context, output(context)),
    drive: new RecordedDrive(context, output(context)),
    bell: new LoopingSound(context, () => buffers.bell),
    rumble: new LoopingSound(context, () => buffers.rumble, RumbleMuffleHz),
    sand: new LoopingSound(context, () => buffers.sand),
    beeper: new Beeper(context, {
      buffer: buffers.beep,
      loopStart: BeepRecording.loopStart,
      loopEnd: BeepRecording.loopStart + GeneratedBeepLoopSeconds,
    }),
    hornHigh: new HornVoice(context, horns.high, HornHighVolume),
    hornLow: new HornVoice(context, horns.low, HornLowVolume),
  };
}

type Sounds = ReturnType<typeof createSounds>;

/** What a recording replaces, once loaded. */
const Replacements: Record<RecordingName, (sounds: Sounds, buffer: AudioBuffer) => void> = {
  crossing_bell: ({ buffers, bell }, buffer) => {
    buffers.bell = buffer;
    bell.stop(); // a bell already ringing picks the recording up at its next start
  },
  horn_high: ({ hornHigh }, buffer) => (hornHigh.sample = { buffer, ...HornRecordings.horn_high }),
  horn_low: ({ hornLow }, buffer) => (hornLow.sample = { buffer, ...HornRecordings.horn_low }),
  vigilance_beep: ({ beeper }, buffer) => (beeper.sample = { buffer, ...BeepRecording }),
  turnout_clacks: ({ buffers }, buffer) => (buffers.clacks = buffer),
  turnout_scrape: ({ buffers }, buffer) => (buffers.scrape = buffer),
  flirt_power: ({ drive }, buffer) => drive.load('flirt_power', buffer),
  flirt_brake: ({ drive }, buffer) => drive.load('flirt_brake', buffer),
  flirt_running: ({ drive }, buffer) => drive.load('flirt_running', buffer),
  door_open: ({ buffers }, buffer) => (buffers.doorOpen = buffer),
  door_close: ({ buffers }, buffer) => (buffers.doorClose = buffer),
};

/**
 * Cab and lineside sounds (after the C++ SoundEffects): the two-tone horn and its button, the
 * level crossing bell, the safety system's beep, the emergency brake hiss, the arc, sparks and
 * movement of the pantograph, the doors, the turnouts and the running train. The sounds are
 * generated in code (generated-sounds.ts) until their recordings have loaded (recordings.ts).
 * Browsers start sound only after the user has pressed a key or clicked, so `unlock` is called
 * from those events.
 */
export class SoundEffects {
  private sounds: Sounds | null = null;
  private turnouts: TurnoutPasses | null = null;
  private readonly random = randomSource(1);
  private readonly oneShots: Partial<Record<BufferName, AudioBufferSourceNode>> = {};
  private readonly recorded = new Set<RecordingName>();
  private last: ReturnType<typeof moment> | null = null;
  private lastHorns = { high: false, low: false };
  private scrapeQuietAt = 0;

  /** Starts the sound on the first key press or click (browsers allow no sound before one). */
  unlock(): void {
    if (this.sounds) {
      if (this.sounds.context.state === 'suspended') void this.sounds.context.resume();
      return;
    }
    const sounds = (this.sounds = createSounds(new AudioContext({ sampleRate: SampleRate })));
    for (const name of Recordings) {
      void loadRecording(sounds.context, name).then((buffer) => {
        if (!buffer) return;
        Replacements[name](sounds, buffer);
        this.recorded.add(name);
      });
    }
  }

  /** Silence while the page is hidden: the run stands still then, and nothing would end a sound. */
  setPaused(paused: boolean): void {
    const context = this.sounds?.context;
    if (context) void (paused ? context.suspend() : context.resume());
  }

  /** A new run: forget the previous run's state so nothing fires on the first frame. */
  newRun(run: RailwaySimulation): void {
    this.last = moment(run);
    this.turnouts = null;
    this.sounds?.bell.stop();
    this.sounds?.traction.silence();
    this.sounds?.drive.silence();
    this.sounds?.beeper.stop();
    for (const name of Object.keys(this.oneShots) as BufferName[]) this.cut(name);
  }

  /** Once per frame, with the horn buttons the driver holds (high and low tone). */
  update(run: RailwaySimulation, highHorn: boolean, lowHorn: boolean): void {
    const sounds = this.sounds;
    if (sounds) {
      this.updateHorns(sounds, highHorn, lowHorn);
      this.updateBell(sounds, run);
      this.updateRunning(sounds, run);
      this.updateTurnouts(sounds, run);
      this.updateEvents(sounds, run);
    }
    this.last = moment(run);
  }

  dispose(): void {
    void this.sounds?.context.close();
    this.sounds = null;
  }

  /** The horn buttons: each press clicks and sounds its tone, held until the button is let go. */
  private updateHorns({ hornHigh, hornLow }: Sounds, high: boolean, low: boolean): void {
    if (high !== this.lastHorns.high) high ? hornHigh.press() : hornHigh.release();
    if (low !== this.lastHorns.low) low ? hornLow.press() : hornLow.release();
    this.lastHorns = { high, low };
  }

  /** The crossing bell while the crossing warns, by distance from the cab. */
  private updateBell({ bell }: Sounds, run: RailwaySimulation): void {
    const crossing = run.levelCrossing;
    const distance = Math.abs(crossing.x - run.playerTrain.frontPositionMeters);
    bell.set(crossing.warningActive && distance < BellRangeMeters, BellVolume / (1 + (distance / BellHalfVolumeMeters) ** 2));
  }

  /** What sounds for as long as it lasts: the drive, the wheels, the sanders, the vigilance beep. */
  private updateRunning({ drive, traction, rumble, sand, beeper }: Sounds, run: RailwaySimulation): void {
    const train = run.playerTrain;
    const protection = run.protectionStatus;
    const speed = train.speedKmh;
    // Effort: power (with the pantograph on the wire; the protection cuts it on an emergency
    // brake application), or the electric brake in the service brake notches (the emergency
    // brake is the friction and track brakes).
    const brake = run.driverControls.brakeNotch;
    const powered = brake === 0 && !protection.emergencyBrake && train.pantographOnWire;
    const power = powered ? run.driverControls.tractionNotch / MaxTractionNotch : 0;
    const braking = brake > 0 && brake < EmergencyBrakeNotch ? brake / (EmergencyBrakeNotch - 1) : 0;
    // The recordings hold both the drive and the wheels; until they are in, the generated ones.
    const recorded = drive.ready;
    drive.update(speed, power, braking, RecordedDriveVolume);
    traction.update(speed, power - braking, recorded ? 0 : TractionVolume);
    const pace = Math.min(speed / RumbleLineSpeedKmh, 1.2);
    rumble.set(speed > 0.5 && !recorded, RumbleVolumeAtLineSpeed * pace, RumblePitchAtStandstill + RumblePitchPerKmh * speed);
    sand.set(run.sanding, SandVolume);
    beeper.hold(protection.vigilanceAlarm, BeepVolume);
  }

  /**
   * Turnouts on the route: the wheelsets clattering over the points and frogs, louder with
   * speed; on a diverging route a scrape now and then as a wheelset runs over the frog.
   */
  private updateTurnouts(sounds: Sounds, run: RailwaySimulation): void {
    const speed = run.playerTrain.speedKmh;
    this.turnouts ??= new TurnoutPasses(run.track);
    const clatter = clamp(0.25 + speed / 60, 0, 1.2);
    for (const hit of this.turnouts.update(run.playerTrain, run.playerPath)) {
      const near = 1 / (1 + (hit.fromCabMeters / ClackHalfVolumeMeters) ** 2);
      this.clack(sounds, ClackVolume * clatter * near * (hit.frog ? 1 : PointsClackShare));
      if (hit.frog && hit.diverging && this.random() < ScrapeChance)
        this.scrape(sounds, ScrapeVolume * near * clamp(speed / ScrapeFullSpeedKmh, 0.2, 1));
    }
  }

  /** One-shots, set off by what has changed since the last frame. */
  private updateEvents({ beeper, outside }: Sounds, run: RailwaySimulation): void {
    const last = this.last;
    if (!last) return;
    const now = moment(run);
    // The beep when the cab signal changes, unless the vigilance alarm already beeps.
    if (now.cabAspect !== last.cabAspect && !run.protectionStatus.vigilanceAlarm) beeper.once(BeepSeconds, BeepVolume);
    if (now.emergency && !last.emergency) this.play('hiss', HissVolume);
    if (now.arcAge < last.arcAge) this.play('arc', ArcVolume, 1, outside);
    // Pantograph sparks, each snap at a slightly different pitch.
    if (now.sparkCount !== last.sparkCount) this.play('spark', SparkVolume, 1 + SparkPitchSpread * (this.random() - 0.5), outside);
    // The pantograph moving: air when it is told to go up or down, a clunk at either end.
    if (now.pantographRaised !== last.pantographRaised)
      this.play('pantographAir', PantographAirVolume, now.pantographRaised ? 1 : PantographLowerAirPitch);
    const [height, before] = [now.pantographHeight, last.pantographHeight];
    if ((height >= 1 && before < 1) || (height <= 0 && before > 0)) this.play('clunk', ClunkVolume);
    if (now.doors !== last.doors) this.doorsChanged(now.doors);
    // The chime before the train's announcement to the passengers.
    if (now.announcements !== last.announcements) this.play('chime', ChimeVolume);
  }

  /** Reopening the doors cuts their closing sound short, and closing them the opening one. */
  private doorsChanged(doors: DoorState): void {
    if (doors === DoorState.Opening) {
      this.cut('doorClose');
      this.play('doorOpen', DoorOpenVolume);
    } else if (doors === DoorState.Closing) {
      this.cut('doorOpen');
      this.play('doorClose', DoorCloseVolume);
    } else if (doors === DoorState.Closed && !this.recorded.has('door_close')) {
      this.play('clunk', DoorLockVolume, DoorLockPitch);
    }
  }

  /** Plays a sound once; playing it again restarts it, as an SFML sound does. */
  private play(name: BufferName, volume: number, pitch = 1, through?: AudioNode): void {
    if (!this.sounds) return;
    this.cut(name);
    const { source } = startVoice(this.sounds.context, this.sounds.buffers[name], { volume, pitch, through });
    source.addEventListener('ended', () => {
      if (this.oneShots[name] === source) delete this.oneShots[name];
    });
    this.oneShots[name] = source;
  }

  private cut(name: BufferName): void {
    this.oneShots[name]?.stop();
    delete this.oneShots[name];
  }

  /** One wheelset's clack: one of the recorded knocks at random, at a slightly varied pitch. */
  private clack({ context, buffers, outside }: Sounds, volume: number): void {
    const offset = Math.floor(this.random() * ClackSlots) * ClackSlotSeconds;
    const pitch = 1 + ClackPitchSpread * (this.random() - 0.5);
    if (volume >= 0.5) startVoice(context, buffers.clacks, { volume, pitch, offset, seconds: ClackSeconds, through: outside });
  }

  /** The flanges scraping: the whole recording once, unless the last scrape still sounds. */
  private scrape({ context, buffers, outside }: Sounds, volume: number): void {
    if (context.currentTime < this.scrapeQuietAt || volume < 0.5) return;
    this.scrapeQuietAt = context.currentTime + ScrapeGapSeconds;
    startVoice(context, buffers.scrape, { volume, pitch: 1 + ScrapePitchSpread * (this.random() - 0.5), through: outside });
  }
}
