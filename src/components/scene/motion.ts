export interface Swing {
  angle: number;
  speed: number;
}

/** Damped pendulum driven by the sideways acceleration of the rail. */
export function stepSwing(s: Swing, push: number, dt: number): Swing {
  const h = Math.min(dt, 1 / 30);
  const speed = s.speed + (-46 * s.angle - 3.4 * s.speed + push) * h;
  const angle = Math.max(-0.7, Math.min(0.7, s.angle + speed * h));
  return { angle, speed };
}

/** Where a garment sits on the rail when it is `d` places from the centre. */
export function place(d: number) {
  const side = Math.sign(d);
  const near = Math.min(Math.abs(d), 1);
  const far = Math.max(Math.abs(d) - 1, 0);
  const ease = near * near * (3 - 2 * near);
  return { x: side * (ease * 1.62 + far * 0.56), z: (1 - ease) * 0.75, turn: -side * ease * 1.08 };
}

/** Nearest resting place for a flick, given position and speed in items per second. */
export const settle = (at: number, speed: number, count: number) => Math.max(0, Math.min(count - 1, Math.round(at + speed * 0.28)));
