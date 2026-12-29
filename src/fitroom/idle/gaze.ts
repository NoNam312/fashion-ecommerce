import { MathUtils, Quaternion, Vector3, type Bone, type Object3D } from "three";

/** Layer 3: head, neck and upper spine follow the cursor, or wander when there isn't one. */

export const MAX_YAW = MathUtils.degToRad(50);
export const MAX_PITCH = MathUtils.degToRad(25);
/** Seconds without cursor movement before the gaze starts to wander. */
export const WANDER_AFTER = 4;

const SHARE = [
  ["chest", 0.15],
  ["neck", 0.25],
  ["head", 0.6],
] as const;

const FOLLOW_TIME = 0.22;
const WANDER_TIME = 0.7;

export type Angles = { yaw: number; pitch: number };

const UP = new Vector3(0, 1, 0);
const SIDE = new Vector3(1, 0, 0);

/** Positive yaw looks to the character's left, positive pitch looks down. */
export function clampAngles({ yaw, pitch }: Angles): Angles {
  return {
    yaw: MathUtils.clamp(yaw, -MAX_YAW, MAX_YAW),
    pitch: MathUtils.clamp(pitch, -MAX_PITCH, MAX_PITCH),
  };
}

/** The angles that point `from` at `target`, for a character facing +Z. */
export function anglesTowards(from: Vector3, target: Vector3): Angles {
  const x = target.x - from.x;
  const y = target.y - from.y;
  const z = target.z - from.z;
  return clampAngles({ yaw: Math.atan2(x, z), pitch: -Math.atan2(y, Math.hypot(x, z)) });
}

/** Eases towards a moving target, speeding up and slowing down without overshoot or jerks. */
class Follow {
  value = 0;
  private speed = 0;

  step(target: number, time: number, dt: number) {
    const rate = 2 / time;
    const gap = this.value - target;
    const pull = (this.speed + rate * gap) * dt;
    const decay = Math.exp(-rate * dt);
    this.value = target + (gap + pull) * decay;
    this.speed = (this.speed - rate * pull) * decay;
  }
}

export class Gaze {
  private yaw = new Follow();
  private pitch = new Follow();
  private cursor: Angles | null = null;
  private sinceCursor = Infinity;
  private wander: Angles = { yaw: 0, pitch: 0 };
  private wanderLeft = 0;
  private before: Quaternion[] = SHARE.map(() => new Quaternion());
  private applied = false;

  constructor(
    private bones: ReadonlyMap<string, Bone>,
    private random: () => number = Math.random,
  ) {}

  get angles(): Angles {
    return { yaw: this.yaw.value, pitch: this.pitch.value };
  }

  /** Call when the cursor moves. */
  lookAt(angles: Angles) {
    this.cursor = clampAngles(angles);
    this.sinceCursor = 0;
  }

  /**
   * Call before the mixer. The mixer skips bones whose clip value hasn't changed, so without this
   * last frame's gaze would stay on the bone and build up.
   */
  undo() {
    if (!this.applied) return;
    SHARE.forEach(([name], i) => this.bones.get(name)!.quaternion.copy(this.before[i]!));
    this.applied = false;
  }

  /** Call after the mixer. `character` is the object the whole rig hangs from. */
  apply(character: Object3D, dt: number) {
    this.sinceCursor += dt;
    const following = this.cursor !== null && this.sinceCursor < WANDER_AFTER;
    const target = following ? this.cursor! : this.nextWander(dt);
    const time = following ? FOLLOW_TIME : WANDER_TIME;
    this.yaw.step(target.yaw, time, dt);
    this.pitch.step(target.pitch, time, dt);

    character.updateWorldMatrix(true, true);
    const facing = character.getWorldQuaternion(new Quaternion());
    const up = UP.clone().applyQuaternion(facing);
    const side = SIDE.clone().applyQuaternion(facing);
    let total = 0;
    const turned = new Quaternion();
    SHARE.forEach(([name, share], i) => {
      const bone = this.bones.get(name)!;
      this.before[i]!.copy(bone.quaternion);
      // Turn around the character's own axes, whatever way the bone itself points. Each bone adds only
      // what is missing from the running total; stacking separate turns would tip the head sideways.
      total += share;
      const goal = new Quaternion()
        .setFromAxisAngle(up, this.yaw.value * total)
        .multiply(new Quaternion().setFromAxisAngle(side, this.pitch.value * total));
      const look = goal.clone().multiply(turned.invert());
      turned.copy(goal);
      const parent = bone.parent!.getWorldQuaternion(new Quaternion());
      const local = parent.clone().invert().multiply(look).multiply(parent);
      bone.quaternion.premultiply(local);
      bone.updateMatrixWorld(true);
    });
    this.applied = true;
  }

  private nextWander(dt: number): Angles {
    this.wanderLeft -= dt;
    if (this.wanderLeft <= 0) {
      this.wanderLeft = MathUtils.lerp(2.2, 5, this.random());
      // Usually glance across to the other side, and never settle dead ahead.
      const across = this.random() < 0.7 ? -1 : 1;
      const side = (Math.sign(this.wander.yaw) || 1) * across;
      this.wander = {
        yaw: side * MathUtils.degToRad(MathUtils.lerp(8, 30, this.random())),
        pitch: MathUtils.degToRad(MathUtils.lerp(-7, 11, this.random())),
      };
    }
    return this.wander;
  }
}
