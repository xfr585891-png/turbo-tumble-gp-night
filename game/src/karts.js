// karts.js — racer definitions and the shared kart physics.
// Player and AI both drive through stepKart(); they only differ in how the
// {throttle, steer, drift} control triple is produced each frame.

import { gridSlot, offsetPoint, surfaceAt } from './track.js';

export const RACERS = [
  { name: 'YOU',        body: '#e63b2e', trim: '#ffd23f', helmet: '#fff3d6' },
  { name: 'Mango Miki', body: '#ff8c1a', trim: '#7a2d00', helmet: '#ffe9c9' },
  { name: 'Coco Lala',  body: '#17b6a6', trim: '#083f3a', helmet: '#eafffb' },
  { name: 'Pina Sol',   body: '#ffd23f', trim: '#b3540a', helmet: '#fff8dc' },
  { name: 'Rio Bravo',  body: '#3f7de0', trim: '#0d2a55', helmet: '#e8f1ff' },
  { name: 'Suki Wave',  body: '#ff5fa2', trim: '#6e1038', helmet: '#ffeef6' },
  { name: 'Koko Reef',  body: '#7ac74f', trim: '#274d12', helmet: '#f2ffe4' },
  { name: 'Vera Volta', body: '#8b5cf6', trim: '#2d1657', helmet: '#f3edff' },
];

export function createKarts() {
  return RACERS.map((racer, i) => {
    const slot = gridSlot(i);
    return {
      id: i,
      isPlayer: i === 0,
      name: racer.name,
      body: racer.body,
      trim: racer.trim,
      helmet: racer.helmet,
      x: slot.x,
      y: slot.y,
      angle: slot.angle,
      vx: 0,
      vy: 0,
      trackIndex: slot.index,
      lap: 1,
      progress: 0,          // total centerline samples covered, for ranking
      lastIndex: slot.index,
      raceTime: 0,
      lapStart: 0,
      bestLap: null,
      lastLap: null,
      finished: false,
      finishTime: null,
      finishOrder: null,
      item: null,           // held item id, see items.js
      itemTimer: 0,         // AI countdown before using a held item
      shieldUntil: 0,
      starUntil: 0,
      boostUntil: 0,
      spinUntil: 0,
      spinAngle: 0,
      driftCharge: 0,       // seconds of drift banked toward a mini-turbo
      drifting: false,
      driftDir: 0,
      offroad: false,
      surface: 'road',
      skill: i === 0 ? 1 : 0.92 + ((i * 37) % 10) / 90,  // AI pace spread
      laneBias: i === 0 ? 0 : ((i * 53) % 90) - 45,      // preferred offset
      wobble: i * 1.7,
    };
  });
}

export function speedOf(kart) {
  return Math.hypot(kart.vx, kart.vy);
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// Advance one kart by dt seconds. `now` is race-clock seconds, used for the
// timed effects (boost / shield / star / spin) so pause freezes them too.
export function stepKart(kart, control, dt, now) {
  const surface = surfaceAt(kart.x, kart.y, kart.trackIndex);
  kart.surface = surface.kind;
  kart.offroad = surface.kind !== 'road';
  kart.trackIndex = surface.index;

  const spinning = now < kart.spinUntil;
  const boosted = now < kart.boostUntil;
  const starred = now < kart.starUntil;

  // Forward / sideways decomposition of velocity in kart space.
  const fx = Math.cos(kart.angle);
  const fy = Math.sin(kart.angle);
  let forward = kart.vx * fx + kart.vy * fy;
  let sideways = -kart.vx * fy + kart.vy * fx;

  const topSpeed = starred ? 400 : boosted ? 390 : kart.surface === 'road' ? 305
    : kart.surface === 'sand' ? 215 : 150;
  const accel = boosted || starred ? 380 : 245;

  if (spinning) {
    kart.spinAngle += dt * 14;
    forward *= Math.max(0, 1 - dt * 3.2);
    sideways *= Math.max(0, 1 - dt * 3.2);
    kart.drifting = false;
    kart.driftCharge = 0;
  } else {
    if (control.throttle > 0) {
      forward += accel * control.throttle * dt;
    } else if (control.throttle < 0) {
      forward += (forward > 12 ? -400 : -140) * dt;   // brake, then reverse
    }
    // Rolling drag, stronger off the asphalt.
    const drag = kart.surface === 'road' ? 0.55 : 1.5;
    forward -= forward * drag * dt * (Math.abs(forward) > topSpeed ? 2.6 : 0.32);
    if (forward > topSpeed) forward = Math.max(topSpeed, forward - 320 * dt);
    if (forward < -90) forward = -90;

    // Steering bites harder at speed, and a drift locks in extra yaw.
    const speedFactor = Math.min(1, Math.abs(forward) / 110);
    const wantDrift = control.drift && Math.abs(control.steer) > 0.25 && forward > 135;
    if (wantDrift && !kart.drifting) {
      kart.drifting = true;
      kart.driftDir = Math.sign(control.steer);
      kart.driftCharge = 0;
    }
    if (kart.drifting) {
      if (!control.drift || forward < 85) {
        // Releasing the drift pays out a tiered mini-turbo.
        if (kart.driftCharge > 1.15) kart.boostUntil = Math.max(kart.boostUntil, now + 1.15);
        else if (kart.driftCharge > 0.55) kart.boostUntil = Math.max(kart.boostUntil, now + 0.65);
        kart.drifting = false;
        kart.driftCharge = 0;
      } else {
        kart.driftCharge += dt;
        kart.angle += kart.driftDir * 2.55 * speedFactor * dt;
      }
    } else {
      kart.angle += control.steer * 2.35 * speedFactor * dt * (forward < 0 ? -1 : 1);
    }

    // Grip: kill sideways velocity. Drifting keeps a controlled slide.
    const grip = kart.drifting ? 2.1 : kart.surface === 'road' ? 9.5 : 6.5;
    sideways *= Math.max(0, 1 - grip * dt);
    if (kart.drifting) sideways += kart.driftDir * 95 * dt;
  }

  const nfx = Math.cos(kart.angle);
  const nfy = Math.sin(kart.angle);
  kart.vx = nfx * forward - nfy * sideways;
  kart.vy = nfy * forward + nfx * sideways;
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;

  // Island bounds: soft wall at the water's edge.
  kart.x = Math.max(70, Math.min(2530, kart.x));
  kart.y = Math.max(60, Math.min(1740, kart.y));
}

// One spin per hit, and a shield or star eats the hit instead. Returns what
// happened so the caller can play the right sound: 'spin' | 'blocked' | null.
export function applyHit(kart, now) {
  if (now < kart.spinUntil) return null;
  if (now < kart.starUntil) return 'blocked';
  if (now < kart.shieldUntil) {
    kart.shieldUntil = 0;
    return 'blocked';
  }
  kart.spinUntil = now + 1.15;
  kart.spinAngle = 0;
  kart.boostUntil = 0;
  return 'spin';
}

// Put a kart back on the racing line, facing along the track (R key, and
// the AI's recovery when it beaches itself).
export function resetToTrack(kart) {
  const p = offsetPoint(kart.trackIndex, 0);
  kart.x = p.x;
  kart.y = p.y;
  kart.angle = p.angle;
  kart.vx = 0;
  kart.vy = 0;
  kart.spinUntil = 0;
  kart.drifting = false;
  kart.driftCharge = 0;
}

export { wrapAngle };
