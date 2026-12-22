// items.js — item boxes, held items and the hazards they create.
// Five items, all usable by the player and by every AI rival:
//   turbo   instant boost          shield  bubble that eats one hit
//   oil     slick dropped behind   coconut homing shot at the kart ahead
//   star    brief invincibility plus speed, and contact spins rivals

import { applyHit } from './karts.js';

export const ITEMS = {
  turbo:   { label: 'Turbo',   icon: '»', color: '#ff8c1a' },
  shield:  { label: 'Bubble',  icon: '◎', color: '#4fc3f7' },
  oil:     { label: 'Oil',     icon: '●', color: '#37474f' },
  coconut: { label: 'Coconut', icon: '✦', color: '#8d6e63' },
  star:    { label: 'Star',    icon: '★', color: '#ffd23f' },
};

const ITEM_IDS = Object.keys(ITEMS);

// Leaders get defensive toys, the back of the pack gets comebacks.
export function rollItem(position, fieldSize, rng) {
  const r = rng();
  if (position <= 2) {
    if (r < 0.34) return 'oil';
    if (r < 0.62) return 'shield';
    if (r < 0.86) return 'turbo';
    return 'coconut';
  }
  if (position >= fieldSize - 1) {
    if (r < 0.3) return 'star';
    if (r < 0.62) return 'turbo';
    if (r < 0.86) return 'coconut';
    return 'shield';
  }
  return ITEM_IDS[Math.floor(r * ITEM_IDS.length) % ITEM_IDS.length];
}

// Use the held item. `world` holds {oils, coconuts}; `events` collects
// sound cues for the caller. Returns true if something happened.
export function useItem(kart, karts, world, now, events) {
  if (!kart.item || kart.finished) return false;
  const item = kart.item;
  kart.item = null;
  if (item === 'turbo') {
    kart.boostUntil = Math.max(kart.boostUntil, now + 1.6);
    events.push({ type: 'boost', kart });
  } else if (item === 'shield') {
    kart.shieldUntil = now + 9;
    events.push({ type: 'shield', kart });
  } else if (item === 'star') {
    kart.starUntil = now + 4.2;
    events.push({ type: 'star', kart });
  } else if (item === 'oil') {
    world.oils.push({
      x: kart.x - Math.cos(kart.angle) * 46,
      y: kart.y - Math.sin(kart.angle) * 46,
      born: now,
      owner: kart.id,
      life: 26,
    });
    events.push({ type: 'oil', kart });
  } else if (item === 'coconut') {
    // Target: the nearest rival ahead in race progress, if any.
    let target = null;
    let bestGap = Infinity;
    for (const other of karts) {
      if (other === kart || other.finished) continue;
      const gap = other.progress - kart.progress;
      if (gap > -6 && gap < bestGap) { bestGap = gap; target = other; }
    }
    world.coconuts.push({
      x: kart.x + Math.cos(kart.angle) * 40,
      y: kart.y + Math.sin(kart.angle) * 40,
      angle: kart.angle,
      speed: 390,
      owner: kart.id,
      targetId: target ? target.id : null,
      born: now,
      life: 6,
    });
    events.push({ type: 'throw', kart });
  }
  return true;
}

// Move coconuts, expire oil, and resolve hazard contact. A kart that just
// dropped oil is immune to its own slick for the first second.
export function stepHazards(world, karts, dt, now, events) {
  for (const coconut of world.coconuts) {
    const target = karts.find((k) => k.id === coconut.targetId);
    if (target && !target.finished) {
      const want = Math.atan2(target.y - coconut.y, target.x - coconut.x);
      let turn = want - coconut.angle;
      while (turn > Math.PI) turn -= Math.PI * 2;
      while (turn < -Math.PI) turn += Math.PI * 2;
      coconut.angle += Math.max(-3.4 * dt, Math.min(3.4 * dt, turn));
    }
    coconut.speed = Math.min(470, coconut.speed + 190 * dt);
    coconut.x += Math.cos(coconut.angle) * coconut.speed * dt;
    coconut.y += Math.sin(coconut.angle) * coconut.speed * dt;
    coconut.life -= dt;
    for (const kart of karts) {
      if (kart.id === coconut.owner || kart.finished) continue;
      if (Math.hypot(kart.x - coconut.x, kart.y - coconut.y) < 34) {
        const result = applyHit(kart, now);
        if (result) events.push({ type: result === 'spin' ? 'hit' : 'blocked', kart });
        coconut.life = 0;
        break;
      }
    }
  }
  world.coconuts = world.coconuts.filter((c) => c.life > 0 && now - c.born < 6);

  for (const oil of world.oils) {
    oil.life -= dt;
    for (const kart of karts) {
      if (kart.finished) continue;
      if (kart.id === oil.owner && now - oil.born < 1.2) continue;
      if (Math.hypot(kart.x - oil.x, kart.y - oil.y) < 30) {
        const result = applyHit(kart, now);
        if (result) events.push({ type: result === 'spin' ? 'slip' : 'blocked', kart });
        if (result === 'spin') oil.life = 0;
      }
    }
  }
  world.oils = world.oils.filter((o) => o.life > 0);
}

// Kart-to-kart contact: push apart, and a starred kart spins whoever it
// touches. Returns nothing; sound cues go to `events`.
export function collideKarts(karts, now, events) {
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i];
      const b = karts[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = 52;
      if (dist === 0 || dist >= minDist) continue;
      const push = (minDist - dist) / 2;
      const nx = dx / dist;
      const ny = dy / dist;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      // Swap a slice of velocity along the contact normal for a soft bump.
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) {
        a.vx += nx * rel * 0.42; a.vy += ny * rel * 0.42;
        b.vx -= nx * rel * 0.42; b.vy -= ny * rel * 0.42;
        events.push({ type: 'bump', kart: a });
      }
      if (now < a.starUntil && now >= b.starUntil) {
        if (applyHit(b, now) === 'spin') events.push({ type: 'hit', kart: b });
      } else if (now < b.starUntil && now >= a.starUntil) {
        if (applyHit(a, now) === 'spin') events.push({ type: 'hit', kart: a });
      }
    }
  }
}
