// render.js — every pixel of Turbo Tumble GP is drawn here on one canvas:
// the sunset island, kerbed asphalt, karts, hazards, HUD, minimap, menus.
// The camera follows the player kart with a slight lookahead; world units
// map 1:1 to pixels at zoom 1, scaled to fit the canvas height.

import { CENTERLINE, ROAD_HALF, SHORTCUT, START_INDEX, WORLD, offsetPoint, sampleAt } from './track.js';
import { ITEMS } from './items.js';

export function formatTime(seconds) {
  if (seconds == null || !isFinite(seconds)) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.floor(window.innerWidth * dpr);
    this.canvas.height = Math.floor(window.innerHeight * dpr);
    this.viewW = window.innerWidth;
    this.viewH = window.innerHeight;
    this.dpr = dpr;
  }

  draw(game) {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const player = game.karts[0];
    const zoom = Math.max(0.72, Math.min(1.05, this.viewH / 820));
    const camX = player.x + player.vx * 0.32;
    const camY = player.y + player.vy * 0.32;

    this.drawWater(ctx, game.time);
    ctx.save();
    ctx.translate(this.viewW / 2, this.viewH / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-camX, -camY);
    this.drawIsland(ctx, game);
    this.drawShortcut(ctx);
    this.drawRoad(ctx);
    this.drawStartLine(ctx);
    this.drawBoostPads(ctx, game);
    this.drawDecorations(ctx, game, camX, camY, zoom);
    this.drawOils(ctx, game);
    this.drawItemBoxes(ctx, game);
    for (const kart of game.karts) this.drawKart(ctx, kart, game);
    this.drawCoconuts(ctx, game);
    ctx.restore();

    this.drawSunsetVignette(ctx);
    if (game.state === 'menu') this.drawMenu(ctx, game);
    else if (game.state !== 'results') {
      this.drawHud(ctx, game);
      this.drawMinimap(ctx, game);
      this.drawStandings(ctx, game);
    }
    if (game.state === 'countdown') this.drawCountdown(ctx, game);
    if (game.state === 'paused') this.drawPaused(ctx, game);
    if (game.state === 'results') this.drawResults(ctx, game);
    if (game.input.touchMode && game.state === 'racing') this.drawTouchButtons(ctx);
    if (game.banner && game.time < game.banner.until) this.drawBanner(ctx, game);
  }

  drawWater(ctx, time) {
    const g = ctx.createLinearGradient(0, 0, 0, this.viewH);
    g.addColorStop(0, '#1b6f8e');
    g.addColorStop(0.55, '#12809b');
    g.addColorStop(1, '#0b5d7d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.viewW, this.viewH);
    ctx.strokeStyle = 'rgba(255,255,255,0.13)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 26; i++) {
      const y = ((i * 97 + time * 14) % (this.viewH + 60)) - 30;
      const x = (i * 173) % Math.max(1, this.viewW);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 26, y - 6, x + 52, y);
      ctx.stroke();
    }
  }

  drawIsland(ctx, game) {
    // Sandy rim, then grass. A fat rounded blob keeps the island organic.
    ctx.fillStyle = '#f2d492';
    roundRect(ctx, 40, 30, WORLD.width - 80, WORLD.height - 60, 300);
    ctx.fill();
    ctx.fillStyle = '#e8c87e';
    roundRect(ctx, 84, 72, WORLD.width - 168, WORLD.height - 144, 260);
    ctx.fill();
    const g = ctx.createLinearGradient(0, 0, WORLD.width, WORLD.height);
    g.addColorStop(0, '#58b368');
    g.addColorStop(0.5, '#3f9e57');
    g.addColorStop(1, '#2f8a4c');
    ctx.fillStyle = g;
    roundRect(ctx, 128, 112, WORLD.width - 256, WORLD.height - 224, 220);
    ctx.fill();
    // Mown stripes across the infield grass.
    ctx.save();
    roundRect(ctx, 128, 112, WORLD.width - 256, WORLD.height - 224, 220);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    for (let x = 0; x < WORLD.width; x += 220) ctx.fillRect(x, 0, 110, WORLD.height);
    ctx.restore();
    void game;
  }

  drawShortcut(ctx) {
    ctx.strokeStyle = '#e6c87f';
    ctx.lineWidth = SHORTCUT.half * 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(SHORTCUT.x1, SHORTCUT.y1);
    ctx.lineTo(SHORTCUT.x2, SHORTCUT.y2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(160,120,60,0.5)';
    ctx.lineWidth = 4;
    ctx.setLineDash([16, 22]);
    ctx.beginPath();
    ctx.moveTo(SHORTCUT.x1, SHORTCUT.y1);
    ctx.lineTo(SHORTCUT.x2, SHORTCUT.y2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  traceCenterline(ctx) {
    ctx.beginPath();
    CENTERLINE.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
  }

  drawRoad(ctx) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    // Kerbs: alternate red / white segments slightly wider than the asphalt.
    const n = CENTERLINE.length;
    for (let i = 0; i < n; i += 4) {
      const a = CENTERLINE[i];
      const b = CENTERLINE[(i + 4) % n];
      ctx.strokeStyle = (i / 4) % 2 === 0 ? '#d93a2b' : '#f7f3e8';
      ctx.lineWidth = ROAD_HALF * 2 + 26;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    // Asphalt with a subtle two-tone wear band.
    this.traceCenterline(ctx);
    ctx.strokeStyle = '#3c4148';
    ctx.lineWidth = ROAD_HALF * 2;
    ctx.stroke();
    this.traceCenterline(ctx);
    ctx.strokeStyle = '#454b54';
    ctx.lineWidth = ROAD_HALF * 2 - 34;
    ctx.stroke();
    // Edge lines and dashed center line.
    for (const side of [-1, 1]) {
      ctx.beginPath();
      for (let i = 0; i <= n; i += 3) {
        const p = offsetPoint(i % n, side * (ROAD_HALF - 9));
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    ctx.beginPath();
    for (let i = 0; i < n; i += 8) {
      const a = CENTERLINE[i];
      const b = CENTERLINE[(i + 4) % n];
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.strokeStyle = 'rgba(255,220,120,0.55)';
    ctx.lineWidth = 5;
    ctx.stroke();
  }

  drawStartLine(ctx) {
    const p = sampleAt(START_INDEX);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    const cell = 23;
    const rows = Math.floor((ROAD_HALF * 2) / cell);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < 2; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#14161a' : '#ffffff';
        ctx.fillRect(-cell + c * cell, -ROAD_HALF + r * cell, cell, cell);
      }
    }
    ctx.restore();
    // Start gantry posts with a banner.
    const left = offsetPoint(START_INDEX, -ROAD_HALF - 34);
    const right = offsetPoint(START_INDEX, ROAD_HALF + 34);
    ctx.strokeStyle = '#5d4037';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(left.x, left.y); ctx.lineTo(right.x, right.y);
    ctx.stroke();
    ctx.fillStyle = '#ff8c1a';
    for (const post of [left, right]) {
      ctx.beginPath(); ctx.arc(post.x, post.y, 15, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawBoostPads(ctx, game) {
    for (const pad of game.boostPads) {
      ctx.save();
      ctx.translate(pad.x, pad.y);
      ctx.rotate(pad.angle);
      const pulse = 0.72 + Math.sin(game.time * 6 + pad.index) * 0.28;
      ctx.fillStyle = 'rgba(255,140,26,' + (0.32 * pulse).toFixed(3) + ')';
      roundRect(ctx, -34, -ROAD_HALF + 16, 68, ROAD_HALF * 2 - 32, 12);
      ctx.fill();
      ctx.strokeStyle = '#ffb347';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      for (const dx of [-16, 8]) {
        ctx.beginPath();
        ctx.moveTo(dx - 12, -38);
        ctx.lineTo(dx + 12, 0);
        ctx.lineTo(dx - 12, 38);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawDecorations(ctx, game, camX, camY, zoom) {
    const halfW = this.viewW / zoom / 2 + 120;
    const halfH = this.viewH / zoom / 2 + 120;
    const visible = (x, y) => Math.abs(x - camX) < halfW && Math.abs(y - camY) < halfH;
    const deco = game.decorations;
    for (const f of deco.flowers) {
      if (!visible(f.x, f.y)) continue;
      ctx.fillStyle = f.tone > 0.5 ? '#ff8fb3' : '#ffe066';
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
    }
    for (const rock of deco.rocks) {
      if (!visible(rock.x, rock.y)) continue;
      ctx.fillStyle = rock.shade > 0.5 ? '#8d949c' : '#767e87';
      ctx.beginPath();
      ctx.ellipse(rock.x, rock.y, rock.r, rock.r * 0.72, rock.shade * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath();
      ctx.ellipse(rock.x - rock.r * 0.3, rock.y - rock.r * 0.25, rock.r * 0.4, rock.r * 0.25, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const palms = deco.palms.filter((p) => visible(p.x, p.y)).sort((a, b) => a.y - b.y);
    for (const palm of palms) this.drawPalm(ctx, palm, game.time);
  }

  drawPalm(ctx, palm, time) {
    const s = palm.size;
    ctx.save();
    ctx.translate(palm.x, palm.y);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.ellipse(10 * s, 8 * s, 30 * s, 12 * s, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8a5a33';
    ctx.lineWidth = 9 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(palm.lean * 30 * s, -26 * s, palm.lean * 52 * s, -46 * s);
    ctx.stroke();
    const topX = palm.lean * 52 * s;
    const topY = -46 * s;
    const sway = Math.sin(time * 1.3 + palm.x * 0.01) * 0.05;
    ctx.strokeStyle = palm.hue > 0.5 ? '#1e8a4c' : '#27a35c';
    ctx.lineWidth = 7 * s;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + sway;
      ctx.beginPath();
      ctx.moveTo(topX, topY);
      ctx.quadraticCurveTo(
        topX + Math.cos(a) * 34 * s, topY + Math.sin(a) * 20 * s - 14 * s,
        topX + Math.cos(a) * 52 * s, topY + Math.sin(a) * 34 * s + 6 * s);
      ctx.stroke();
    }
    ctx.fillStyle = '#6d4c2f';
    for (const dx of [-7, 7]) {
      ctx.beginPath(); ctx.arc(topX + dx * s, topY + 6 * s, 6 * s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  drawOils(ctx, game) {
    for (const oil of game.world.oils) {
      ctx.fillStyle = 'rgba(20,24,32,0.85)';
      ctx.beginPath();
      ctx.ellipse(oil.x, oil.y, 30, 21, oil.born, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(120,180,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(oil.x - 8, oil.y - 6, 12, 6, -0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawItemBoxes(ctx, game) {
    for (const box of game.itemBoxes) {
      if (box.cooldown > 0) continue;
      const bob = Math.sin(game.time * 3.2 + box.spin) * 4;
      ctx.save();
      ctx.translate(box.x, box.y + bob);
      ctx.rotate(Math.sin(game.time * 1.8 + box.spin) * 0.24);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      roundRect(ctx, -19, -14 - bob, 38, 12, 6); ctx.fill();
      const g = ctx.createLinearGradient(-20, -20, 20, 20);
      g.addColorStop(0, '#ffe066');
      g.addColorStop(0.55, '#ffb347');
      g.addColorStop(1, '#ff8c1a');
      ctx.fillStyle = g;
      roundRect(ctx, -20, -20, 40, 40, 9); ctx.fill();
      ctx.strokeStyle = '#fff3d6';
      ctx.lineWidth = 3;
      roundRect(ctx, -20, -20, 40, 40, 9); ctx.stroke();
      ctx.fillStyle = '#7a2d00';
      ctx.font = 'bold 27px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', 0, 1);
      ctx.restore();
    }
  }

  drawCoconuts(ctx, game) {
    for (const c of game.world.coconuts) {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath(); ctx.arc(c.x + 4, c.y + 7, 13, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#7a4a21';
      ctx.beginPath(); ctx.arc(c.x, c.y, 14, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#5d3715';
      for (const [dx, dy] of [[-4, -3], [4, -3], [0, 4]]) {
        ctx.beginPath(); ctx.arc(c.x + dx, c.y + dy, 2.6, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#2e9e57';
      ctx.beginPath(); ctx.ellipse(c.x, c.y - 14, 9, 4, 0.5, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawKart(ctx, kart, game) {
    const now = game.raceTime;
    const spinning = now < kart.spinUntil;
    ctx.save();
    ctx.translate(kart.x, kart.y);
    // Boost flames behind the kart.
    if (now < kart.boostUntil || now < kart.starUntil) {
      const flicker = 26 + Math.sin(game.time * 42 + kart.id * 9) * 9;
      ctx.save();
      ctx.rotate(kart.angle);
      const flame = ctx.createLinearGradient(-24, 0, -24 - flicker - 26, 0);
      flame.addColorStop(0, now < kart.starUntil ? '#ffe066' : '#ffb347');
      flame.addColorStop(1, 'rgba(255,80,30,0)');
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(-22, -11);
      ctx.lineTo(-24 - flicker - 24, 0);
      ctx.lineTo(-22, 11);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(4, 8, 30, 19, kart.angle, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(kart.angle + (spinning ? kart.spinAngle : 0));
    // Wheels.
    ctx.fillStyle = '#17191d';
    for (const [wx, wy] of [[16, -19], [16, 13], [-18, -20], [-18, 14]]) {
      roundRect(ctx, wx - 8, wy, 16, 9, 3); ctx.fill();
    }
    // Body, nose and side pods.
    ctx.fillStyle = kart.body;
    roundRect(ctx, -26, -17, 54, 34, 13); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(26, -12); ctx.lineTo(40, 0); ctx.lineTo(26, 12); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = kart.trim;
    roundRect(ctx, -26, -17, 15, 34, 7); ctx.fill();       // rear wing base
    roundRect(ctx, -31, -22, 8, 44, 4); ctx.fill();       // spoiler
    ctx.fillRect(-4, -17, 7, 34);                          // racing stripe
    // Seat and driver.
    ctx.fillStyle = '#23262c';
    ctx.beginPath(); ctx.arc(-6, 0, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = kart.helmet;
    ctx.beginPath(); ctx.arc(-4, 0, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = kart.body;
    ctx.beginPath(); ctx.arc(-4, 0, 10, -0.7, 0.7); ctx.lineTo(-4, 0); ctx.fill();
    ctx.fillStyle = '#20303c';
    roundRect(ctx, 1, -7, 6, 14, 3); ctx.fill();            // visor
    // Number roundel on the nose.
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(19, 0, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#23262c';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(kart.id + 1), 19, 0.5);
    ctx.restore();

    // Shield bubble and star sparkle ring.
    if (now < kart.shieldUntil) {
      ctx.strokeStyle = 'rgba(120,220,255,0.9)';
      ctx.fillStyle = 'rgba(120,220,255,0.18)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(kart.x, kart.y, 42, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    if (now < kart.starUntil) {
      ctx.fillStyle = '#ffe066';
      for (let i = 0; i < 6; i++) {
        const a = game.time * 7 + (i / 6) * Math.PI * 2;
        const sx = kart.x + Math.cos(a) * 44;
        const sy = kart.y + Math.sin(a) * 44;
        ctx.beginPath(); ctx.arc(sx, sy, 4, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Drift smoke.
    if (kart.drifting) {
      ctx.fillStyle = kart.driftCharge > 1.15 ? 'rgba(255,170,60,0.55)'
        : kart.driftCharge > 0.55 ? 'rgba(110,200,255,0.5)' : 'rgba(240,240,240,0.45)';
      for (const side of [-1, 1]) {
        const bx = kart.x - Math.cos(kart.angle) * 24 - Math.sin(kart.angle) * side * 15;
        const by = kart.y - Math.sin(kart.angle) * 24 + Math.cos(kart.angle) * side * 15;
        ctx.beginPath(); ctx.arc(bx, by, 9 + kart.driftCharge * 5, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (kart.isPlayer) {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 3;
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeText('▼ YOU', kart.x, kart.y - 46);
      ctx.fillText('▼ YOU', kart.x, kart.y - 46);
    }
  }

  drawSunsetVignette(ctx) {
    const g = ctx.createRadialGradient(
      this.viewW / 2, this.viewH * 0.42, this.viewH * 0.35,
      this.viewW / 2, this.viewH * 0.55, this.viewH * 0.95);
    g.addColorStop(0, 'rgba(255,170,80,0.06)');
    g.addColorStop(1, 'rgba(70,20,60,0.24)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.viewW, this.viewH);
  }

  panel(ctx, x, y, w, h) {
    ctx.fillStyle = 'rgba(16,24,34,0.72)';
    roundRect(ctx, x, y, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, x, y, w, h, 14);
    ctx.stroke();
  }

  drawHud(ctx, game) {
    const player = game.karts[0];
    const position = game.positionOf(player);
    // Top-left: lap and position, big and readable.
    this.panel(ctx, 16, 16, 252, 96);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText('LAP ' + Math.min(player.lap, game.totalLaps) + '/' + game.totalLaps, 32, 58);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 25px system-ui, sans-serif';
    ctx.fillText(position + ordinal(position) + ' / ' + game.karts.length, 32, 94);
    ctx.fillStyle = '#bfe9ff';
    ctx.font = '600 16px system-ui, sans-serif';
    ctx.fillText(player.name, 150, 94);

    // Top-center: race clock and lap times.
    this.panel(ctx, this.viewW / 2 - 132, 16, 264, 76);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(formatTime(game.raceTime), this.viewW / 2, 52);
    ctx.fillStyle = '#bfe9ff';
    ctx.font = '600 14px system-ui, sans-serif';
    const lapNow = player.finished ? player.lastLap : game.raceTime - player.lapStart;
    ctx.fillText('lap ' + formatTime(lapNow) + '   best ' + formatTime(player.bestLap), this.viewW / 2, 78);

    // Bottom-left: held item slot.
    this.panel(ctx, 16, this.viewH - 112, 150, 96);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#bfe9ff';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText('ITEM  [E]', 91, this.viewH - 88);
    if (player.item) {
      const item = ITEMS[player.item];
      ctx.fillStyle = item.color;
      roundRect(ctx, 56, this.viewH - 82, 70, 46, 12);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 28px system-ui, sans-serif';
      ctx.fillText(item.icon, 91, this.viewH - 48);
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.fillText(item.label, 91, this.viewH - 24);
    } else {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.setLineDash([6, 6]);
      roundRect(ctx, 56, this.viewH - 80, 70, 52, 12);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.fillText('grab a ?', 91, this.viewH - 48);
    }

    // Bottom-right: speed and control hints.
    const kmh = Math.round(Math.hypot(player.vx, player.vy) * 0.55);
    this.panel(ctx, this.viewW - 196, this.viewH - 112, 180, 96);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 36px system-ui, sans-serif';
    ctx.fillText(String(kmh), this.viewW - 106, this.viewH - 58);
    ctx.fillStyle = '#bfe9ff';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText('km/h', this.viewW - 106, this.viewH - 38);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('Shift drift · R reset · P pause',
      this.viewW - 106, this.viewH - 20);
    if (player.drifting) {
      ctx.fillStyle = player.driftCharge > 1.15 ? '#ffaa3c' : '#6ec8ff';
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillText('DRIFT!', this.viewW - 106, this.viewH - 122);
    }
  }

  drawMinimap(ctx, game) {
    const w = 236;
    const h = 164;
    const x = this.viewW - w - 16;
    const y = 16;
    this.panel(ctx, x, y, w, h);
    const sx = (w - 24) / WORLD.width;
    const sy = (h - 24) / WORLD.height;
    const s = Math.min(sx, sy);
    const ox = x + (w - WORLD.width * s) / 2;
    const oy = y + (h - WORLD.height * s) / 2;
    ctx.beginPath();
    CENTERLINE.forEach((p, i) => {
      const px = ox + p.x * s;
      const py = oy + p.y * s;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.strokeStyle = '#f7f3e8';
    ctx.lineWidth = 7;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.strokeStyle = '#3c4148';
    ctx.lineWidth = 4;
    ctx.stroke();
    const start = sampleAt(START_INDEX);
    ctx.fillStyle = '#ffd23f';
    ctx.fillRect(ox + start.x * s - 3, oy + start.y * s - 3, 6, 6);
    for (const kart of game.karts) {
      ctx.fillStyle = kart.body;
      ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.5)';
      ctx.lineWidth = kart.isPlayer ? 2.5 : 1.2;
      ctx.beginPath();
      ctx.arc(ox + kart.x * s, oy + kart.y * s, kart.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  drawStandings(ctx, game) {
    const order = game.standings();
    const x = 16;
    const y = 124;
    this.panel(ctx, x, y, 196, 30 + order.length * 24);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillText('STANDINGS', x + 14, y + 22);
    order.forEach((kart, i) => {
      const rowY = y + 48 + i * 24;
      ctx.fillStyle = kart.body;
      roundRect(ctx, x + 12, rowY - 12, 14, 14, 4);
      ctx.fill();
      ctx.fillStyle = kart.isPlayer ? '#ffd23f' : '#ffffff';
      ctx.font = (kart.isPlayer ? 'bold ' : '600 ') + '14px system-ui, sans-serif';
      const label = (i + 1) + '. ' + kart.name + (kart.finished ? '  🏁' : '');
      ctx.fillText(label, x + 34, rowY);
    });
  }

  drawMenu(ctx, game) {
    ctx.fillStyle = 'rgba(24,14,44,0.42)';
    ctx.fillRect(0, 0, this.viewW, this.viewH);
    const cx = this.viewW / 2;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23f';
    ctx.strokeStyle = 'rgba(90,30,0,0.85)';
    ctx.lineWidth = 8;
    ctx.font = '900 76px system-ui, sans-serif';
    ctx.strokeText('TURBO TUMBLE GP', cx, this.viewH * 0.3);
    ctx.fillText('TURBO TUMBLE GP', cx, this.viewH * 0.3);
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 22px system-ui, sans-serif';
    ctx.fillText('Sunset Palm Circuit · 8 racers · 3 laps · items, drifts and one sandy shortcut',
      cx, this.viewH * 0.3 + 44);
    // Start button (click target mirrored in main.js via game.startButton).
    const bw = 320;
    const bh = 74;
    const bx = cx - bw / 2;
    const by = this.viewH * 0.52;
    game.startButton = { x: bx / this.viewW, y: by / this.viewH, w: bw / this.viewW, h: bh / this.viewH };
    const g = ctx.createLinearGradient(bx, by, bx, by + bh);
    g.addColorStop(0, '#ffb347');
    g.addColorStop(1, '#ff7a1a');
    ctx.fillStyle = g;
    roundRect(ctx, bx, by, bw, bh, 20);
    ctx.fill();
    ctx.strokeStyle = '#fff3d6';
    ctx.lineWidth = 3;
    roundRect(ctx, bx, by, bw, bh, 20);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 34px system-ui, sans-serif';
    ctx.fillText('🏁  START RACE', cx, by + 50);
    ctx.font = '600 17px system-ui, sans-serif';
    ctx.fillStyle = '#ffe9c9';
    ctx.fillText('Arrows / WASD drive · Shift or Space drift (release for boost) · E item · R reset',
      cx, by + bh + 44);
    ctx.fillText('Mouse: hold left / right side of the screen to steer · P pause · M mute',
      cx, by + bh + 72);
  }

  drawCountdown(ctx, game) {
    const n = Math.ceil(game.countdown);
    const label = game.countdown > 0.15 ? String(Math.min(3, Math.max(1, n))) : 'GO!';
    ctx.textAlign = 'center';
    ctx.font = '900 150px system-ui, sans-serif';
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 14;
    ctx.strokeText(label, this.viewW / 2, this.viewH * 0.36);
    ctx.fillStyle = label === 'GO!' ? '#7ac74f' : '#ffd23f';
    ctx.fillText(label, this.viewW / 2, this.viewH * 0.36);
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.lineWidth = 6;
    ctx.strokeText('LAP 1/' + game.totalLaps + ' — get ready…', this.viewW / 2, this.viewH * 0.36 + 48);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('LAP 1/' + game.totalLaps + ' — get ready…', this.viewW / 2, this.viewH * 0.36 + 48);
  }

  drawPaused(ctx, game) {
    ctx.fillStyle = 'rgba(10,16,26,0.55)';
    ctx.fillRect(0, 0, this.viewW, this.viewH);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 56px system-ui, sans-serif';
    ctx.fillText('PAUSED', this.viewW / 2, this.viewH * 0.44);
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.fillText('Press P to resume · M to ' + (game.audio.muted ? 'unmute' : 'mute'),
      this.viewW / 2, this.viewH * 0.44 + 44);
  }

  drawResults(ctx, game) {
    ctx.fillStyle = 'rgba(16,12,36,0.58)';
    ctx.fillRect(0, 0, this.viewW, this.viewH);
    const cx = this.viewW / 2;
    const order = game.standings();
    const playerPlace = order.findIndex((k) => k.isPlayer) + 1;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23f';
    ctx.font = '900 58px system-ui, sans-serif';
    ctx.fillText(playerPlace === 1 ? '🏆 YOU WIN!' : '🏁 FINISH — ' + playerPlace + ordinal(playerPlace),
      cx, this.viewH * 0.2);
    const panelW = 520;
    const panelH = 64 + order.length * 40;
    const px = cx - panelW / 2;
    const py = this.viewH * 0.26;
    this.panel(ctx, px, py, panelW, panelH);
    ctx.fillStyle = '#bfe9ff';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText('FINAL RESULTS', cx, py + 34);
    order.forEach((kart, i) => {
      const rowY = py + 74 + i * 40;
      ctx.fillStyle = kart.body;
      roundRect(ctx, px + 36, rowY - 17, 22, 22, 6);
      ctx.fill();
      ctx.textAlign = 'left';
      ctx.fillStyle = kart.isPlayer ? '#ffd23f' : '#ffffff';
      ctx.font = (kart.isPlayer ? 'bold ' : '600 ') + '21px system-ui, sans-serif';
      ctx.fillText((i + 1) + '.  ' + kart.name, px + 72, rowY);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#bfe9ff';
      ctx.font = '600 19px system-ui, sans-serif';
      ctx.fillText(kart.finishTime != null ? formatTime(kart.finishTime)
        : 'best ' + formatTime(kart.bestLap), px + panelW - 36, rowY);
      ctx.textAlign = 'center';
    });
    // Race-again button.
    const bw = 300;
    const bh = 62;
    const bx = cx - bw / 2;
    const by = py + panelH + 26;
    game.startButton = { x: bx / this.viewW, y: by / this.viewH, w: bw / this.viewW, h: bh / this.viewH };
    ctx.fillStyle = '#ff8c1a';
    roundRect(ctx, bx, by, bw, bh, 18);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 27px system-ui, sans-serif';
    ctx.fillText('RACE AGAIN', cx, by + 42);
  }

  drawTouchButtons(ctx) {
    const labels = [
      [0.02, '◀'], [0.16, '▶'], [0.72, 'DRIFT'], [0.88, 'GAS'],
    ];
    ctx.textAlign = 'center';
    for (const [fx, label] of labels) {
      const x = fx * this.viewW;
      const y = this.viewH * 0.76;
      ctx.fillStyle = 'rgba(16,24,34,0.5)';
      roundRect(ctx, x, y, this.viewW * 0.11, this.viewH * 0.18, 16);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillText(label, x + this.viewW * 0.055, y + this.viewH * 0.1);
    }
    ctx.fillStyle = 'rgba(16,24,34,0.5)';
    roundRect(ctx, this.viewW * 0.88, this.viewH * 0.52, this.viewW * 0.11, this.viewH * 0.18, 16);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText('ITEM', this.viewW * 0.935, this.viewH * 0.62);
  }

  drawBanner(ctx, game) {
    ctx.textAlign = 'center';
    ctx.font = '900 44px system-ui, sans-serif';
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 9;
    ctx.strokeText(game.banner.text, this.viewW / 2, this.viewH * 0.24);
    ctx.fillStyle = '#ffd23f';
    ctx.fillText(game.banner.text, this.viewW / 2, this.viewH * 0.24);
  }
}

export function ordinal(n) {
  if (n === 1) return 'st';
  if (n === 2) return 'nd';
  if (n === 3) return 'rd';
  return 'th';
}
