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
  run(arrival, 1.5);
  expect([arrival.x, arrival.turn, arrival.shadow.value].map(Math.abs)).toEqual([0, 0, 1]);
});

test("skipping puts it in place at once, and it never plays twice", () => {
  const arrival = new Arrival();
  arrival.begin(true);
  arrival.step(0);
  expect([arrival.x, arrival.shadow.value]).toEqual([0, 1]);
  arrival.begin(false);
  arrival.step(0);
  expect(arrival.x).toBe(0);
});
