// ai.js — rival drivers. Each AI aims at a point on the racing line ahead
// of itself, brakes for the bend it can see coming, drifts the hairpin,
// steers around oil when it spots it, and spends items after a short,
// human-ish delay. Mild rubber-banding keeps the pack honest without
// teleporting anyone: pace scales a few percent with the gap to the player.

import { offsetPoint, sampleAt, SAMPLE_COUNT } from './track.js';
import { speedOf, wrapAngle } from './karts.js';
import { useItem } from './items.js';

export function aiControl(kart, karts, world, dt, now, events, rng) {
  const player = karts[0];
  const speed = speedOf(kart);

  // Lookahead grows with speed so fast karts aim further down the road.
  const lookahead = 14 + Math.floor(speed / 22);
  const lane = kart.laneBias + Math.sin(now * 0.35 + kart.wobble) * 18;
  let target = offsetPoint(kart.trackIndex + lookahead, lane);

  // Oil avoidance: if a slick sits near the aim point, swing the lane away.
  for (const oil of world.oils) {
    const dx = oil.x - target.x;
    const dy = oil.y - target.y;
    if (dx * dx + dy * dy < 130 * 130) {
      const side = (oil.x - kart.x) * Math.cos(kart.angle + Math.PI / 2) +
        (oil.y - kart.y) * Math.sin(kart.angle + Math.PI / 2);
      target = offsetPoint(kart.trackIndex + lookahead, side > 0 ? -58 : 58);
      break;
    }
  }

  const wantAngle = Math.atan2(target.y - kart.y, target.x - kart.x);
  const steerError = wrapAngle(wantAngle - kart.angle);
  const steer = Math.max(-1, Math.min(1, steerError * 2.4));

  // Corner speed from the sharpest bend in the next stretch of samples.
  let worstBend = 0;
  for (let d = 4; d < 34; d += 5) {
    worstBend = Math.max(worstBend, sampleAt(kart.trackIndex + d).bend);
  }
  let cornerSpeed = 340 - worstBend * 215;
  cornerSpeed = Math.max(150, Math.min(320, cornerSpeed));

  // Rubber band: trailing the player earns a little pace, leading loses it.
  const gapSamples = player.progress - kart.progress;
  const band = Math.max(-0.045, Math.min(0.075, gapSamples / SAMPLE_COUNT * 0.16));
  const targetSpeed = cornerSpeed * kart.skill * (1 + band);

  let throttle = 1;
  if (speed > targetSpeed + 26) throttle = -0.55;
  else if (speed > targetSpeed) throttle = 0.25;
  if (Math.abs(steerError) > 1.15 && speed < 60) throttle = -0.7; // three-point turn

  // Drift only the really tight stuff, and only while it helps.
  const drift = worstBend > 0.62 && speed > 180 && Math.abs(steer) > 0.55;

  // Item use: hold briefly, then fire — coconuts wait for a target ahead.
  if (kart.item && !kart.finished) {
    kart.itemTimer -= dt;
    if (kart.itemTimer <= 0) {
      const someoneAhead = karts.some((k) => k !== kart && k.progress > kart.progress);
      if (kart.item !== 'coconut' || someoneAhead || rng() < 0.2) {
        useItem(kart, karts, world, now, events);
      } else {
        kart.itemTimer = 0.8;
      }
    }
  }

  // Beached on the grass and barely moving: reset rather than sit there.
  if (kart.offroad && speed < 26 && now > 4) kart.stuckTime = (kart.stuckTime || 0) + dt;
  else kart.stuckTime = 0;

  return { throttle, steer, drift, stuck: kart.stuckTime > 2.4 };
}
