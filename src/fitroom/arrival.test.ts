import { expect, test } from "vitest";
import { Arrival } from "./arrival";

const run = (arrival: Arrival, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) arrival.step(1 / 60);
};

test("waits off screen until it begins, then ends exactly in place", () => {
  const arrival = new Arrival();
  run(arrival, 1);
  expect([arrival.x, arrival.shadow.value]).toEqual([1, 0]);
  arrival.begin(false);
  run(arrival, 1);
  expect(arrival.x).toBeGreaterThan(0);
  expect(arrival.walk).toBeDefined();
  run(arrival, 3);
  expect(arrival.walk).toBeUndefined();
  expect([arrival.x, arrival.turn, arrival.shadow.value].map(Math.abs)).toEqual([0, 0, 1]);
});

test("skipping puts it in place at once, and it never plays twice", () => {
  const arrival = new Arrival();
  arrival.begin(true);
  arrival.step(0);
  expect([arrival.x, arrival.shadow.value]).toEqual([0, 1]);
  expect(arrival.walk).toBeUndefined();
  arrival.begin(false);
  arrival.step(0);
  expect(arrival.x).toBe(0);
});

test("scrolling during the walk still ends turned towards the pieces, without a jump", () => {
  const arrival = new Arrival();
  arrival.begin(false);
  run(arrival, 1);
  let last = arrival.turn;
  for (let i = 0; i < 240; i++) {
    arrival.scroll(Math.min(1, i / 60));
    arrival.step(1 / 60);
    expect(Math.abs(arrival.turn - last)).toBeLessThan(0.08);
    last = arrival.turn;
  }
  expect(arrival.turn).toBeCloseTo(-0.3);
});
