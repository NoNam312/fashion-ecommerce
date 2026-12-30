import { MathUtils } from "three";
import { Walk } from "./walk";

/** Its shadow stretches out across the wall as it turns to the front, timed from when the last foot lands. */
const SHADOW_FROM = -0.7;
const SHADOW_TO = 1.05;
/** Beside the pieces it stands turned towards them. */
const TOWARDS = -0.3;

const part = (time: number, from: number, to: number) => MathUtils.clamp((time - from) / (to - from), 0, 1);
const glide = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** The character's entrance: it walks in from the right, turns to face you, and its shadow stretches out across the wall. */
export class Arrival {
  /** 0 to 1. Shared with the wall's shader. */
  readonly shadow = { value: 0 };
  /** How far into the walk it is. */
  time = 0;
  private started = false;
  private distance = 1;
  private along = 0;
  private scrolled = 0;
  private planned: Walk | undefined;

  /** How far right of its place the character starts, in metres: just off screen. */
  startFrom(distance: number) {
    this.distance = distance;
  }

  /** `skip` puts everything in its final place at once. */
  begin(skip: boolean) {
    if (this.started) return;
    this.started = true;
    if (skip) {
      this.shadow.value = 1 - this.along;
      return;
    }
    this.scrolled = this.along;
    this.planned = new Walk(this.distance, TOWARDS * this.along);
  }

  /** 0 on the opening screen, 1 once the pieces fill it. The character turns to them and its shadow slips behind it. */
  scroll(along: number) {
    this.along = along;
  }

  step(dt: number) {
    if (!this.started) return;
    let shown = 1;
    if (this.planned) {
      this.time += dt;
      const { landed, seconds } = this.planned;
      shown = glide(part(this.time, landed + SHADOW_FROM, landed + SHADOW_TO));
      if (this.time >= Math.max(seconds, landed + SHADOW_TO)) this.planned = undefined;
    }
    this.shadow.value = shown * (1 - this.along);
  }

  /** The walk, until the character has settled in its place. */
  get walk() {
    return this.planned;
  }

  get x() {
    if (!this.started) return this.distance;
    return this.planned?.body(this.time).x ?? 0;
  }

  get z() {
    return this.planned?.body(this.time).z ?? 0;
  }

  get turn() {
    if (!this.planned) return TOWARDS * this.along;
    // Scrolling part way through the walk adds to it.
    return this.planned.heading(this.time) + TOWARDS * (this.along - this.scrolled);
  }
}
