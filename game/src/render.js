// The picture: a pseudo-3D chase view. The road is a loop of segments; each
// frame the renderer projects the segments ahead of the camera onto the
// screen, paints them far to near, then paints the sprites and cars back to
// front, clipping them against the hills. The HUD and the title, countdown,
// pause and results screens are painted on the same canvas, so a screenshot
// always shows the game as it really looks.

import {
  CAMERA_DEPTH,
  CAMERA_HEIGHT,
  CAR_WIDTH,
  CELL_HEIGHT,
  CELL_RADIUS,
  DRAW_DISTANCE,
  FONT,
  LAPS,
  PALETTE,
  PLAYER,
  PLAYER_Z,
  ROAD_WIDTH,
  SEGMENT_LENGTH,
  SPRITE_WIDTH,
  VIEW,
} from './config.js';
import { findSegment, segmentAt, segments, TRACK_LENGTH } from './track.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_RESULTS = 'results';

function interpolate(a, b, t) {
  return a + (b - a) * t;
}

/** Fog thickens with distance: 0 up close, 1 at the draw distance. */
function fogFor(n) {
  const t = n / DRAW_DISTANCE;
  return t * t * 0.9;
}

/** Project a world point into screen space, in place. */
function project(p, cameraX, cameraY, cameraZ) {
  p.camera.x = p.world.x - cameraX;
  p.camera.y = p.world.y - cameraY;
  p.camera.z = p.world.z - cameraZ;
  p.screen.scale = CAMERA_DEPTH / p.camera.z;
  p.screen.x = Math.round(VIEW.width / 2 + (p.screen.scale * p.camera.x * VIEW.width) / 2);
  p.screen.y = Math.round(VIEW.height / 2 - (p.screen.scale * p.camera.y * VIEW.height) / 2);
  p.screen.w = Math.round((p.screen.scale * ROAD_WIDTH * VIEW.width) / 2);
}

function polygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.lineTo(x4, y4);
  ctx.closePath();
  ctx.fill();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const width = VIEW.width;
  const height = VIEW.height;
  let scaleX = 1;
  let scaleY = 1;
  let offsetX = 0;
  let offsetY = 0;

  // Dust kicked up by the player's car; each puff has a screen spot, a size
  // and a life in frames.
  const dust = [];

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    scaleX = canvas.width / width;
    scaleY = canvas.height / height;
    offsetX = 0;
    offsetY = 0;
  }

  function resetTransform() {
    ctx.setTransform(scaleX, 0, 0, scaleY, offsetX, offsetY);
  }

  /** The sky, the low sun, the sea and the headland along the horizon. */
  function drawBackground(horizonY) {
    const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
    sky.addColorStop(0, PALETTE.skyTop);
    sky.addColorStop(0.55, PALETTE.skyMid);
    sky.addColorStop(1, PALETTE.skyLow);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, horizonY + 2);
    // The sun hangs low over the sea.
    ctx.fillStyle = PALETTE.sun;
    ctx.beginPath();
    ctx.arc(width * 0.76, horizonY - 66, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 209, 102, 0.25)';
    ctx.beginPath();
    ctx.arc(width * 0.76, horizonY - 66, 66, 0, Math.PI * 2);
    ctx.fill();
    // The sea, with a glinting path under the sun.
    ctx.fillStyle = PALETTE.sea;
    ctx.fillRect(0, horizonY, width, 90);
    ctx.fillStyle = 'rgba(255, 209, 102, 0.35)';
    ctx.fillRect(width * 0.76 - 26, horizonY, 52, 90);
    // A dark headland on the far shore.
    ctx.fillStyle = '#2a3550';
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.lineTo(width * 0.2, horizonY - 34);
    ctx.lineTo(width * 0.42, horizonY - 8);
    ctx.lineTo(width * 0.6, horizonY - 26);
    ctx.lineTo(width * 0.78, horizonY - 4);
    ctx.lineTo(width, horizonY - 18);
    ctx.lineTo(width, horizonY);
    ctx.closePath();
    ctx.fill();
  }

  /** One road segment: grass, kerbs, asphalt, lane lines, finish, boost. */
  function drawSegment(x1, y1, w1, x2, y2, w2, fog, segment) {
    const light = segment.color === 'light';
    // Grass fills the gap down to the next segment.
    ctx.fillStyle = light ? PALETTE.grassLight : PALETTE.grassDark;
    ctx.fillRect(0, y2, width, y1 - y2);
    // Kerbs on both shoulders.
    const kerb1 = w1 * 1.22;
    const kerb2 = w2 * 1.22;
    polygon(ctx, x1 - kerb1, y1, x1 - w1, y1, x2 - w2, y2, x2 - kerb2, y2, light ? PALETTE.kerbLight : PALETTE.kerbDark);
    polygon(ctx, x1 + w1, y1, x1 + kerb1, y1, x2 + kerb2, y2, x2 + w2, y2, light ? PALETTE.kerbLight : PALETTE.kerbDark);
    // Asphalt.
    polygon(ctx, x1 - w1, y1, x1 + w1, y1, x2 + w2, y2, x2 - w2, y2, light ? PALETTE.roadLight : PALETTE.roadDark);
    // The start/finish line is a chequered band across the road.
    if (segment.index === 0) {
      drawChequers(x1, y1, w1, x2, y2, w2, 6);
    }
    // Lane markers on the light segments.
    if (light) {
      const lane1 = w1 * (2 / 3);
      const lane2 = w2 * (2 / 3);
      const laneA = w1 * (1 / 3);
      const laneB = w2 * (1 / 3);
      polygon(ctx, x1 - lane1, y1, x1 - lane1 + w1 * 0.02, y1, x2 - lane2 + w2 * 0.02, y2, x2 - lane2, y2, PALETTE.lineLight);
      polygon(ctx, x1 + laneA - w1 * 0.02, y1, x1 + laneA, y1, x2 + laneB, y2, x2 + laneB - w2 * 0.02, y2, PALETTE.lineLight);
    }
    // A boost pad glows teal with chevrons pointing down the road.
    if (segment.boost) {
      ctx.fillStyle = PALETTE.boost;
      ctx.globalAlpha = 0.85;
      polygon(ctx, x1 - w1 * 0.7, y1, x1 + w1 * 0.7, y1, x2 + w2 * 0.7, y2, x2 - w2 * 0.7, y2, PALETTE.boost);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#0b3d38';
      const midY = (y1 + y2) / 2;
      ctx.beginPath();
      ctx.moveTo(x1 - w1 * 0.3, midY);
      ctx.lineTo(x1, y1 - (y1 - y2) * 0.25);
      ctx.lineTo(x1 + w1 * 0.3, midY);
      ctx.lineTo(x1 + w1 * 0.3, midY + (y1 - y2) * 0.3);
      ctx.lineTo(x1, y1 + (y1 - y2) * 0.05);
      ctx.lineTo(x1 - w1 * 0.3, midY + (y1 - y2) * 0.3);
      ctx.closePath();
      ctx.fill();
    }
    // Fog softens the far road into the dusk.
    if (fog > 0.02) {
      ctx.globalAlpha = fog * 0.55;
      ctx.fillStyle = '#e8956b';
      ctx.fillRect(0, y2, width, y1 - y2);
      ctx.globalAlpha = 1;
    }
  }

  /** A chequered band across the road, `cols` squares wide. */
  function drawChequers(x1, y1, w1, x2, y2, w2, cols) {
    for (let i = 0; i < cols; i += 1) {
      const a0 = -1 + (2 * i) / cols;
      const a1 = -1 + (2 * (i + 1)) / cols;
      const dark = i % 2 === 0;
      polygon(
        ctx,
        x1 + w1 * a0, y1, x1 + w1 * a1, y1, x2 + w2 * a1, y2, x2 + w2 * a0, y2,
        dark ? '#14161c' : '#f5f1e6',
      );
    }
  }

  /** A sprite (palm, rock, billboard, gantry, spark cell) on a segment. */
  function drawSprite(sprite, segment, clipY) {
    const scale = segment.p1.screen.scale;
    // A segment right at the camera has no finite scale; nothing to draw.
    if (!Number.isFinite(scale) || scale <= 0) return;
    const destX = segment.p1.screen.x + (scale * sprite.offset * ROAD_WIDTH * width) / 2;
    const destY = segment.p1.screen.y;
    if (sprite.kind === 'gantry') {
      // The gantry spans the road: its width is the road's screen width.
      drawGantry(destX, destY, segment.p1.screen.w * 2.6, scale, clipY);
      return;
    }
    const destW = sprite.scale * scale * SPRITE_WIDTH[sprite.kind] * (width / 2);
    // Clip against the hill behind, so a sprite never floats over a crest.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, clipY);
    ctx.clip();
    if (sprite.kind === 'palm') drawPalm(destX, destY, destW);
    else if (sprite.kind === 'rock') drawRock(destX, destY, destW);
    else if (sprite.kind === 'board') drawBoard(destX, destY, destW * 1.6, segment.index);
    ctx.restore();
  }

  function drawPalm(x, y, w) {
    const h = w * 2.6;
    ctx.strokeStyle = PALETTE.treeTrunk;
    ctx.lineWidth = Math.max(2, w * 0.09);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + w * 0.12, y - h * 0.6, x + w * 0.05, y - h);
    ctx.stroke();
    ctx.fillStyle = PALETTE.treeLight;
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * Math.PI * 2 + 0.4;
      const fx = x + w * 0.05 + Math.cos(angle) * w * 0.62;
      const fy = y - h + Math.sin(angle) * w * 0.34;
      ctx.beginPath();
      ctx.moveTo(x + w * 0.05, y - h);
      ctx.quadraticCurveTo(x + w * 0.05 + Math.cos(angle) * w * 0.4, y - h + Math.sin(angle) * w * 0.14, fx, fy);
      ctx.quadraticCurveTo(x + w * 0.05 + Math.cos(angle) * w * 0.28, y - h + Math.sin(angle) * w * 0.3, x + w * 0.05, y - h);
      ctx.fill();
    }
    ctx.fillStyle = '#8a5a2b';
    ctx.beginPath();
    ctx.arc(x + w * 0.05, y - h + w * 0.06, w * 0.09, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawRock(x, y, w) {
    const h = w * 0.7;
    ctx.fillStyle = PALETTE.rock;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.5, y);
    ctx.lineTo(x - w * 0.3, y - h);
    ctx.lineTo(x + w * 0.15, y - h * 1.15);
    ctx.lineTo(x + w * 0.5, y - h * 0.4);
    ctx.lineTo(x + w * 0.4, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.rockDark;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.15, y - h * 1.15);
    ctx.lineTo(x + w * 0.5, y - h * 0.4);
    ctx.lineTo(x + w * 0.4, y);
    ctx.lineTo(x + w * 0.05, y);
    ctx.closePath();
    ctx.fill();
  }

  function drawBoard(x, y, w, index) {
    const h = w * 0.42;
    ctx.fillStyle = '#22293a';
    ctx.fillRect(x - w / 2, y - h, w, h);
    ctx.fillStyle = '#f5f1e6';
    ctx.font = `bold ${Math.max(8, w * 0.14)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(index === 200 ? 'EMBER COAST' : 'MAKE.FUN GP', x, y - h * 0.62);
    ctx.fillStyle = PALETTE.hudAccent;
    ctx.font = `bold ${Math.max(7, w * 0.09)}px ${FONT}`;
    ctx.fillText(index === 200 ? 'GRAND PRIX' : 'RACE THE SUNSET', x, y - h * 0.28);
    ctx.fillStyle = '#3a4358';
    ctx.fillRect(x - w * 0.03, y, w * 0.06, h * 0.5);
  }

  function drawGantry(x, y, w, scale, clipY) {
    const h = w * 0.16;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, clipY);
    ctx.clip();
    // Two posts at the road edges.
    ctx.fillStyle = '#22293a';
    ctx.fillRect(x - w / 2, y - h, w * 0.03, h);
    ctx.fillRect(x + w / 2 - w * 0.03, y - h, w * 0.03, h);
    // The chequered banner.
    const cols = 16;
    for (let i = 0; i < cols; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#14161c' : '#f5f1e6';
      ctx.fillRect(x - w / 2 + (w * i) / cols, y - h, w / cols, h * 0.5);
      ctx.fillStyle = i % 2 === 0 ? '#f5f1e6' : '#14161c';
      ctx.fillRect(x - w / 2 + (w * i) / cols, y - h * 0.5, w / cols, h * 0.5);
    }
    ctx.restore();
  }

  /** A spark cell: a glowing ring floating over the road. */
  function drawCell(segment, cell, clipY) {
    const scale = segment.p1.screen.scale;
    // A segment right at the camera has no finite scale; nothing to draw.
    if (!Number.isFinite(scale) || scale <= 0) return;
    const x = segment.p1.screen.x + (scale * cell.offset * ROAD_WIDTH * width) / 2;
    const y = segment.p1.screen.y - CELL_HEIGHT * scale * (width / 2);
    const r = Math.max(3, CELL_RADIUS * scale * (width / 2));
    // A ring right at the camera is about to be collected; drawing it would
    // fill the screen, so it stays hidden for its last few metres.
    if (y > clipY || r < 2 || r > 110) return;
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = PALETTE.cell;
    ctx.lineWidth = Math.max(2, r * 0.22);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 224, 102, 0.35)';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** A rival car, rear view, on its segment. */
  function drawRivalCar(rival, segment, clipY) {
    const scale = segment.p1.screen.scale;
    if (!Number.isFinite(scale) || scale <= 0) return;
    const carW = scale * CAR_WIDTH * (width / 2);
    const x = segment.p1.screen.x + (scale * rival.offset * ROAD_WIDTH * width) / 2;
    const y = segment.p1.screen.y;
    if (carW < 4 || y > clipY) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, clipY);
    ctx.clip();
    drawCarShape(x, y, carW, rival.color, 0);
    ctx.restore();
  }

  /** The player's car, big at the bottom of the screen. */
  function drawPlayerCar(player, steer, now) {
    const bounce = player.offRoad ? Math.sin(now * 31) * 3 : Math.sin(now * 9) * 0.8;
    const tilt = steer * 0.06 + (player.drifting ? steer * 0.1 : 0);
    const w = width * 0.26;
    const x = width / 2 + steer * width * 0.02;
    const y = height - height * 0.02 + bounce;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    drawCarShape(0, 0, w, '#ffd166', 1);
    ctx.restore();
    // Dust when the car slides off the road or drifts.
    if ((player.offRoad && player.speed > 800) || player.drifting) {
      for (let i = 0; i < 2; i += 1) {
        dust.push({
          x: x + (Math.random() - 0.5) * w * 0.8,
          y: y - 8,
          r: 6 + Math.random() * 10,
          life: 22,
        });
      }
    }
  }

  /** A rear-view race car: shadow, body, roof, window, spoiler, lights, wheels. */
  function drawCarShape(x, y, w, color, isPlayer) {
    const h = w * 0.52;
    // Shadow.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(x, y - h * 0.02, w * 0.52, h * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    // Wheels.
    ctx.fillStyle = '#14161c';
    ctx.fillRect(x - w * 0.5, y - h * 0.34, w * 0.1, h * 0.3);
    ctx.fillRect(x + w * 0.4, y - h * 0.34, w * 0.1, h * 0.3);
    // Body.
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.46, y - h * 0.12);
    ctx.lineTo(x - w * 0.4, y - h * 0.62);
    ctx.lineTo(x - w * 0.3, y - h * 0.78);
    ctx.lineTo(x + w * 0.3, y - h * 0.78);
    ctx.lineTo(x + w * 0.4, y - h * 0.62);
    ctx.lineTo(x + w * 0.46, y - h * 0.12);
    ctx.closePath();
    ctx.fill();
    // Roof and rear window.
    ctx.fillStyle = 'rgba(20, 24, 36, 0.85)';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.28, y - h * 0.72);
    ctx.lineTo(x - w * 0.22, y - h * 0.95);
    ctx.lineTo(x + w * 0.22, y - h * 0.95);
    ctx.lineTo(x + w * 0.28, y - h * 0.72);
    ctx.closePath();
    ctx.fill();
    // Spoiler.
    ctx.fillStyle = '#14161c';
    ctx.fillRect(x - w * 0.48, y - h * 0.98, w * 0.96, h * 0.07);
    ctx.fillRect(x - w * 0.44, y - h * 0.94, w * 0.05, h * 0.2);
    ctx.fillRect(x + w * 0.39, y - h * 0.94, w * 0.05, h * 0.2);
    // Taillights.
    ctx.fillStyle = '#ff2e3e';
    ctx.fillRect(x - w * 0.38, y - h * 0.52, w * 0.24, h * 0.09);
    ctx.fillRect(x + w * 0.14, y - h * 0.52, w * 0.24, h * 0.09);
    // Number plate / stripe for the player's car.
    ctx.fillStyle = isPlayer ? '#14161c' : 'rgba(255,255,255,0.25)';
    ctx.fillRect(x - w * 0.12, y - h * 0.42, w * 0.24, h * 0.12);
    if (isPlayer) {
      ctx.fillStyle = '#f5f1e6';
      ctx.font = `bold ${Math.max(9, w * 0.07)}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('07', x, y - h * 0.36);
    }
  }

  function drawDust() {
    for (let i = dust.length - 1; i >= 0; i -= 1) {
      const puff = dust[i];
      puff.life -= 1;
      puff.y -= 1.5;
      puff.r += 0.7;
      if (puff.life <= 0) {
        dust.splice(i, 1);
        continue;
      }
      ctx.fillStyle = `rgba(214, 196, 160, ${puff.life / 60})`;
      ctx.beginPath();
      ctx.arc(puff.x, puff.y, puff.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** The race HUD: lap, position, time, speed, score and the field bar. */
  function drawHud(world, formatTime, best) {
    const s = world.state;
    const lapNow = Math.min(s.player.lap + 1, LAPS);
    panel(16, 14, 250, 118);
    text(30, 40, `LAP ${lapNow}/${LAPS}`, 26, PALETTE.hudText, 'bold');
    text(30, 72, `POS ${s.position}${ordinal(s.position)} / 8`, 26, s.position === 1 ? PALETTE.hudAccent : PALETTE.hudText, 'bold');
    text(30, 100, `TIME ${formatTime(s.time)}`, 19, PALETTE.hudMuted);
    text(30, 122, best ? `BEST ${best}` : 'BEST —', 19, PALETTE.hudMuted);
    panel(width - 266, 14, 250, 118);
    text(width - 30, 66, `${world.speedKmh()}`, 52, PALETTE.hudText, 'bold', 'right');
    text(width - 30, 100, 'km/h', 18, PALETTE.hudMuted, 'normal', 'right');
    const ratio = s.player.speed / PLAYER.maxSpeed;
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(width - 236, 112, 190, 8);
    ctx.fillStyle = s.player.boostTime > 0 ? PALETTE.boost : PALETTE.hudAccent;
    ctx.fillRect(width - 236, 112, 190 * Math.min(1, ratio), 8);
    // Score and spark cells, bottom left.
    panel(16, height - 64, 250, 48);
    text(30, height - 32, `SCORE ${s.score}   ◆ ${s.cells}`, 20, PALETTE.hudText, 'bold');
    // The field bar: every car's place along the race, top centre.
    const barX = width / 2 - 260;
    const barW = 520;
    const barY = 34;
    ctx.fillStyle = 'rgba(12, 16, 28, 0.6)';
    ctx.fillRect(barX - 10, barY - 12, barW + 20, 24);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(barX, barY - 2, barW, 4);
    const total = LAPS * TRACK_LENGTH;
    for (const rival of s.rivals) {
      const fx = barX + (Math.min(total, rival.z) / total) * barW;
      ctx.fillStyle = rival.color;
      ctx.beginPath();
      ctx.arc(fx, barY, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    const px = barX + (Math.min(total, s.distance) / total) * barW;
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(px, barY, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#14161c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, barY, 7, 0, Math.PI * 2);
    ctx.stroke();
    // The chequered flag marks the finish on the bar.
    ctx.fillStyle = '#f5f1e6';
    ctx.fillRect(barX + barW - 3, barY - 10, 6, 20);
  }

  function ordinal(n) {
    if (n === 1) return 'st';
    if (n === 2) return 'nd';
    if (n === 3) return 'rd';
    return 'th';
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = PALETTE.hudPanel;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
  }

  function text(x, y, str, size, color, weight = 'normal', align = 'left') {
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y);
  }

  function centerText(str, y, size, color, weight = 'bold') {
    text(width / 2, y, str, size, color, weight, 'center');
  }

  function drawTitle(world, best) {
    ctx.fillStyle = 'rgba(10, 12, 24, 0.55)';
    ctx.fillRect(0, 0, width, height);
    centerText('EMBER COAST', height * 0.22, 92, PALETTE.hudAccent);
    centerText('GRAND PRIX', height * 0.22 + 88, 92, PALETTE.hudText);
    centerText('Three laps around the coast at sunset. Beat seven rivals.', height * 0.22 + 158, 24, PALETTE.hudMuted, 'normal');
    centerText('Press ENTER or click to race', height * 0.62, 30, PALETTE.hudText);
    centerText('↑ / W accelerate    ↓ / S brake    ← → steer    SPACE drift', height * 0.68, 20, PALETTE.hudMuted, 'normal');
    centerText('Teal pads boost you. Gold rings are worth 100 points. P pauses. M mutes.', height * 0.72, 20, PALETTE.hudMuted, 'normal');
    if (best) centerText(`Best finish: ${best}`, height * 0.8, 22, PALETTE.hudAccent, 'normal');
  }

  function drawCountdown(count) {
    centerText(count === 0 ? 'GO!' : String(count), height * 0.42, 130, count === 0 ? PALETTE.boost : PALETTE.hudAccent);
  }

  function drawMessage(message) {
    if (!message) return;
    centerText(message, height * 0.2, 44, PALETTE.hudAccent);
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(10, 12, 24, 0.55)';
    ctx.fillRect(0, 0, width, height);
    centerText('PAUSED', height * 0.42, 72, PALETTE.hudText);
    centerText('P or ESC to resume    R to restart', height * 0.52, 22, PALETTE.hudMuted, 'normal');
  }

  function drawResults(world, formatTime) {
    const s = world.state;
    ctx.fillStyle = 'rgba(10, 12, 24, 0.6)';
    ctx.fillRect(0, 0, width, height);
    centerText(s.position === 1 ? 'YOU WIN THE GRAND PRIX!' : 'RACE COMPLETE', height * 0.22, 56, PALETTE.hudAccent);
    centerText(`Finished ${s.position}${ordinal(s.position)} of 8`, height * 0.32, 34, PALETTE.hudText);
    centerText(`Total time  ${formatTime(s.totalTime)}`, height * 0.42, 28, PALETTE.hudText, 'normal');
    const bestLap = s.lapTimes.length ? Math.min(...s.lapTimes) : 0;
    centerText(`Best lap  ${formatTime(bestLap)}`, height * 0.48, 28, PALETTE.hudText, 'normal');
    centerText(`Score  ${s.score}   •   Spark cells  ${s.cells}`, height * 0.54, 28, PALETTE.hudText, 'normal');
    centerText('Press ENTER or click to race again', height * 0.66, 26, PALETTE.hudAccent, 'normal');
  }

  /** Paint one frame. `ui` carries the countdown, banner message and mute state. */
  function draw(world, screen, best, ui) {
    resetTransform();
    const s = world.state;
    const position = s.player.z;
    const baseSegment = findSegment(position);
    const basePercent = (position % SEGMENT_LENGTH) / SEGMENT_LENGTH;
    const playerSegment = findSegment(position + PLAYER_Z);
    const playerPercent = ((position + PLAYER_Z) % SEGMENT_LENGTH) / SEGMENT_LENGTH;
    const playerY = interpolate(playerSegment.p1.world.y, playerSegment.p2.world.y, playerPercent);
    // The horizon sits where the road ahead climbs or falls to.
    const aheadSegment = segmentAt(playerSegment.index + 60);
    const horizonY = Math.max(height * 0.24, Math.min(height * 0.58, height * 0.46 - (aheadSegment.p1.world.y - playerY) * 0.012));

    drawBackground(horizonY);

    let maxY = height;
    let x = 0;
    let dx = -(baseSegment.curve * basePercent);
    const cameraX = s.player.x * ROAD_WIDTH;
    const cameraY = playerY + CAMERA_HEIGHT;

    for (let n = 0; n < DRAW_DISTANCE; n += 1) {
      const segment = segmentAt(baseSegment.index + n);
      segment.looped = segment.index < baseSegment.index;
      segment.fog = fogFor(n);
      segment.clip = maxY;
      const zOffset = segment.looped ? TRACK_LENGTH : 0;
      project(segment.p1, cameraX - x, cameraY, position - zOffset);
      project(segment.p2, cameraX - x - dx, cameraY, position - zOffset);
      x += dx;
      dx += segment.curve;
      if (
        segment.p1.camera.z <= CAMERA_DEPTH ||
        segment.p2.screen.y >= segment.p1.screen.y ||
        segment.p2.screen.y >= maxY
      ) {
        continue;
      }
      drawSegment(
        segment.p1.screen.x, segment.p1.screen.y, segment.p1.screen.w,
        segment.p2.screen.x, segment.p2.screen.y, segment.p2.screen.w,
        segment.fog, segment,
      );
      maxY = segment.p1.screen.y;
    }

    // Sprites, cells and rivals, back to front, clipped against the hills.
    for (let n = DRAW_DISTANCE - 1; n > 0; n -= 1) {
      const segment = segmentAt(baseSegment.index + n);
      if (segment.p1.camera.z <= CAMERA_DEPTH) continue;
      for (const sprite of segment.sprites) drawSprite(sprite, segment, segment.clip);
      for (const cell of segment.cells) {
        if (cell.lap !== s.player.lap) drawCell(segment, cell, segment.clip);
      }
      for (const rival of s.rivals) {
        const rivalSegment = findSegment(rival.z);
        if (rivalSegment.index === segment.index) drawRivalCar(rival, segment, segment.clip);
      }
    }

    drawPlayerCar(s.player, ui.steer || 0, ui.now || 0);
    drawDust();

    if (screen === SCREEN_TITLE) drawTitle(world, best);
    else if (screen === SCREEN_COUNTDOWN) drawCountdown(ui.countdown ?? 3);
    else if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_RESULTS) drawResults(world, world.formatTime);
    if (screen === SCREEN_PLAY || screen === SCREEN_COUNTDOWN) {
      drawHud(world, world.formatTime, best);
      drawMessage(ui.message);
    }
  }

  resize();
  window.addEventListener('resize', resize);

  return { draw, resize };
}
