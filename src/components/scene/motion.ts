interface Swing {
  angle: number;
  speed: number;
}

/** Damped pendulum driven by the sideways acceleration of the rail. */
export function stepSwing(swing: Swing, push: number, dt: number): Swing {
  const step = Math.min(dt, 1 / 30);
  const speed = swing.speed + (-46 * swing.angle - 3.4 * swing.speed + push) * step;
  const angle = Math.max(-0.7, Math.min(0.7, swing.angle + speed * step));
  return { angle, speed };
}

export function place(offset: number) {
  const side = Math.sign(offset);
  const near = Math.min(Math.abs(offset), 1);
  const far = Math.max(Math.abs(offset) - 1, 0);
  const ease = near * near * (3 - 2 * near);
  return { x: side * (ease * 1.62 + far * 0.56), z: (1 - ease) * 0.75, turn: -side * ease * 1.08 };
}

export const settle = (at: number, speed: number, count: number) =>
  Math.max(0, Math.min(count - 1, Math.round(at + speed * 0.28)));
