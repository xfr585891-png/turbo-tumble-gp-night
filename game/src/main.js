// main.js — race orchestration for Turbo Tumble GP.
// Owns the game state (menu / countdown / racing / paused / results), the
// lap and position bookkeeping, item-box and boost-pad pickups, and the
// deterministic screenshot setups (?shot=start|play|end&seed=N) that pose
// the race for the store page without touching normal gameplay.

import { SAMPLE_COUNT, START_INDEX, buildBoostPads, buildDecorations, buildItemBoxes, makeRng, offsetPoint } from './track.js';
import { createKarts, resetToTrack, speedOf, stepKart } from './karts.js';
import { collideKarts, rollItem, stepHazards, useItem } from './items.js';
import { aiControl } from './ai.js';
import { GameAudio } from './audio.js';
import { Input } from './input.js';
import { Renderer } from './render.js';

const TOTAL_LAPS = 3;

class Game {
  constructor(canvas) {
    const params = new URLSearchParams(window.location.search);
    this.seed = Number(params.get('seed') || 1) || 1;
    this.shot = params.get('shot');
    this.rng = makeRng(this.seed * 104729 + 7);
    this.audio = new GameAudio();
    this.renderer = new Renderer(canvas);
    this.decorations = buildDecorations(this.seed);
    this.totalLaps = TOTAL_LAPS;
    this.time = 0;            // wall-clock-ish seconds, drives animation
    this.startButton = null;
    this.banner = null;
    this.input = new Input(canvas, {
      onFirstGesture: () => this.audio.unlock(),
      onPause: () => this.togglePause(),
      onMute: () => this.audio.toggleMute(),
      onReset: () => { if (this.state === 'racing') resetToTrack(this.karts[0]); },
      onUseItem: () => this.playerUseItem(),
      onConfirm: () => { if (this.state === 'menu' || this.state === 'results') this.startRace(); },
      onPointer: (x, y) => this.handlePointer(x, y),
    });
    this.resetRace();
    if (this.shot) this.setupShot(this.shot);
    this.lastFrame = performance.now();
    requestAnimationFrame((t) => this.frame(t));
  }

  resetRace() {
    this.karts = createKarts();
    for (const kart of this.karts) {
      // Progress is measured in centerline samples past the start line, so
      // grid slots behind the line start slightly negative.
      const behind = (START_INDEX - kart.trackIndex + SAMPLE_COUNT) % SAMPLE_COUNT;
      kart.progress = behind > SAMPLE_COUNT / 2 ? SAMPLE_COUNT - behind : -behind;
      kart.lastIndex = kart.trackIndex;
    }
    this.itemBoxes = buildItemBoxes();
    this.boostPads = buildBoostPads();
    this.world = { oils: [], coconuts: [] };
    this.state = 'menu';
    this.countdown = 3.6;
    this.lastCountBeep = 4;
    this.raceTime = 0;
    this.finishCounter = 0;
    this.banner = null;
  }

  startRace() {
    this.resetRace();
    this.state = 'countdown';
    this.audio.unlock();
  }

  togglePause() {
    if (this.state === 'racing' || this.state === 'countdown') {
      this.pausedFrom = this.state;
      this.state = 'paused';
    } else if (this.state === 'paused') {
      this.state = this.pausedFrom || 'racing';
    }
  }

  handlePointer(x, y) {
    if ((this.state === 'menu' || this.state === 'results') && this.startButton) {
      const b = this.startButton;
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) this.startRace();
    }
  }

  playerUseItem() {
    if (this.state !== 'racing') return;
    const events = [];
    useItem(this.karts[0], this.karts, this.world, this.raceTime, events);
    this.playEvents(events);
  }

  standings() {
    return [...this.karts].sort((a, b) => {
      if (a.finished && b.finished) return a.finishOrder - b.finishOrder;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
  }

  positionOf(kart) {
    return this.standings().indexOf(kart) + 1;
  }

  showBanner(text, seconds) {
    this.banner = { text, until: this.time + (seconds || 2) };
  }

  playEvents(events) {
    for (const event of events) {
      const mine = event.kart && event.kart.isPlayer;
      if (event.type === 'pickup' && mine) this.audio.pickup();
      else if (event.type === 'boost' && mine) this.audio.boost();
      else if (event.type === 'hit' || event.type === 'slip') { if (mine) this.audio.hit(); }
      else if (event.type === 'blocked' && mine) this.audio.blocked();
      else if (event.type === 'throw' && mine) this.audio.throwItem();
      else if (event.type === 'shield' && mine) this.audio.shieldUp();
      else if (event.type === 'star' && mine) this.audio.starUp();
      else if (event.type === 'bump' && mine) this.audio.bump();
    }
  }

  // Lap / finish bookkeeping from unwrapped centerline progress.
  updateProgress(kart) {
    let delta = kart.trackIndex - kart.lastIndex;
    if (delta > SAMPLE_COUNT / 2) delta -= SAMPLE_COUNT;
    if (delta < -SAMPLE_COUNT / 2) delta += SAMPLE_COUNT;
    kart.progress += delta;
    kart.lastIndex = kart.trackIndex;
    if (kart.finished) return;
    const lap = Math.floor(kart.progress / SAMPLE_COUNT) + 1;
    if (lap > kart.lap && kart.progress > 0) {
      const lapTime = this.raceTime - kart.lapStart;
      kart.lastLap = lapTime;
      if (kart.bestLap == null || lapTime < kart.bestLap) kart.bestLap = lapTime;
      kart.lapStart = this.raceTime;
      kart.lap = lap;
      if (kart.isPlayer && lap <= TOTAL_LAPS) {
        this.showBanner(lap === TOTAL_LAPS ? 'FINAL LAP!' : 'LAP ' + lap + '/' + TOTAL_LAPS, 2.2);
        this.audio.lapJingle();
      }
    }
    if (kart.progress >= TOTAL_LAPS * SAMPLE_COUNT) {
      kart.finished = true;
      kart.finishTime = this.raceTime;
      kart.finishOrder = ++this.finishCounter;
      kart.lap = TOTAL_LAPS;
      if (kart.isPlayer) {
        this.state = 'results';
        this.audio.finishJingle();
      }
    }
  }

  updatePickups(dt) {
    for (const box of this.itemBoxes) {
      if (box.cooldown > 0) { box.cooldown -= dt; continue; }
      for (const kart of this.karts) {
        if (kart.item || kart.finished) continue;
        if (Math.hypot(kart.x - box.x, kart.y - box.y) < 38) {
          kart.item = rollItem(this.positionOf(kart), this.karts.length, this.rng);
          kart.itemTimer = 0.9 + this.rng() * 2.4;
          box.cooldown = 6;
          if (kart.isPlayer) {
            this.audio.pickup();
            this.showBanner('Item ready — press E!', 1.4);
          }
          break;
        }
      }
    }
    for (const pad of this.boostPads) {
      for (const kart of this.karts) {
        if (kart.finished) continue;
        let d = Math.abs(kart.trackIndex - pad.index);
        d = Math.min(d, SAMPLE_COUNT - d);
        if (d <= 3 && kart.surface === 'road' && Math.hypot(kart.x - pad.x, kart.y - pad.y) < 120) {
          if (this.raceTime >= kart.boostUntil && kart.isPlayer) this.audio.boost();
          kart.boostUntil = Math.max(kart.boostUntil, this.raceTime + 0.95);
        }
      }
    }
  }

  stepRace(dt) {
    const events = [];
    const playerControl = this.input.read();
    for (const kart of this.karts) {
      let control;
      if (kart.isPlayer) {
        control = kart.finished ? { throttle: 0.4, steer: 0, drift: false } : playerControl;
      } else {
        control = aiControl(kart, this.karts, this.world, dt, this.raceTime, events, this.rng);
        if (control.stuck) resetToTrack(kart);
      }
      stepKart(kart, control, dt, this.raceTime);
      this.updateProgress(kart);
      if (this.state === 'results' && kart.isPlayer) break;
    }
    collideKarts(this.karts, this.raceTime, events);
    stepHazards(this.world, this.karts, dt, this.raceTime, events);
    this.updatePickups(dt);
    this.playEvents(events);
    if (this.karts.every((k) => k.finished) && this.state === 'racing') this.state = 'results';
  }

  frame(nowMs) {
    const dt = Math.min(0.05, Math.max(0, (nowMs - this.lastFrame) / 1000));
    this.lastFrame = nowMs;
    if (this.state !== 'paused') {
      this.time += dt;
      if (this.state === 'countdown') {
        this.countdown -= dt;
        const beep = Math.ceil(this.countdown);
        if (beep !== this.lastCountBeep && beep >= 1 && beep <= 3) {
          this.lastCountBeep = beep;
          this.audio.countBeep(false);
        }
        if (this.countdown <= 0.15 && this.lastCountBeep !== 0) {
          this.lastCountBeep = 0;
          this.audio.countBeep(true);
        }
        if (this.countdown <= 0) {
          this.state = 'racing';
          this.showBanner('GO!', 1.1);
        }
      } else if (this.state === 'racing') {
        this.raceTime += dt;
        this.stepRace(dt);
      } else if (this.state === 'menu') {
        // Gentle attract mode: rivals idle on the grid, boxes bob.
        for (const kart of this.karts) kart.wobble += dt * 0.2;
      }
    }
    const player = this.karts[0];
    this.audio.setEngine(speedOf(player) / 380, this.state === 'racing');
    this.renderer.draw(this);
    requestAnimationFrame((t) => this.frame(t));
  }

  // ---- deterministic screenshot poses -------------------------------------
  // These arrange a believable mid-race tableau and freeze the clock at a
  // photogenic instant. Normal play never takes this path.

  placeKart(kart, index, offset, progress, lap) {
    const p = offsetPoint(index, offset);
    kart.x = p.x;
    kart.y = p.y;
    kart.angle = p.angle;
    kart.trackIndex = ((Math.round(index) % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT;
    kart.lastIndex = kart.trackIndex;
    kart.progress = progress;
    kart.lap = lap;
    kart.vx = Math.cos(p.angle) * 272;
    kart.vy = Math.sin(p.angle) * 272;
  }

  setupShot(kind) {
    if (kind === 'start') {
      this.state = 'countdown';
      this.countdown = 2.55;           // big "3" over the grid
      this.raceTime = 0;
      this.karts[0].item = null;
    } else if (kind === 'play') {
      this.state = 'racing';
      this.raceTime = 41.6;
      this.time = 12.3;
      // North straight, lap 2: two rivals ahead, the pack behind.
      const base = SAMPLE_COUNT + (228 - START_INDEX);
      this.placeKart(this.karts[0], 228, -18, base, 2);
      this.placeKart(this.karts[1], 244, 30, base + 16, 2);
      this.placeKart(this.karts[2], 238, -44, base + 10, 2);
      this.placeKart(this.karts[3], 219, 42, base - 9, 2);
      this.placeKart(this.karts[4], 214, -40, base - 14, 2);
      this.placeKart(this.karts[5], 207, 24, base - 21, 2);
      this.placeKart(this.karts[6], 201, -26, base - 27, 2);
      this.placeKart(this.karts[7], 194, 38, base - 34, 2);
      const player = this.karts[0];
      player.lapStart = 21.4;
      player.bestLap = 19.8;
      player.item = 'coconut';
      player.shieldUntil = this.raceTime + 6;
      player.boostUntil = this.raceTime + 0.8;
      player.drifting = true;
      player.driftCharge = 0.82;
      player.driftDir = -1;
      for (const kart of this.karts.slice(1)) {
        kart.bestLap = 19.2 + kart.id * 0.4;
        kart.lapStart = 20.4 + kart.id * 0.5;
      }
      this.karts[3].item = 'oil';
      const oilSpot = offsetPoint(216, 36);
      this.world.oils.push({ x: oilSpot.x, y: oilSpot.y, born: this.raceTime - 3, owner: 3, life: 20 });
      const cocoSpot = offsetPoint(236, -6);
      this.world.coconuts.push({
        x: cocoSpot.x, y: cocoSpot.y, angle: cocoSpot.angle,
        speed: 420, owner: 0, targetId: 2, born: this.raceTime - 0.4, life: 5,
      });
      this.showBanner('LAP 2/' + TOTAL_LAPS, 999);
      this.banner.until = this.time + 999;
    } else if (kind === 'end') {
      this.state = 'results';
      this.raceTime = 61.8;
      this.time = 30;
      const finish = TOTAL_LAPS * SAMPLE_COUNT;
      this.placeKart(this.karts[0], START_INDEX + 32, -14, finish + 32, TOTAL_LAPS);
      const player = this.karts[0];
      player.finished = true;
      player.finishTime = 61.8;
      player.finishOrder = 1;
      player.bestLap = 19.6;
      player.lastLap = 20.1;
      player.boostUntil = this.raceTime + 0.7;
      this.finishCounter = 1;
      const behind = [26, 44, 63, 88, 112, 140, 171];
      const lanes = [38, -42, 18, -24, 46, -48, 8];
      behind.forEach((gap, i) => {
        const kart = this.karts[i + 1];
        this.placeKart(kart, START_INDEX - gap, lanes[i], finish - gap, TOTAL_LAPS);
        kart.bestLap = 19.9 + i * 0.45;
        kart.lapStart = this.raceTime - 17 - i;
      });
    }
    // Freeze: screenshot mode renders the posed frame, it does not race.
    this.shotFrozen = true;
    const originalFrame = this.frame.bind(this);
    this.frame = (nowMs) => {
      this.renderer.draw(this);
      void originalFrame;
      void nowMs;
    };
  }
}

const canvas = document.getElementById('game');
const game = new Game(canvas);
window.__turboTumble = game;
