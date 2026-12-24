/**
 * Core HTML5 Canvas simulation & renderer for Cinderforge Pyrometer.
 */
const ALLOYS = [
  { name: "Iron (Easy)", targetWidth: 280, driftSpeed: 0, baseScore: 100, temperRate: 0.4, tint: "#e39b6d" },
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
    this.input = { heat: false, cool: false, left: false, right: false };

    this.blacksmith = new Blacksmith(315, 488);
    this.intakeBellows = new BellowsMachine(54, 372, "intake");
    this.exhaustBellows = new BellowsMachine(this.width - 182, 372, "exhaust");
    this.pyroLeft = new PyrometerMachine(258, 458, "PYRO-A", 1080);
    this.pyroRight = new PyrometerMachine(this.width - 258, 458, "PYRO-B", 1020);
    this.pyroTop = new PyrometerMachine(this.width * 0.5, 210, "PYRO-C", 960);
    this.movingPlatform = { x: 480, y: 292, w: 124, h: 12, dir: 1, minX: 295, maxX: 665, speed: 52 };
    this.charcoalBlocks = [
      { x: 205, y: 462, w: 36, h: 26 },
      { x: 719, y: 462, w: 36, h: 26 },
    ];
    this.fireVents = [
      { x: 356, y: 484, w: 38 },
      { x: 566, y: 484, w: 38 },
    ];
    this.charcoalDrafts = [];
    this.draftCooldown = 0;

    this.bestScore = Number(localStorage.getItem("cinderforge_best") || 0);
    this.mediumUnlocked = localStorage.getItem("cinderforge_medium_unlocked") === "1";
    this.hardUnlocked = localStorage.getItem("cinderforge_hard_unlocked") === "1";
    this.victoryShown = false;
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
    this.victoryShown = false;
    this.actions = 0;
    this.gravityAngle = 0;
    this.displayAngle = 0;
    this.playTime = 0;
    this.highestAlloy = ALLOYS[0].name;

    this.temp = 480; // 0..1200 °C
    this.tempVel = 0;
    this.targetCenter = 660;
    this.targetWidth = ALLOYS[0].targetWidth;
    this.targetDir = 1;
    this.temper = 0; // 0..1
    this.zoneTimer = 18; // timed bonus countdown per kiln zone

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
    this.charcoalDrafts = [];
    this.draftCooldown = 0;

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

  start(startLevel = 0) {
    this.audio.unlock();
    if (this.audio.startAmbientMusic) this.audio.startAmbientMusic();
    this._resetState();
    this.level = startLevel;
    this.ingotsForged = startLevel * 2;
    this.highestAlloy = this._getAlloy().name;
    this.targetWidth = this._getAlloy().targetWidth;
    this.state = "playing";
    this.ui.onStateChange(this.state);
    this._syncHUD();
    this._spawnFloatingText(
      this.width * 0.5,
      this.height * 0.36,
      startLevel === 0 ? "EASY · HEAT TO THE GOLD ZONE" : startLevel === 1 ? "MEDIUM · BRONZE FACTORY" : "HARD · INDUSTRIAL CHAMBER",
      "#ffe08a",
      22
    );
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

  continueToMedium() {
    this.zoneTimer = 17;
    this.charcoalDrafts = [];
    this.draftCooldown = 0;
    this.state = "playing";
    this.lastTime = performance.now();
    this.ui.onStateChange(this.state);
    this._spawnFloatingText(this.width * 0.5, 210, "MEDIUM LEVEL · BRONZE", "#ffbe55", 24);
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

  _recordAction() {
    this.actions += 1;
    if (this.actions % 5 === 0) {
      this.gravityAngle += Math.PI / 2;

      // Change moving platform orientation & boost speed on rotation
      if (this.movingPlatform) {
        this.movingPlatform.dir *= -1;
        this.movingPlatform.speed = Math.min(115, this.movingPlatform.speed + 6);
      }

      // Trigger environmental draft & ember burst interaction
      this.draftActive = 1.6;
      this.draftDir = (this.actions / 5) % 2 === 0 ? -1 : 1;
      this._spawnBurst(this.width * 0.5, 460, 18, "ember", ["#ff6b2b", "#ffbe3b", "#74d4f7"]);

      this._addShake(0.2, 8);
      if (this.audio.playGravityShift) this.audio.playGravityShift();
      this._spawnFloatingText(
        this.width * 0.5,
        215,
        "GRAVITY ROTATED 90° ↻",
        "#74d4f7",
        24
      );
      this.shockwaves.push(new Shockwave(this.width * 0.5, this.height * 0.5, 260, "#74d4f7"));
    }
  }

  setHeatInput(active) {
    if (this.state !== "playing") return;
    if (active && !this.input.heat) {
      this.audio.unlock();
      this._recordAction();
    }
    this.input.heat = active;
  }

  setCoolInput(active) {
    if (this.state !== "playing") return;
    if (active && !this.input.cool) {
      this.audio.unlock();
      this._recordAction();
    }
    this.input.cool = active;
  }

  setMoveLeft(active) {
    this.input.left = active;
  }

  setMoveRight(active) {
    this.input.right = active;
  }

  jumpBlacksmith() {
    if (this.state !== "playing") return;
    this.blacksmith.jump();
  }

  triggerStrike() {
    if (this.state !== "playing") return;
    this.audio.unlock();
    this._recordAction();
    this.blacksmith.triggerInteract(0.45);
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

    // Trigger Medium-level victory & unlock Hard Level after forging 4 ingots
    if (this.ingotsForged === 4 && !this.hardUnlocked) {
      this.hardUnlocked = true;
      localStorage.setItem("cinderforge_hard_unlocked", "1");
      this._spawnBurst(this.width * 0.5, this.height * 0.45, 72, "spark", ["#ffffff", "#ffe066", "#ff6b2b", "#b788ff"]);
      this.shockwaves.push(new Shockwave(this.width * 0.5, this.height * 0.45, 340, "#b788ff"));
      this._spawnFloatingText(this.width * 0.5, 225, "HARD LEVEL UNLOCKED! ★", "#d8b4fe", 26);
    }

    // Trigger Easy-level victory & unlock Medium Level after forging 2 ingots
    if (this.ingotsForged === 2 && !this.victoryShown) {
      this.victoryShown = true;
      this.mediumUnlocked = true;
      localStorage.setItem("cinderforge_medium_unlocked", "1");
      this.state = "victory";
      this.input.heat = false;
      this.input.cool = false;
      this._spawnBurst(this.width * 0.5, this.height * 0.45, 58, "spark", ["#fff4b8", "#ffd15c", "#ff8d2b", "#74d4f7"]);
      this.shockwaves.push(new Shockwave(this.width * 0.5, this.height * 0.45, 290, "#ffe066"));
      if (this.ui.onVictory) {
        this.ui.onVictory({
          score: this.score,
          time: this.playTime,
          ingots: this.ingotsForged,
          reward: this.score >= 450 ? "Gold Ember Medal" : "Apprentice Crest",
        });
      }
      this.ui.onStateChange(this.state);
    }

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
    this.zoneTimer = Math.max(10, 18 - this.level);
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

    // Smooth gravity rotation interpolation
    this.displayAngle += (this.gravityAngle - this.displayAngle) * Math.min(1, dt * 6.5);

    // Update interactive bellows machines
    if (this.intakeBellows && this.exhaustBellows) {
      const px = this.blacksmith ? this.blacksmith.x : 315;
      this.intakeBellows.update(dt, this.state === "playing" && this.input.heat, px);
      this.exhaustBellows.update(dt, this.state === "playing" && this.input.cool, px);
    }
    if (this.pyroLeft && this.pyroRight) {
      this.pyroLeft.update(dt, this.temp, this.targetCenter, this.targetWidth);
      this.pyroRight.update(dt, this.temp, this.targetCenter, this.targetWidth);
    }
    if (this.pyroTop && this.level >= 1) {
      this.pyroTop.update(dt, this.temp, this.targetCenter, this.targetWidth);
    }

    // Slow-moving steel platform oscillation
    if (this.movingPlatform) {
      const mp = this.movingPlatform;
      mp.x += mp.dir * mp.speed * dt;
      if (mp.x < mp.minX) {
        mp.x = mp.minX;
        mp.dir = 1;
      } else if (mp.x > mp.maxX) {
        mp.x = mp.maxX;
        mp.dir = -1;
      }
    }

    // Animated charcoal draft hazard zones moving through the workshop
    if (this.draftCooldown > 0) this.draftCooldown = Math.max(0, this.draftCooldown - dt);
    if (this.state === "playing" && this.level >= 1 && this.charcoalDrafts.length < 2 && Math.random() < dt * 0.28) {
      const fromLeft = Math.random() < 0.5;
      this.charcoalDrafts.push({
        x: fromLeft ? -70 : this.width + 70,
        y: 452,
        w: 96,
        h: 36,
        vx: (fromLeft ? 1 : -1) * (105 + this.level * 18),
      });
    }
    this.charcoalDrafts = this.charcoalDrafts.filter((d) => {
      d.x += d.vx * dt;
      // Check player collision with moving draft zone
      if (
        this.state === "playing" &&
        this.draftCooldown <= 0 &&
        this.blacksmith &&
        Math.abs(this.blacksmith.x - d.x) < d.w * 0.45 &&
        this.blacksmith.y > d.y - 10
      ) {
        this.draftCooldown = 1.8;
        this._shatterCrucible("CHARCOAL DRAFT!");
      }
      return d.x > -120 && d.x < this.width + 120;
    });

    // Ambient embers even in menu/pause
    const rawMoveDir = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
    // Gravity rotation physically affects player movement direction
    const rotStep = ((Math.round(this.gravityAngle / (Math.PI / 2)) % 4) + 4) % 4;
    const gravityMoveDir = rotStep === 2 ? -rawMoveDir : rawMoveDir;
    const sideGravityDrift = rotStep === 1 ? 0.22 : rotStep === 3 ? -0.22 : 0;
    const moveDir = this.state === "playing" ? gravityMoveDir + sideGravityDrift : 0;

    if (this.blacksmith) {
      this.blacksmith.update(dt, moveDir, this.width, this.state === "playing" && (this.input.heat || this.input.cool));

      // Functional collision detection for workshop obstacles
      if (this.state === "playing") {
        const bs = this.blacksmith;

        // 1. Stationary charcoal block collisions (solid pushback)
        if (this.charcoalBlocks) {
          for (const b of this.charcoalBlocks) {
            if (bs.y > b.y + 4 && bs.x > b.x - 14 && bs.x < b.x + b.w + 14) {
              bs.x = bs.x < b.x + b.w * 0.5 ? b.x - 14 : b.x + b.w + 14;
              bs.vx = 0;
            }
          }
        }

        // 2. Small fire vent collisions (updraft knock when erupting)
        if (this.fireVents) {
          for (let i = 0; i < this.fireVents.length; i++) {
            const v = this.fireVents[i];
            const ventActive = (Math.sin(this.elapsed * 3.2 + i * 2.1) + 1) * 0.5 > 0.52;
            if (ventActive && bs.onGround && bs.x > v.x && bs.x < v.x + v.w && bs.y >= 480) {
              bs.vy = -260;
              bs.onGround = false;
              this._spawnFloatingText(bs.x, bs.y - 86, "VENT UPDRAFT!", "#ffaa4d", 14);
            }
          }
        }

        // 3. Hard-level moving furnace barrier collisions (solid shield pushback)
        if (this.level >= 2) {
          const cx = this.width * 0.5;
          const barrierOffset = Math.sin(this.elapsed * 2.2) * 38;
          const barriers = [
            { x: cx - 236, y: 330 + barrierOffset, w: 12, h: 82 },
            { x: cx + 224, y: 330 - barrierOffset, w: 12, h: 82 },
          ];
          for (const bar of barriers) {
            if (bs.x > bar.x - 14 && bs.x < bar.x + bar.w + 14 && bs.y > bar.y && bs.y - 60 < bar.y + bar.h) {
              bs.x = bs.x < bar.x + bar.w * 0.5 ? bar.x - 14 : bar.x + bar.w + 14;
              bs.vx = 0;
            }
          }
        }
      }
    }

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
    if (this.zoneTimer > 0) this.zoneTimer = Math.max(0, this.zoneTimer - dt);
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

    // Temperature physics influenced by interactive bellows airflow
    const intakeAir = this.intakeBellows ? this.intakeBellows.airflow : (this.input.heat ? 1 : 0);
    const exhaustAir = this.exhaustBellows ? this.exhaustBellows.airflow : (this.input.cool ? 1 : 0);
    const ambientCool = -82;
    const bellowsForce = intakeAir * 480;
    const steamForce = -exhaustAir * 450;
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

  _filamentBand(temp) {
    if (temp < 240) return { name: "CYAN", color: "#56c2e8" };
    if (temp < 560) return { name: "AMBER", color: "#ff8c33" };
    if (temp < 960) return { name: "GOLD", color: "#ffd44d" };
    return { name: "WHITE", color: "#fff4c4" };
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

    // Dynamic hearth glow tied to temperature (extra warm golden lighting on Easy level)
    const heatNorm = this.temp / 1200;
    const easyWarmth = this.level === 0 ? 0.14 : 0;
    const flicker = Math.sin(this.elapsed * 14) * 0.04 + Math.sin(this.elapsed * 23) * 0.02;
    const glowGrad = ctx.createRadialGradient(w * 0.5, 385, 20, w * 0.5, 385, 360 + heatNorm * 130 + (this.level === 0 ? 90 : 0));
    glowGrad.addColorStop(0, `rgba(255, ${Math.round(130 + heatNorm * 85)}, ${this.level === 0 ? 60 : 35}, ${Math.min(0.68, 0.18 + easyWarmth + heatNorm * 0.34 + flicker)})`);
    glowGrad.addColorStop(0.55, `rgba(215, 78, 22, ${0.09 + easyWarmth * 0.45 + heatNorm * 0.12})`);
    glowGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glowGrad;
    ctx.fillRect(0, 0, w, h);

    // Apply smooth 90-degree clockwise gravity rotation to the workshop scene
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.rotate(this.displayAngle);
    ctx.translate(-w * 0.5, -h * 0.5);

    // Draw Forge Hearth & Anvil
    this._drawForgeScene(ctx, w, h);

    // Draw Blacksmith Character
    if (this.blacksmith) this.blacksmith.draw(ctx);

    ctx.restore();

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
    const heat = Math.max(0, Math.min(1, this.temp / 1200));
    const t = this.elapsed;

    // Riveted Iron Wall Panels
    const panelW = 160;
    const panelH = 120;
    for (let y = 0; y < 490; y += panelH) {
      for (let x = 0; x < w; x += panelW) {
        ctx.fillStyle = ((x / panelW + y / panelH) % 2 === 0) ? "rgba(38, 28, 25, 0.55)" : "rgba(30, 22, 20, 0.55)";
        ctx.fillRect(x + 2, y + 2, panelW - 4, panelH - 4);
        ctx.strokeStyle = "rgba(110, 86, 76, 0.22)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x + 2, y + 2, panelW - 4, panelH - 4);
        // Corner rivets
        ctx.fillStyle = "rgba(155, 125, 110, 0.28)";
        for (const [rx, ry] of [[x + 10, y + 10], [x + panelW - 10, y + 10], [x + 10, y + panelH - 10], [x + panelW - 10, y + panelH - 10]]) {
          ctx.beginPath();
          ctx.arc(rx, ry, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Elevated Metal Platform & Railings (upper workshop catwalk)
    ctx.save();
    ctx.fillStyle = "#2a2321";
    ctx.fillRect(0, 205, w, 14);
    ctx.strokeStyle = "#5c4a42";
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 205, w, 14);
    // Grating ticks
    ctx.strokeStyle = "rgba(255, 210, 170, 0.12)";
    ctx.lineWidth = 1;
    for (let x = 16; x < w; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 205);
      ctx.lineTo(x - 6, 219);
      ctx.stroke();
    }
    // Railings
    ctx.strokeStyle = "#4b3c36";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 176);
    ctx.lineTo(w, 176);
    ctx.stroke();
    for (let x = 40; x < w; x += 80) {
      ctx.beginPath();
      ctx.moveTo(x, 176);
      ctx.lineTo(x, 205);
      ctx.stroke();
    }
    // Support pillars
    ctx.fillStyle = "#1c1513";
    ctx.fillRect(142, 219, 18, 269);
    ctx.fillRect(w - 160, 219, 18, 269);
    ctx.restore();

    // Side Bellows Room (Left Chamber)
    ctx.save();
    ctx.fillStyle = "#18110f";
    ctx.strokeStyle = "#4a3329";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(22, 290, 195, 198, [14, 14, 0, 0]);
    ctx.fill();
    ctx.stroke();
    // Room label plate
    ctx.fillStyle = "#2c1e18";
    ctx.fillRect(58, 304, 122, 22);
    ctx.font = '700 10px "Cascadia Code", Consolas, monospace';
    ctx.textAlign = "center";
    ctx.fillStyle = "#cfa98e";
    ctx.fillText("BELLOWS ROOM", 119, 319);
    ctx.restore();

    // Right Auxiliary Glowing Furnace Window
    ctx.save();
    ctx.fillStyle = "#1a1210";
    ctx.strokeStyle = "#4a3329";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(w - 216, 290, 194, 198, [14, 14, 0, 0]);
    ctx.fill();
    ctx.stroke();
    const auxGlow = ctx.createRadialGradient(w - 119, 415, 8, w - 119, 415, 76);
    auxGlow.addColorStop(0, `rgba(255, 205, 95, ${0.4 + heat * 0.45})`);
    auxGlow.addColorStop(0.55, `rgba(255, 90, 24, ${0.25 + heat * 0.35})`);
    auxGlow.addColorStop(1, "rgba(25, 10, 6, 0.95)");
    ctx.fillStyle = auxGlow;
    ctx.beginPath();
    ctx.roundRect(w - 182, 345, 126, 98, [56, 56, 8, 8]);
    ctx.fill();
    ctx.strokeStyle = "#6e4736";
    ctx.lineWidth = 3;
    ctx.stroke();
    // Iron grate bars on side furnace
    ctx.strokeStyle = "rgba(20, 12, 10, 0.72)";
    ctx.lineWidth = 4;
    for (let gx = w - 156; gx <= w - 82; gx += 24) {
      ctx.beginPath();
      ctx.moveTo(gx, 348);
      ctx.lineTo(gx, 442);
      ctx.stroke();
    }
    ctx.restore();

    // Central Furnace Arch
    ctx.fillStyle = "#1b1311";
    ctx.strokeStyle = "#4a3228";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(cx - 265, 250, 530, 238, [130, 130, 12, 12]);
    ctx.fill();
    ctx.stroke();

    // Easy-level workshop room sign / Medium+ Factory layer
    if (this.level === 0) {
      ctx.fillStyle = "#2b1d17";
      ctx.strokeStyle = "#7a533c";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(cx - 125, 224, 250, 22, 6);
      ctx.fill();
      ctx.stroke();
      ctx.font = '700 10px "Cascadia Code", Consolas, monospace';
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffdf9e";
      ctx.fillText("EMBER WORKSHOP · EASY LEVEL", cx, 239);
    } else {
      // Glowing thermal overhead & vertical pipes for the larger factory
      ctx.save();
      ctx.strokeStyle = `rgba(255, ${Math.round(110 + heat * 100)}, 36, ${0.42 + heat * 0.35})`;
      ctx.shadowColor = "#ff7b29";
      ctx.shadowBlur = 10;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(0, 148);
      ctx.lineTo(w, 148);
      ctx.moveTo(222, 148);
      ctx.lineTo(222, 290);
      ctx.moveTo(w - 222, 148);
      ctx.lineTo(w - 222, 290);
      ctx.stroke();
      ctx.restore();

      // Suspended chain-hung metal side platforms
      for (const px of [120, w - 240]) {
        ctx.strokeStyle = "#594b45";
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(px + 12, 0);
        ctx.lineTo(px + 12, 256);
        ctx.moveTo(px + 108, 0);
        ctx.lineTo(px + 108, 256);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = "#2b2320";
        ctx.strokeStyle = "#7d6050";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(px, 256, 120, 12, 3);
        ctx.fill();
        ctx.stroke();
      }

      // Rotating iron machinery gears flanking the factory
      const drawGear = (gx, gy, r, teeth, speed) => {
        ctx.save();
        ctx.translate(gx, gy);
        ctx.rotate(t * speed);
        ctx.fillStyle = "#29201d";
        ctx.strokeStyle = "#6e564a";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        for (let i = 0; i < teeth; i++) {
          ctx.rotate((Math.PI * 2) / teeth);
          ctx.fillRect(-4, -r - 7, 8, 9);
        }
        ctx.fillStyle = "#16100e";
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      drawGear(96, 178, 28, 8, 0.9);
      drawGear(148, 178, 20, 6, -1.25);
      drawGear(w - 96, 178, 28, 8, -0.9);
      drawGear(w - 148, 178, 20, 6, 1.25);

      // Factory badge
      ctx.fillStyle = "#221815";
      ctx.strokeStyle = this.level >= 2 ? "#ff4d36" : "#ff9f43";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(cx - 145, 224, 290, 22, 6);
      ctx.fill();
      ctx.stroke();
      ctx.font = '700 10px "Cascadia Code", Consolas, monospace';
      ctx.textAlign = "center";
      ctx.fillStyle = this.level >= 2 ? "#ff9e91" : "#ffd166";
      ctx.fillText(
        this.level >= 2
          ? `INFERNO FOUNDRY · HARD LV ${this.level + 1}`
          : `IRONWORKS CHAMBER · MEDIUM LV ${this.level + 1}`,
        cx,
        239
      );

      // Hard-level dark industrial enhancements
      if (this.level >= 2) {
        // Massive molten background exhaust stacks
        ctx.fillStyle = "#120a09";
        ctx.fillRect(cx - 210, 0, 56, 250);
        ctx.fillRect(cx + 154, 0, 56, 250);
        const moltenAlpha = 0.28 + 0.18 * Math.sin(t * 3.8);
        ctx.fillStyle = `rgba(255, 62, 24, ${moltenAlpha})`;
        ctx.fillRect(cx - 190, 0, 16, 250);
        ctx.fillRect(cx + 174, 0, 16, 250);

        // Suspended overhead crane / iron cauldron
        ctx.strokeStyle = "#5c4a42";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(cx, 0);
        ctx.lineTo(cx, 128);
        ctx.stroke();
        ctx.fillStyle = "#241916";
        ctx.strokeStyle = "#ff5b36";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(cx - 32, 128, 64, 30, [4, 4, 14, 14]);
        ctx.fill();
        ctx.stroke();

        // Dangerous red-hot charcoal hazard zones on the floor
        for (const zx of [28, w - 188]) {
          const zGlow = 0.35 + 0.25 * Math.sin(t * 6.5 + zx);
          ctx.fillStyle = `rgba(255, 56, 24, ${zGlow})`;
          ctx.fillRect(zx, 488, 160, 10);
          ctx.strokeStyle = "#ffbe3b";
          ctx.lineWidth = 1.5;
          ctx.strokeRect(zx, 488, 160, 10);
        }

        // Moving furnace blast barriers
        const barrierOffset = Math.sin(t * 2.2) * 38;
        ctx.fillStyle = "#2b1d19";
        ctx.strokeStyle = "#ff6b2b";
        ctx.lineWidth = 2;
        ctx.fillRect(cx - 236, 330 + barrierOffset, 12, 82);
        ctx.strokeRect(cx - 236, 330 + barrierOffset, 12, 82);
        ctx.fillRect(cx + 224, 330 - barrierOffset, 12, 82);
        ctx.strokeRect(cx + 224, 330 - barrierOffset, 12, 82);

        // Collapsing metal platforms (shake then drop on cycle)
        for (const [idx, px] of [[0, 210], [1, w - 306]]) {
          const phase = (t * 0.7 + idx * 0.5) % 1;
          const shake = phase > 0.55 && phase < 0.75 ? Math.sin(t * 50) * 3 : 0;
          const drop = phase >= 0.75 ? (phase - 0.75) * 140 : 0;
          ctx.save();
          ctx.globalAlpha = phase >= 0.85 ? 0.35 : 1;
          ctx.fillStyle = "#3a2e2a";
          ctx.strokeStyle = phase > 0.55 ? "#ff5b47" : "#8c6d5a";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(px + shake, 312 + drop, 96, 10, 3);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        // Disappearing glowing pathway segments
        const pathAlpha = Math.max(0.12, Math.sin(t * 2.4) * 0.5 + 0.5);
        ctx.save();
        ctx.globalAlpha = pathAlpha;
        ctx.fillStyle = "#ff9f43";
        for (const sx of [310, 440, 570]) {
          ctx.fillRect(sx, 486, 76, 5);
        }
        ctx.restore();
      }
    }

    // Inner Hearth Cavity
    const cavityGrad = ctx.createRadialGradient(cx, 410, 25, cx, 410, 235);
    cavityGrad.addColorStop(0, `rgba(255, 170, 55, ${0.3 + heat * 0.45})`);
    cavityGrad.addColorStop(0.6, `rgba(180, 48, 16, ${0.22 + heat * 0.25})`);
    cavityGrad.addColorStop(1, "#160d0a");
    ctx.fillStyle = cavityGrad;
    ctx.beginPath();
    ctx.roundRect(cx - 220, 286, 440, 200, [105, 105, 6, 6]);
    ctx.fill();

    // Animated Fire Effects inside Hearth
    const flameCount = 9;
    const baseHeight = 52 + heat * 78;
    for (let i = 0; i < flameCount; i++) {
      const fx = cx - 160 + (i / (flameCount - 1)) * 320;
      const sway = Math.sin(t * (7 + (i % 3)) + i * 1.4) * 14;
      const fh = baseHeight * (0.72 + 0.28 * Math.sin(t * 11 + i * 2.1));
      const fw = 28 + (i % 2) * 10;

      // Outer orange flame
      ctx.fillStyle = `rgba(255, 96, 28, ${0.45 + heat * 0.3})`;
      ctx.beginPath();
      ctx.moveTo(fx - fw, 456);
      ctx.quadraticCurveTo(fx - fw * 0.5, 456 - fh * 0.55, fx + sway, 456 - fh);
      ctx.quadraticCurveTo(fx + fw * 0.5, 456 - fh * 0.55, fx + fw, 456);
      ctx.closePath();
      ctx.fill();

      // Inner gold flame core
      ctx.fillStyle = `rgba(255, 224, 110, ${0.4 + heat * 0.4})`;
      ctx.beginPath();
      ctx.moveTo(fx - fw * 0.52, 456);
      ctx.quadraticCurveTo(fx - fw * 0.2, 456 - fh * 0.38, fx + sway * 0.55, 456 - fh * 0.62);
      ctx.quadraticCurveTo(fx + fw * 0.2, 456 - fh * 0.38, fx + fw * 0.52, 456);
      ctx.closePath();
      ctx.fill();
    }

    // Burning Charcoal Bed
    ctx.fillStyle = "#1d110d";
    ctx.fillRect(cx - 218, 434, 436, 52);
    for (let i = 0; i < 26; i++) {
      const bx = cx - 205 + i * 16.4 + Math.sin(i * 3.7) * 5;
      const by = 448 + (i % 3) * 10;
      const pulse = 0.55 + 0.45 * Math.sin(t * 5.2 + i * 1.9);
      const glowAlpha = Math.min(1, (0.28 + heat * 0.65) * pulse);
      ctx.fillStyle = i % 3 === 0 ? `rgba(255, 195, 70, ${glowAlpha})` : `rgba(255, 90, 28, ${glowAlpha})`;
      ctx.beginPath();
      ctx.roundRect(bx - 7, by - 5, 14, 10, 4);
      ctx.fill();
    }

    // Interactive Bellows Machines (drawn on top of furnace ducts)
    if (this.intakeBellows) this.intakeBellows.draw(ctx);
    if (this.exhaustBellows) this.exhaustBellows.draw(ctx);

    // Interactive Cinder-Hearth Pyrometer Machines
    if (this.pyroLeft) this.pyroLeft.draw(ctx, this.temp);
    if (this.pyroRight) this.pyroRight.draw(ctx, this.temp);
    if (this.pyroTop && this.level >= 1) this.pyroTop.draw(ctx, this.temp);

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
    ctx.shadowBlur = 18 + heat * 34;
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
    ctx.fillStyle = "#3a2820";
    ctx.fillRect(0, 488, w, 4);

    // Stationary Charcoal Blocks
    if (this.charcoalBlocks) {
      for (const b of this.charcoalBlocks) {
        ctx.fillStyle = "#1f1512";
        ctx.strokeStyle = "#5a3222";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(b.x, b.y, b.w, b.h, 5);
        ctx.fill();
        ctx.stroke();
        // Glowing ember crack inside charcoal block
        ctx.strokeStyle = `rgba(255, 118, 38, ${0.45 + 0.35 * Math.sin(t * 4.5 + b.x)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(b.x + 7, b.y + 8);
        ctx.lineTo(b.x + b.w * 0.5, b.y + 15);
        ctx.lineTo(b.x + b.w - 8, b.y + 10);
        ctx.stroke();
      }
    }

    // Small Fire Vents on Workshop Floor
    if (this.fireVents) {
      for (let i = 0; i < this.fireVents.length; i++) {
        const v = this.fireVents[i];
        ctx.fillStyle = "#2b211e";
        ctx.fillRect(v.x, v.y, v.w, 6);
        const ventPhase = (Math.sin(t * 3.2 + i * 2.1) + 1) * 0.5;
        if (ventPhase > 0.38) {
          const vh = 14 + ventPhase * 22;
          ctx.fillStyle = `rgba(255, 112, 32, ${0.45 + ventPhase * 0.35})`;
          ctx.beginPath();
          ctx.moveTo(v.x + 4, v.y);
          ctx.quadraticCurveTo(v.x + v.w * 0.5, v.y - vh * 1.1, v.x + v.w - 4, v.y);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = "rgba(255, 228, 120, 0.7)";
          ctx.beginPath();
          ctx.moveTo(v.x + 11, v.y);
          ctx.quadraticCurveTo(v.x + v.w * 0.5, v.y - vh * 0.7, v.x + v.w - 11, v.y);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    // Visible charcoal draft wind streaks during active gusts
    if (this.draftActive > 0) {
      ctx.save();
      ctx.strokeStyle = this.draftDir > 0 ? "rgba(255, 165, 70, 0.45)" : "rgba(116, 212, 247, 0.45)";
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const sy = 270 + i * 36;
        const sx = ((t * 320 * this.draftDir + i * 190) % w + w) % w;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + 56 * this.draftDir, sy);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Moving dangerous charcoal draft zones (jump over to avoid)
    if (this.charcoalDrafts) {
      for (const d of this.charcoalDrafts) {
        ctx.save();
        const grad = ctx.createRadialGradient(d.x, d.y + 18, 6, d.x, d.y + 18, d.w * 0.65);
        grad.addColorStop(0, "rgba(255, 92, 32, 0.65)");
        grad.addColorStop(0.65, "rgba(140, 28, 12, 0.45)");
        grad.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(d.x, d.y + 18, d.w * 0.6, d.h * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 190, 85, 0.55)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Slow-Moving Metal Platform
    if (this.movingPlatform) {
      const mp = this.movingPlatform;
      ctx.save();
      ctx.fillStyle = "#332926";
      ctx.strokeStyle = "#8a6856";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(mp.x - mp.w * 0.5, mp.y, mp.w, mp.h, 4);
      ctx.fill();
      ctx.stroke();
      // Amber edge rivets
      ctx.fillStyle = "#ffbe55";
      ctx.beginPath();
      ctx.arc(mp.x - mp.w * 0.5 + 10, mp.y + mp.h * 0.5, 2.2, 0, Math.PI * 2);
      ctx.arc(mp.x + mp.w * 0.5 - 10, mp.y + mp.h * 0.5, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawPyrometerBar(ctx, w) {
    const barX = 90;
    const barY = 74;
    const barW = w - 180;
    const barH = 34;

    // Label & filament color matching indicator
    const targetBand = this._filamentBand(this.targetCenter);
    const currentBand = this._filamentBand(this.temp);
    const matched = targetBand.name === currentBand.name;

    ctx.font = '700 13px "Cascadia Code", Consolas, monospace';
    ctx.textAlign = "left";
    ctx.fillStyle = "#c9a892";
    ctx.fillText("PYROMETER · MATCH:", barX, barY - 12);

    ctx.fillStyle = targetBand.color;
    ctx.fillRect(barX + 158, barY - 22, 12, 12);
    ctx.fillText(
      matched ? `${targetBand.name} ✓` : targetBand.name,
      barX + 176,
      barY - 12
    );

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

    // Active Kiln Task / Puzzle Banner
    const tasks = [
      `TASK: Match ${targetBand.name} filament & hold steady`,
      `CHALLENGE: Regulate zone without cracking fragile cores`,
      `STRIKE BONUS: Press F / Enter once Temper reaches 80%`,
    ];
    const currentTask = tasks[this.ingotsForged % tasks.length];
    const timerTxt = ` · TIME ${Math.ceil(this.zoneTimer)}s`;
    ctx.font = '700 11px "Cascadia Code", Consolas, monospace';
    ctx.textAlign = "center";
    ctx.fillStyle = this.zoneTimer < 5 ? "#ff5b47" : (matched ? "#ffe885" : "rgba(246, 231, 216, 0.72)");
    ctx.fillText((matched ? `${currentTask} [IN ZONE ✓]` : currentTask) + timerTxt, w * 0.5, barY + barH + 34);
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

    // Gravity rotation countdown indicator (rotates 90° CW every 5th action)
    const mod = this.actions % 5;
    const deg = Math.round(((this.gravityAngle * 180) / Math.PI) % 360);
    ctx.font = '700 11px "Cascadia Code", Consolas, monospace';
    ctx.textAlign = "right";
    ctx.fillStyle = mod === 4 ? "#ff9f43" : "#74d4f7";
    ctx.fillText(`GRAVITY ${deg}° ↻  (${mod}/5)`, w - 24, barY + 12);
  }
}
