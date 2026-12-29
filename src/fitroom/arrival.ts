import { MathUtils } from "three";

const SLIDE = 1.5;
const TURN = 1.9;
const SHADOW_FROM = 0.45;
const SHADOW_TO = 2.2;

const part = (time: number, from: number, to: number) => MathUtils.clamp((time - from) / (to - from), 0, 1);
const settle = (t: number) => 1 - (1 - t) ** 4;
const glide = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/**
 * The character's entrance: it comes in from the right, turns to face you, and its shadow stretches out
 * across the wall. This only moves the stage and the wall light, so the idle runs underneath from the start.
 */
export class Arrival {
  /** 0 to 1. Shared with the wall's shader. */
  readonly shadow = { value: 0 };
  private time = 0;
  private started = false;
  private distance = 1;
  private along = 0;

  /** How far right of its place the character starts, in metres: just off screen. */
  startFrom(distance: number) {
    this.distance = distance;
  }

  /** `skip` puts everything in its final place at once. */
  begin(skip: boolean) {
    if (this.started) return;
    this.started = true;
    if (skip) this.time = SHADOW_TO;
  }

  /** 0 on the opening screen, 1 once the pieces fill it. The character turns to them and its shadow slips behind it. */
  scroll(along: number) {
    this.along = along;
  }

  step(dt: number) {
    if (this.started) this.time = Math.min(this.time + dt, SHADOW_TO);
    this.shadow.value = glide(part(this.time, SHADOW_FROM, SHADOW_TO)) * (1 - this.along);
  }

  get x() {
    return this.distance * (1 - settle(part(this.time, 0, SLIDE)));
  }

  get turn() {
    return -0.9 * (1 - glide(part(this.time, 0, TURN))) - 0.3 * this.along;
  }
}
