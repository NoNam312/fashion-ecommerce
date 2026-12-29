import { useEffect, type RefObject } from "react";
import { MathUtils } from "three";
import type { Turn } from "./turn";

/** Pixels before a press counts as a turn, so taps and scrolling a phone don't disturb the character. */
const SLACK = 4;
const NUDGE = Math.PI / 6;

/** Lets people turn the character by dragging it, or with the arrow keys. */
export function useTurnControl(inside: RefObject<HTMLElement | null>, turn: Turn) {
  useEffect(() => {
    const grip = inside.current?.closest("[data-fit-room]")?.querySelector<HTMLElement>("[data-turn]");
    if (!grip) return;
    const listening = new AbortController();
    const { signal } = listening;
    let press: { id: number; x: number; turning: boolean } | undefined;

    const describe = () => {
      const degrees = Math.round(MathUtils.radToDeg(MathUtils.euclideanModulo(turn.goal + Math.PI, Math.PI * 2) - Math.PI));
      const side = Math.abs(degrees) < 45 ? "front" : Math.abs(degrees) > 135 ? "back" : degrees > 0 ? "right side" : "left side";
      grip.setAttribute("aria-valuenow", String(degrees));
      grip.setAttribute("aria-valuetext", `Showing the ${side}`);
    };
    const end = (event: PointerEvent) => {
      if (event.pointerId !== press?.id) return;
      if (press.turning) turn.release();
      press = undefined;
      delete grip.dataset.held;
      describe();
    };

    grip.addEventListener(
      "pointerdown",
      (event) => {
        if (press || event.button !== 0) return;
        press = { id: event.pointerId, x: event.clientX, turning: false };
        grip.setPointerCapture(event.pointerId);
      },
      { signal },
    );
    grip.addEventListener(
      "pointermove",
      (event) => {
        if (event.pointerId !== press?.id) return;
        const by = event.clientX - press.x;
        if (!press.turning) {
          if (Math.abs(by) < SLACK) return;
          press.turning = true;
          grip.dataset.held = "";
          turn.grab();
        }
        press.x = event.clientX;
        // Half a turn takes a little under half the character's height, on any screen.
        turn.drag((by / (grip.clientHeight * 0.45)) * Math.PI);
      },
      { signal },
    );
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"] as const) grip.addEventListener(name, end, { signal });
    grip.addEventListener(
      "keydown",
      (event) => {
        const way = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
        if (!way) return;
        event.preventDefault();
        turn.drag(way * NUDGE);
        turn.release();
        describe();
      },
      { signal },
    );
    return () => {
      listening.abort();
      turn.release();
    };
  }, [inside, turn]);
}
