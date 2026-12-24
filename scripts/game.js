/**
 * Core HTML5 Canvas simulation & renderer for Cinderforge Pyrometer.
 */
const ALLOYS = [
  { name: "Iron", targetWidth: 230, driftSpeed: 0, baseScore: 100, temperRate: 0.34, tint: "#d9825b" },
  { name: "Bronze", targetWidth: 205, driftSpeed: 18, baseScore: 150, temperRate: 0.32, tint: "#e3a857" },
  { name: "Damascus", targetWidth: 180, driftSpeed: 28, baseScore: 220, temperRate: 0.3, tint: "#cbd5e1" },
  { name: "Mythril", targetWidth: 160, driftSpeed: 38, baseScore: 300, temperRate: 0.28, tint: "#6ee7f9" },
  { name: "Obsidian", targetWidth: 142, driftSpeed: 48, baseScore: 400, temperRate: 0.27, tint: "#b788ff" },
  { name: "Starforge", targetWidth: 126, driftSpeed: 60, baseScore: 550, temperRate: 0.26, tint: "#ffe066" },
];

class CinderforgeGame {
  constructor(canvas, audio, uiCallbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.audio = audio;
    this.ui = uiCallbacks;

    this.width = canvas.width;
    this.height = canvas.height;

    this.state = "menu"; // "menu" | "playing" | "paused" | "gameover"
    this.input = { heat: false, cool: false };

    this.bestScore = Number(localStorage.getItem("cinderforge_best") || 0);
    this.settings = {
      screenShake: true,
      particleDensity: "normal",
    };
    this.rafId = null;
    this.lastTime = 0;

    this.particles = [];
    this.shockwaves = [];
    this.floatingTexts = [];

    this._resetState();
    this._bindResize();
    this._startLoop();
  }

  _resetState() {
    this.score = 0;
    this.combo = 1;
    this.lives = 3;
    this.maxLives = 3;
    this.ingotsForged = 0;
    this.level = 0;
    this.actions = 0;
    this.playTime = 0;
    this.highestAlloy = ALLOYS[0].name;

    this.temp = 480; // 0..1200 °C
    this.tempVel = 0;
    this.targetCenter = 660;
    this.targetWidth = ALLOYS[0].targetWidth;
    this.targetDir = 1;
    this.temper = 0; // 0..1

    this.bellowsPhase = 0;
    this.hammerFlash = 0;
    this.damageFlash = 0;
    this.shakeTime = 0;
    this.shakePower = 0;
    this.elapsed = 0;

    this.draftTimer = 7;
    this.draftActive = 0;
    this.draftDir = 0; // -1 cold draft, +1 flare

    this.particles = [];
    this.shockwaves = [];
    this.floatingTexts = [];

    this._syncHUD();
  }

  _bindResize() {
    this.logicalWidth = 960;
    this.logicalHeight = 580;
    this.width = this.logicalWidth;
    this.height = this.logicalHeight;

    const resize = () => {
      const parent = this.canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const aspect = this.logicalWidth / this.logicalHeight;
      let displayW = rect.width;
      let displayH = displayW / aspect;
      if (displayH > rect.height) {
        displayH = rect.height;
        displayW = displayH * aspect;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.style.width = `${Math.floor(displayW)}px`;
      this.canvas.style.height = `${Math.floor(displayH)}px`;
      this.canvas.width = Math.max(1, Math.floor(displayW * dpr));
      this.canvas.height = Math.max(1, Math.floor(displayH * dpr));

      this.scaleX = this.canvas.width / this.logicalWidth;
      this.scaleY = this.canvas.height / this.logicalHeight;
    };

    this._onResize = resize;
    window.addEventListener("resize", resize);
    if (typeof ResizeObserver !== "undefined" && this.canvas.parentElement) {
      this._resizeObserver = new ResizeObserver(resize);
      this._resizeObserver.observe(this.canvas.parentElement);
    }

    this._onVisibilityChange = () => {
      if (!document.hidden) {
        this.lastTime = performance.now();
      }
    };
    document.addEventListener("visibilitychange", this._onVisibilityChange);

    resize();
  }

  destroy() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener("resize", this._onResize);
    document.removeEventListener("visibilitychange", this._onVisibilityChange);
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
  }

  start() {
    this.audio.unlock();
    this._resetState();
    this.state = "playing";
    this.ui.onStateChange(this.state);
    this._spawnFloatingText(this.width * 0.5, this.height * 0.36, "HEAT TO THE GOLD ZONE", "#ffe08a", 22);
  }

  togglePause() {
    if (this.state === "playing") {
      this.state = "paused";
      this.input.heat = false;
      this.input.cool = false;
      this.ui.onStateChange(this.state);
    } else if (this.state === "paused") {
      this.state = "playing";
      this.lastTime = performance.now();
      this.ui.onStateChange(this.state);
    }
  }

  returnToMenu() {
    this.input.heat = false;
    this.input.cool = false;
    this._resetState();
    this.state = "menu";
    this.ui.onStateChange(this.state);
  }

  applySettings(nextSettings) {
    this.settings = { ...this.settings, ...nextSettings };
  }

  resetBestScore() {
    this.bestScore = 0;
    localStorage.removeItem("cinderforge_best");
    this._syncHUD();
  }

  setHeatInput(active) {
    if (this.state !== "playing") return;
    if (active && !this.input.heat) {
      this.audio.unlock();
      this.actions += 1;
    }
    this.input.heat = active;
  }

  setCoolInput(active) {
    if (this.state !== "playing") return;
    if (active && !this.input.cool) {
      this.audio.unlock();
      this.actions += 1;
    }
    this.input.cool = active;
  }

  triggerStrike() {
    if (this.state !== "playing") return;
    this.audio.unlock();
    this.actions += 1;
    if (this.temper >= 0.8) {
      this._completeIngot(true);
    } else {
      // Early strike warning
      this._spawnFloatingText(this.width * 0.5, 290, "NOT READY!", "#ff8e7a", 18);
      this._addShake(0.08, 3);
    }
  }

  _getAlloy() {
    return ALLOYS[Math.min(this.level, ALLOYS.length - 1)];
  }

  _startLoop() {
    this.lastTime = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.update(dt);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  _addShake(duration, power) {
    if (!this.settings.screenShake) return;
    this.shakeTime = Math.max(this.shakeTime, duration);
    this.shakePower = Math.max(this.shakePower, power);
  }

  _spawnFloatingText(x, y, text, color, size = 24) {
    this.floatingTexts.push(new FloatingText(x, y, text, color, size));
  }

  _spawnBurst(x, y, count, kind, colorPalette) {
    const scale = this.settings.particleDensity === "low" ? 0.45 : this.settings.particleDensity === "high" ? 1.55 : 1;
    const total = Math.max(1, Math.round(count * scale));
    for (let i = 0; i < total; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = kind === "spark" ? 90 + Math.random() * 290 : 35 + Math.random() * 95;
      const vx = Math.cos(angle) * speed;
      const vy = Math.sin(angle) * speed - (kind === "spark" ? 110 : 60);
      const size = kind === "steam" ? 10 + Math.random() * 14 : 2 + Math.random() * 3.5;
      const life = kind === "steam" ? 0.55 + Math.random() * 0.45 : 0.35 + Math.random() * 0.55;
      const color = colorPalette[Math.floor(Math.random() * colorPalette.length)];
      this.particles.push(new Particle(x, y, vx, vy, size, life, color, kind));
    }
  }

  _completeIngot(isEarlyPerfect = false) {
    const alloy = this._getAlloy();
    const bonus = isEarlyPerfect ? 1.5 : 1;
    const points = Math.round(alloy.baseScore * this.combo * bonus);
    this.score += points;
    this.ingotsForged += 1;
    this.combo = Math.min(12, this.combo + 1);

    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      localStorage.setItem("cinderforge_best", String(this.bestScore));
    }

    // Advance alloy tier every 2 ingots forged
    this.level = Math.floor(this.ingotsForged / 2);
    const nextAlloy = this._getAlloy();
    this.highestAlloy = nextAlloy.name;

    this.hammerFlash = 0.28;
    this._addShake(0.22, isEarlyPerfect ? 11 : 7);
    this.audio.playAnvilStrike(isEarlyPerfect);

    this.shockwaves.push(new Shockwave(this.width * 0.5, 345, isEarlyPerfect ? 210 : 155, isEarlyPerfect ? "#fff1a8" : "#ffb347"));
    this._spawnBurst(
      this.width * 0.5,
      340,
      isEarlyPerfect ? 42 : 26,
      "spark",
      ["#fff4b8", "#ffd15c", "#ff8d2b", "#ffffff"]
    );
    this._spawnFloatingText(
      this.width * 0.5,
      250,
      `${isEarlyPerfect ? "PERFECT! " : ""}+${points}`,
      isEarlyPerfect ? "#fff0a6" : "#ffcf5c",
      isEarlyPerfect ? 30 : 24
    );

    // Prepare next target band
    this.temper = 0;
    this.targetWidth = Math.max(95, nextAlloy.targetWidth - Math.max(0, this.level - 5) * 6);
    this.targetCenter = 320 + Math.random() * 580;
    this.targetDir = Math.random() < 0.5 ? -1 : 1;

    this._syncHUD();
  }

  _shatterCrucible(reason) {
    this.lives -= 1;
    this.combo = 1;
    this.temper = 0;
    this.damageFlash = 0.45;
    this._addShake(0.32, 13);
    this.audio.playShatter();
    this._spawnFloatingText(this.width * 0.5, 250, reason, "#ff5c4d", 28);
    this._spawnBurst(this.width * 0.5, 340, 28, "ember", ["#ff4d36", "#ff922b", "#ffd43b"]);

    if (this.lives <= 0) {
      this.state = "gameover";
      this.input.heat = false;
      this.input.cool = false;
      this.ui.onGameOver({
        score: this.score,
        best: this.bestScore,
        ingots: this.ingotsForged,
        alloy: this.highestAlloy,
      });
      this.ui.onStateChange(this.state);
    } else {
      // Recover safely toward the center
      this.temp = 560;
      this.tempVel = 0;
    }

    this._syncHUD();
  }

  _syncHUD() {
    this.ui.onHUDUpdate({
      score: this.score,
      best: this.bestScore,
      alloy: this._getAlloy().name,
      level: this.level + 1,
      combo: this.combo,
      lives: this.lives,
      maxLives: this.maxLives,
      temp: this.temp,
      timer: this.playTime,
      actions: this.actions,
    });
  }

  update(dt) {
    this.elapsed += dt;

    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);
    if (this.hammerFlash > 0) this.hammerFlash = Math.max(0, this.hammerFlash - dt);
    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt);

    // Ambient embers even in menu/pause
    if (Math.random() < (this.state === "playing" ? 0.55 : 0.25)) {
      const ex = this.width * 0.5 + (Math.random() - 0.5) * 260;
      const ey = 420 + Math.random() * 20;
      this.particles.push(
        new Particle(
          ex,
          ey,
          (Math.random() - 0.5) * 32,
          -45 - Math.random() * 85,
          1.8 + Math.random() * 2.8,
          0.9 + Math.random() * 1.1,
          Math.random() < 0.5 ? "#ff7e29" : "#ffcf4d",
          "ember"
        )
      );
    }

    // Update particles/effects
    this.particles = this.particles.filter((p) => {
      p.update(dt);
      return p.alive;
    });
    this.shockwaves = this.shockwaves.filter((s) => {
      s.update(dt);
      return s.alive;
    });
    this.floatingTexts = this.floatingTexts.filter((f) => {
      f.update(dt);
      return f.alive;
    });

    if (this.state !== "playing") return;

    this.playTime += dt;
    const alloy = this._getAlloy();

    // Random hearth drafts for higher alloys
    if (this.level >= 1) {
      this.draftTimer -= dt;
      if (this.draftTimer <= 0 && this.draftActive <= 0) {
        this.draftActive = 2.6;
        this.draftDir = Math.random() < 0.5 ? -1 : 1;
        this.draftTimer = 7 + Math.random() * 4;
        this._spawnFloatingText(
          this.width * 0.5,
          190,
          this.draftDir > 0 ? "FLARE GUST ▲" : "COLD DRAFT ▼",
          this.draftDir > 0 ? "#ff9f43" : "#74d4f7",
          20
        );
      }
      if (this.draftActive > 0) this.draftActive -= dt;
    }

    // Temperature physics
    const ambientCool = -82;
    const bellowsForce = this.input.heat ? 460 : 0;
    const steamForce = this.input.cool ? -430 : 0;
    const draftForce = this.draftActive > 0 ? this.draftDir * 115 : 0;

    const accel = ambientCool + bellowsForce + steamForce + draftForce;
    this.tempVel += accel * dt * 2.2;
    this.tempVel *= Math.pow(0.22, dt); // damping
    this.temp = Math.max(0, Math.min(1200, this.temp + this.tempVel * dt));

    // Active feedback particles & audio
    if (this.input.heat) {
      this.bellowsPhase += dt * 11;
      this.audio.playHeatWhoosh(this.temp / 1200);
      if (Math.random() < 0.7) {
        this._spawnBurst(this.width * 0.5 - 165, 395, 2, "ember", ["#ff6b2b", "#ffaa33", "#ffe066"]);
      }
    }
    if (this.input.cool) {
      this.audio.playSteamHiss(this.temp / 1200);
      if (Math.random() < 0.8) {
        this._spawnBurst(this.width * 0.5 + 150, 355, 2, "steam", ["#c9e9f6", "#e6f6fc", "#9fd5ea"]);
      }
    }

    // Target zone drift
    if (alloy.driftSpeed > 0) {
      this.targetCenter += this.targetDir * alloy.driftSpeed * dt;
      const minC = 170 + this.targetWidth * 0.5;
      const maxC = 1040 - this.targetWidth * 0.5;
      if (this.targetCenter < minC) {
        this.targetCenter = minC;
        this.targetDir = 1;
      } else if (this.targetCenter > maxC) {
        this.targetCenter = maxC;
        this.targetDir = -1;
      }
    }

    // Check if inside target zone
    const half = this.targetWidth * 0.5;
    const inZone = this.temp >= this.targetCenter - half && this.temp <= this.targetCenter + half;

    if (inZone) {
      this.temper = Math.min(1, this.temper + alloy.temperRate * dt);
      this.audio.playTemperTick(this.temper);
      if (Math.random() < 0.45) {
        this.particles.push(
          new Particle(
            this.width * 0.5 + (Math.random() - 0.5) * 140,
            345 + (Math.random() - 0.5) * 20,
            (Math.random() - 0.5) * 150,
            -80 - Math.random() * 140,
            2 + Math.random() * 2.5,
            0.35 + Math.random() * 0.25,
            "#ffe680",
            "spark"
          )
        );
      }
      if (this.temper >= 1) {
        this._completeIngot(false);
      }
    } else {
      this.temper = Math.max(0, this.temper - 0.14 * dt);
    }

    // Fail conditions: freeze or meltdown
    if (this.temp <= 0) {
      this._shatterCrucible("FROZEN SOLID!");
    } else if (this.temp >= 1200) {
      this._shatterCrucible("MELTDOWN!");
    }

    this._syncHUD();
  }

  _tempToColor(temp) {
    const t = Math.max(0, Math.min(1, temp / 1200));
    if (t < 0.25) {
      return `rgb(${Math.round(70 + t * 4 * 120)}, ${Math.round(68 + t * 4 * 10)}, ${Math.round(78 - t * 4 * 25)})`;
    } else if (t < 0.55) {
      const p = (t - 0.25) / 0.3;
      return `rgb(${Math.round(190 + p * 65)}, ${Math.round(78 + p * 65)}, ${Math.round(53 - p * 33)})`;
    } else if (t < 0.85) {
      const p = (t - 0.55) / 0.3;
      return `rgb(255, ${Math.round(143 + p * 90)}, ${Math.round(20 + p * 60)})`;
    } else {
      const p = (t - 0.85) / 0.15;
      return `rgb(255, ${Math.round(233 + p * 22)}, ${Math.round(80 + p * 175)})`;
    }
  }

  render() {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    ctx.save();
    ctx.setTransform(this.scaleX || 1, 0, 0, this.scaleY || 1, 0, 0);
    if (this.shakeTime > 0) {
      const mag = this.shakePower * (this.shakeTime / 0.25);
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    // Background masonry wall
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, "#120c0a");
    bgGrad.addColorStop(0.6, "#1f1410");
    bgGrad.addColorStop(1, "#0d0807");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle stone bricks
    ctx.strokeStyle = "rgba(255, 190, 140, 0.04)";
    ctx.lineWidth = 1;
    for (let row = 0; row < 12; row++) {
      const y = row * 50;
      const offset = row % 2 === 0 ? 0 : 45;
      for (let x = -45; x < w + 45; x += 90) {
        ctx.strokeRect(x + offset, y, 90, 50);
      }
    }

    // Dynamic hearth glow tied to temperature
    const heatNorm = this.temp / 1200;
    const flicker = Math.sin(this.elapsed * 14) * 0.04 + Math.sin(this.elapsed * 23) * 0.02;
    const glowGrad = ctx.createRadialGradient(w * 0.5, 385, 20, w * 0.5, 385, 360 + heatNorm * 130);
    glowGrad.addColorStop(0, `rgba(255, ${Math.round(115 + heatNorm * 90)}, 35, ${Math.min(0.6, 0.16 + heatNorm * 0.36 + flicker)})`);
    glowGrad.addColorStop(0.55, `rgba(210, 58, 18, ${0.08 + heatNorm * 0.12})`);
    glowGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glowGrad;
    ctx.fillRect(0, 0, w, h);

    // Draw Forge Hearth & Anvil
    this._drawForgeScene(ctx, w, h);

    // Shockwaves & Particles
    for (const s of this.shockwaves) s.draw(ctx);
    for (const p of this.particles) p.draw(ctx);

    // Draw Pyrometer Gauge Bar
    this._drawPyrometerBar(ctx, w);

    // Draw Temper Progress Ring / Bar
    this._drawTemperBar(ctx, w);

    // Floating Texts
    for (const f of this.floatingTexts) f.draw(ctx);

    // Strike flash overlay
    if (this.hammerFlash > 0) {
      ctx.fillStyle = `rgba(255, 238, 180, ${this.hammerFlash * 0.85})`;
      ctx.fillRect(0, 0, w, h);
    }

    // Damage flash overlay
    if (this.damageFlash > 0) {
      ctx.fillStyle = `rgba(255, 50, 35, ${this.damageFlash * 0.5})`;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.restore();
  }

  _drawForgeScene(ctx, w, h) {
    const cx = w * 0.5;

    // Furnace Arch
    ctx.fillStyle = "#1b1311";
    ctx.strokeStyle = "#3a2720";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(cx - 290, 260, 580, 230, [140, 140, 12, 12]);
    ctx.fill();
    ctx.stroke();

    // Inner coals bed
    const coalGrad = ctx.createRadialGradient(cx, 445, 20, cx, 445, 220);
    coalGrad.addColorStop(0, `rgba(255, 130, 30, ${0.45 + (this.temp / 1200) * 0.45})`);
    coalGrad.addColorStop(1, "#1e120e");
    ctx.fillStyle = coalGrad;
    ctx.fillRect(cx - 230, 425, 460, 62);

    // Left Bellows visual
    const pumpOffset = this.input.heat ? Math.sin(this.bellowsPhase) * 8 + 8 : 0;
    ctx.save();
    ctx.fillStyle = "#4d2f24";
    ctx.strokeStyle = "#7c5240";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cx - 258, 378 + pumpOffset * 0.35, 76, 36 - pumpOffset * 0.35, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#8d7b72";
    ctx.fillRect(cx - 182, 392, 26, 8);
    ctx.restore();

    // Right Steam Pipe visual
    ctx.save();
    ctx.fillStyle = this.input.cool ? "#3b768c" : "#3b3532";
    ctx.strokeStyle = this.input.cool ? "#76d7f7" : "#5e534e";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cx + 158, 345, 76, 20, 6);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Anvil Pedestal
    ctx.fillStyle = "#2b2523";
    ctx.strokeStyle = "#4c413d";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 150, 365);
    ctx.lineTo(cx + 150, 365);
    ctx.lineTo(cx + 115, 405);
    ctx.lineTo(cx + 68, 405);
    ctx.lineTo(cx + 88, 470);
    ctx.lineTo(cx - 88, 470);
    ctx.lineTo(cx - 68, 405);
    ctx.lineTo(cx - 115, 405);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Molten Ingot
    const ingotColor = this._tempToColor(this.temp);
    const alloy = this._getAlloy();
    ctx.save();
    ctx.shadowColor = ingotColor;
    ctx.shadowBlur = 18 + (this.temp / 1200) * 32;
    ctx.fillStyle = ingotColor;
    ctx.strokeStyle = alloy.tint;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx - 72, 326);
    ctx.lineTo(cx + 72, 326);
    ctx.lineTo(cx + 88, 365);
    ctx.lineTo(cx - 88, 365);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Ingot highlight shimmer
    ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
    ctx.beginPath();
    ctx.roundRect(cx - 56, 333, 112, 8, 4);
    ctx.fill();

    // Ground floor line
    ctx.fillStyle = "#140e0c";
    ctx.fillRect(0, 488, w, h - 488);
    ctx.fillStyle = "#2f211b";
    ctx.fillRect(0, 488, w, 3);
  }

  _drawPyrometerBar(ctx, w) {
    const barX = 90;
    const barY = 74;
    const barW = w - 180;
    const barH = 34;

    // Label
    ctx.font = '700 13px "Cascadia Code", Consolas, monospace';
    ctx.textAlign = "left";
    ctx.fillStyle = "#c9a892";
    ctx.fillText("PYROMETER", barX, barY - 12);

    ctx.textAlign = "right";
    ctx.fillStyle = this.temp > 1020 ? "#ff5b47" : this.temp < 180 ? "#6ed0f5" : "#ffe08a";
    ctx.font = '800 18px "Cascadia Code", Consolas, monospace';
    ctx.fillText(`${Math.round(this.temp)}°C`, barX + barW, barY - 11);

    // Thermal gradient track
    const trackGrad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    trackGrad.addColorStop(0, "#3a89c9");
    trackGrad.addColorStop(0.28, "#7d3528");
    trackGrad.addColorStop(0.58, "#ff6b2b");
    trackGrad.addColorStop(0.84, "#ffd43b");
    trackGrad.addColorStop(1, "#fff6d6");

    ctx.save();
    ctx.fillStyle = trackGrad;
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 10);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = "#5a4035";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 10);
    ctx.stroke();

    // Target Sweet Spot Band
    const half = this.targetWidth * 0.5;
    const zStart = barX + ((this.targetCenter - half) / 1200) * barW;
    const zWidth = (this.targetWidth / 1200) * barW;
    const inZone = this.temp >= this.targetCenter - half && this.temp <= this.targetCenter + half;

    ctx.save();
    ctx.fillStyle = inZone ? "rgba(255, 224, 102, 0.55)" : "rgba(255, 191, 63, 0.28)";
    ctx.strokeStyle = inZone ? "#fff3b0" : "#ffbf3f";
    ctx.lineWidth = inZone ? 3 : 2;
    ctx.shadowColor = "#ffbf3f";
    ctx.shadowBlur = inZone ? 16 : 6;
    ctx.beginPath();
    ctx.roundRect(zStart, barY - 3, zWidth, barH + 6, 8);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Tick labels
    ctx.font = '600 11px "Cascadia Code", Consolas, monospace';
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(246, 231, 216, 0.55)";
    for (let t = 0; t <= 1200; t += 300) {
      const tx = barX + (t / 1200) * barW;
      ctx.fillText(`${t}°`, tx, barY + barH + 17);
    }

    // Current Temperature Needle
    const nx = barX + (this.temp / 1200) * barW;
    ctx.save();
    ctx.fillStyle = "#ffffff";
    ctx.shadowColor = "#ffffff";
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.roundRect(nx - 3, barY - 8, 6, barH + 16, 3);
    ctx.fill();
    ctx.restore();
  }

  _drawTemperBar(ctx, w) {
    const barW = 340;
    const barH = 16;
    const barX = (w - barW) * 0.5;
    const barY = 516;

    ctx.fillStyle = "#221714";
    ctx.strokeStyle = "#4d352c";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 8);
    ctx.fill();
    ctx.stroke();

    if (this.temper > 0) {
      const ready = this.temper >= 0.8;
      const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
      grad.addColorStop(0, "#ff7e29");
      grad.addColorStop(1, ready ? "#fff2a6" : "#ffcf4d");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(barX + 2, barY + 2, Math.max(8, (barW - 4) * this.temper), barH - 4, 6);
      ctx.fill();
    }

    // Strike threshold marker at 80%
    const markX = barX + barW * 0.8;
    ctx.fillStyle = "#fff";
    ctx.fillRect(markX - 1, barY - 3, 2, barH + 6);

    ctx.font = '700 12px "Cascadia Code", Consolas, monospace';
    ctx.textAlign = "center";
    ctx.fillStyle = this.temper >= 0.8 ? "#ffe885" : "#c7a996";
    ctx.fillText(
      this.temper >= 0.8
        ? `TEMPER ${Math.round(this.temper * 100)}% — PRESS F TO STRIKE!`
        : `TEMPER ${Math.round(this.temper * 100)}%`,
      w * 0.5,
      barY + barH + 18
    );
  }
}
