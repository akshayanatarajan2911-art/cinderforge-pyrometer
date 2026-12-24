/**
 * Visual entities, particle classes, and Blacksmith character for Cinderforge Pyrometer.
 */
class Particle {
  constructor(x, y, vx, vy, size, life, color, kind = "ember") {
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.size = size;
    this.life = life;
    this.maxLife = life;
    this.color = color;
    this.kind = kind; // "ember" | "spark" | "steam"
  }

  update(dt) {
    this.life -= dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    if (this.kind === "spark") {
      this.vy += 260 * dt; // gravity
      this.vx *= 0.985;
    } else if (this.kind === "ember") {
      this.vx += Math.sin(this.life * 8 + this.y * 0.05) * 18 * dt;
      this.vy -= 18 * dt; // buoyancy
    } else if (this.kind === "steam") {
      this.size += 28 * dt;
      this.vx *= 0.96;
      this.vy -= 26 * dt;
    }
  }

  draw(ctx) {
    const t = Math.max(0, this.life / this.maxLife);
    ctx.save();
    ctx.globalAlpha = this.kind === "steam" ? t * 0.35 : t;
    ctx.fillStyle = this.color;

    if (this.kind === "spark") {
      ctx.beginPath();
      ctx.ellipse(
        this.x,
        this.y,
        this.size * 1.9,
        Math.max(1, this.size * 0.55),
        Math.atan2(this.vy, this.vx),
        0,
        Math.PI * 2
      );
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(this.x, this.y, Math.max(0.8, this.size * (this.kind === "ember" ? t + 0.25 : 1)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  get alive() {
    return this.life > 0;
  }
}

class Shockwave {
  constructor(x, y, maxRadius, color = "#ffcf5c") {
    this.x = x;
    this.y = y;
    this.radius = 12;
    this.maxRadius = maxRadius;
    this.life = 0.45;
    this.maxLife = 0.45;
    this.color = color;
  }

  update(dt) {
    this.life -= dt;
    const p = 1 - Math.max(0, this.life / this.maxLife);
    this.radius = 12 + (this.maxRadius - 12) * (1 - Math.pow(1 - p, 3));
  }

  draw(ctx) {
    const t = Math.max(0, this.life / this.maxLife);
    ctx.save();
    ctx.globalAlpha = t * 0.85;
    ctx.strokeStyle = this.color;
    ctx.lineWidth = 4 * t + 1;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  get alive() {
    return this.life > 0;
  }
}

class FloatingText {
  constructor(x, y, text, color = "#ffe08a", size = 24) {
    this.x = x;
    this.y = y;
    this.vy = -58;
    this.text = text;
    this.color = color;
    this.size = size;
    this.life = 1.05;
    this.maxLife = 1.05;
  }

  update(dt) {
    this.life -= dt;
    this.y += this.vy * dt;
    this.vy *= 0.94;
  }

  draw(ctx) {
    const t = Math.max(0, this.life / this.maxLife);
    ctx.save();
    ctx.globalAlpha = Math.min(1, t * 1.4);
    ctx.font = `800 ${this.size}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
    ctx.fillText(this.text, this.x + 2, this.y + 2);
    ctx.fillStyle = this.color;
    ctx.fillText(this.text, this.x, this.y);
    ctx.restore();
  }

  get alive() {
    return this.life > 0;
  }
}

class Blacksmith {
  constructor(x, groundY) {
    this.x = x;
    this.y = groundY;
    this.groundY = groundY;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1; // 1 right, -1 left
    this.onGround = true;
    this.animState = "idle"; // "idle" | "walking" | "jumping" | "falling" | "interacting"
    this.animTime = 0;
    this.interactTimer = 0;
  }

  triggerInteract(duration = 0.36) {
    this.interactTimer = Math.max(this.interactTimer, duration);
  }

  jump() {
    if (this.onGround) {
      this.vy = -420;
      this.onGround = false;
      this.animState = "jumping";
    }
  }

  update(dt, moveDir, worldWidth, isWorking = false) {
    this.animTime += dt;

    // Smooth horizontal acceleration & friction
    const maxSpeed = 250;
    const accel = moveDir !== 0 ? 1500 : 1200;
    const targetVx = moveDir * maxSpeed;

    if (this.vx < targetVx) {
      this.vx = Math.min(targetVx, this.vx + accel * dt);
    } else if (this.vx > targetVx) {
      this.vx = Math.max(targetVx, this.vx - accel * dt);
    }

    if (moveDir !== 0) {
      this.facing = moveDir > 0 ? 1 : -1;
    }

    // Horizontal movement & wall collision boundaries
    const minX = 44;
    const maxX = worldWidth - 44;
    this.x += this.vx * dt;
    if (this.x < minX) {
      this.x = minX;
      this.vx = 0;
    } else if (this.x > maxX) {
      this.x = maxX;
      this.vx = 0;
    }

    // Vertical physics & one-way platform / ceiling / floor collisions
    const prevY = this.y;
    if (!this.onGround) {
      this.vy += 1080 * dt;
      this.y += this.vy * dt;

      // Ceiling boundary
      const headHeight = 82;
      if (this.y - headHeight < 0) {
        this.y = headHeight;
        if (this.vy < 0) this.vy = 0;
      }

      // Land on central anvil surface when falling
      const anvilLeft = worldWidth * 0.5 - 140;
      const anvilRight = worldWidth * 0.5 + 140;
      const anvilTop = 365;
      if (this.vy >= 0 && this.x >= anvilLeft && this.x <= anvilRight && prevY <= anvilTop && this.y >= anvilTop) {
        this.y = anvilTop;
        this.vy = 0;
        this.onGround = true;
      } else if (this.y >= this.groundY) {
        // Workshop floor boundary
        this.y = this.groundY;
        this.vy = 0;
        this.onGround = true;
      }
    } else {
      // Walk off the anvil edge -> begin falling
      const anvilLeft = worldWidth * 0.5 - 140;
      const anvilRight = worldWidth * 0.5 + 140;
      if (this.y < this.groundY && (this.x < anvilLeft || this.x > anvilRight)) {
        this.onGround = false;
      }
    }

    if (this.interactTimer > 0) {
      this.interactTimer = Math.max(0, this.interactTimer - dt);
    }

    // Animation state priority
    if (!this.onGround) {
      this.animState = this.vy < 0 ? "jumping" : "falling";
    } else if (this.interactTimer > 0 || isWorking) {
      this.animState = "interacting";
    } else if (Math.abs(this.vx) > 12) {
      this.animState = "walking";
    } else {
      this.animState = "idle";
    }
  }

  draw(ctx) {
    const t = this.animTime;
    const isWalk = this.animState === "walking";
    const isJump = this.animState === "jumping";
    const isFall = this.animState === "falling";
    const isInteract = this.animState === "interacting";

    const walkCycle = isWalk ? Math.sin(t * 13) : 0;
    const bob = isWalk ? Math.abs(Math.cos(t * 13)) * -3.5 : Math.sin(t * 3.5) * 1.2;
    const armSwing = isInteract
      ? -1.15 + Math.sin(t * 24) * 1.05
      : isJump
      ? -0.95
      : isFall
      ? -0.45
      : walkCycle * 0.45;

    ctx.save();
    ctx.translate(this.x, this.y + bob);
    ctx.scale(this.facing, 1);

    // Ground shadow
    if (this.onGround) {
      ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
      ctx.beginPath();
      ctx.ellipse(0, 2 - bob, 20, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Legs (with walking / jumping / falling poses)
    const legA = isJump ? -0.35 : isFall ? 0.3 : walkCycle * 0.52;
    const legB = isJump ? 0.45 : isFall ? -0.22 : -walkCycle * 0.52;

    const drawLeg = (angle, color) => {
      ctx.save();
      ctx.translate(0, -24);
      ctx.rotate(angle);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(-5.5, 0, 11, 24, 4);
      ctx.fill();
      ctx.fillStyle = "#1b1412";
      ctx.beginPath();
      ctx.roundRect(-6, 19, 14, 7, 3);
      ctx.fill();
      ctx.restore();
    };
    drawLeg(legB, "#2d2420");
    drawLeg(legA, "#3d302a");

    // Torso & Leather Blacksmith Apron
    ctx.fillStyle = "#5c392b";
    ctx.beginPath();
    ctx.roundRect(-14, -56, 28, 34, 7);
    ctx.fill();

    // Apron front
    ctx.fillStyle = "#7a4428";
    ctx.beginPath();
    ctx.roundRect(-11, -50, 22, 32, 4);
    ctx.fill();
    ctx.fillStyle = "#2b1d18";
    ctx.fillRect(-14, -36, 28, 5);

    // Head
    ctx.fillStyle = "#e0a984";
    ctx.beginPath();
    ctx.arc(0, -68, 12.5, 0, Math.PI * 2);
    ctx.fill();

    // Beard
    ctx.fillStyle = "#2f2018";
    ctx.beginPath();
    ctx.arc(2, -64, 11, 0.1, Math.PI - 0.1);
    ctx.fill();

    // Headband / goggles
    ctx.fillStyle = "#8a2e1b";
    ctx.fillRect(-12.5, -75, 25, 5);
    ctx.fillStyle = "#ffd166";
    ctx.beginPath();
    ctx.arc(5, -72.5, 3, 0, Math.PI * 2);
    ctx.fill();

    // Eye
    ctx.fillStyle = "#1d1410";
    ctx.beginPath();
    ctx.arc(5.5, -67, 1.8, 0, Math.PI * 2);
    ctx.fill();

    // Front Arm & Forge Hammer
    ctx.save();
    ctx.translate(4, -50);
    ctx.rotate(armSwing);
    ctx.fillStyle = "#d99f79";
    ctx.beginPath();
    ctx.roundRect(-4.5, 0, 9, 24, 4);
    ctx.fill();

    ctx.fillStyle = "#6e472b";
    ctx.fillRect(-2, 18, 4, 24);
    ctx.fillStyle = "#524b48";
    ctx.strokeStyle = "#8f837e";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-9, 36, 18, 10, 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }
}

class BellowsMachine {
  constructor(x, y, type = "intake") {
    this.x = x;
    this.y = y;
    this.type = type; // "intake" (heat airflow) | "exhaust" (cool airflow)
    this.airflow = 0; // 0..1
    this.phase = 0;
    this.active = false;
    this.playerNear = false;
  }

  update(dt, isActive, playerX) {
    this.active = isActive;
    this.playerNear = Math.abs(playerX - (this.x + 64)) < 95;

    if (isActive) {
      this.airflow = Math.min(1, this.airflow + dt * 2.6);
      this.phase += dt * 13;
    } else {
      this.airflow = Math.max(0, this.airflow - dt * 1.4);
      this.phase *= 0.92;
    }
  }

  draw(ctx) {
    const isHeat = this.type === "intake";
    const squeeze = this.active ? Math.sin(this.phase) * 9 + 9 : this.airflow * 6;
    const accent = isHeat ? "#ff8c33" : "#56c2e8";

    ctx.save();

    // Wooden frame base
    ctx.fillStyle = "#2b1d17";
    ctx.fillRect(this.x - 4, this.y + 42, 136, 12);

    // Pleated leather bag
    ctx.fillStyle = isHeat ? "#593324" : "#2b424d";
    ctx.strokeStyle = this.active ? accent : (isHeat ? "#8c5c46" : "#4f7a8f");
    ctx.lineWidth = this.active ? 2.8 : 2;
    ctx.beginPath();
    ctx.roundRect(this.x, this.y + squeeze * 0.45, 128, 46 - squeeze * 0.45, 10);
    ctx.fill();
    ctx.stroke();

    // Leather folds
    ctx.strokeStyle = "rgba(0, 0, 0, 0.35)";
    ctx.lineWidth = 2;
    for (let i = 1; i <= 3; i++) {
      const fx = this.x + i * 32;
      ctx.beginPath();
      ctx.moveTo(fx, this.y + 4 + squeeze * 0.45);
      ctx.lineTo(fx, this.y + 42);
      ctx.stroke();
    }

    // Iron nozzle duct toward central kiln
    ctx.fillStyle = this.active ? accent : "#6b5d56";
    if (isHeat) {
      ctx.fillRect(this.x + 128, this.y + 18, 74, 12);
    } else {
      ctx.fillRect(this.x - 74, this.y + 18, 74, 12);
    }

    // Compact Airflow gauge bar above machine
    const gw = 92;
    const gx = this.x + 18;
    const gy = this.y - 18;
    ctx.fillStyle = "rgba(18, 12, 10, 0.85)";
    ctx.strokeStyle = "#4d352c";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(gx, gy, gw, 10, 5);
    ctx.fill();
    ctx.stroke();

    if (this.airflow > 0.02) {
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(gx + 2, gy + 2, Math.max(4, (gw - 4) * this.airflow), 6, 3);
      ctx.fill();
    }

    ctx.font = '700 9px "Cascadia Code", Consolas, monospace';
    ctx.textAlign = "center";
    ctx.fillStyle = this.playerNear || this.active ? "#ffe8a3" : "#b89c8a";
    ctx.fillText(
      isHeat
        ? (this.playerNear ? "AIRFLOW [W/SPACE]" : `AIRFLOW ${Math.round(this.airflow * 100)}%`)
        : (this.playerNear ? "VENT [S/↓]" : `COOLING ${Math.round(this.airflow * 100)}%`),
      gx + gw * 0.5,
      gy - 5
    );

    ctx.restore();
  }
}

class PyrometerMachine {
  constructor(x, y, label = "PYRO-1", maxTemp = 1050) {
    this.x = x;
    this.y = y;
    this.label = label;
    this.maxTemp = maxTemp;
    this.stress = 0; // 0..1 fragility stress
    this.pulse = 0;
  }

  update(dt, temp, targetCenter, targetWidth) {
    this.pulse += dt * 6;
    const distFromTarget = Math.abs(temp - targetCenter) - targetWidth * 0.5;
    const extreme = temp > this.maxTemp || temp < 180;
    if (extreme || distFromTarget > 260) {
      this.stress = Math.min(1, this.stress + dt * 0.75);
    } else {
      this.stress = Math.max(0, this.stress - dt * 0.45);
    }
  }

  _filamentColor(temp) {
    if (temp < 240) return "#56c2e8";
    if (temp < 560) return "#ff8c33";
    if (temp < 960) return "#ffd44d";
    return "#fff4c4";
  }

  draw(ctx, temp) {
    const color = this._filamentColor(temp);
    const norm = Math.max(0, Math.min(1, temp / 1200));
    const unstable = this.stress > 0.35;

    ctx.save();
    ctx.translate(this.x, this.y);

    // Iron pedestal casing
    ctx.fillStyle = "#221916";
    ctx.strokeStyle = unstable ? "#ff5b47" : "#5c453b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-26, -54, 52, 82, 8);
    ctx.fill();
    ctx.stroke();

    // Fragile glass core tube
    ctx.fillStyle = "rgba(18, 22, 26, 0.9)";
    ctx.strokeStyle = "rgba(190, 225, 240, 0.45)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-14, -44, 28, 44, 12);
    ctx.fill();
    ctx.stroke();

    // Colored glowing filament coil inside core
    ctx.save();
    ctx.strokeStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 10 + norm * 14;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (let i = 0; i <= 4; i++) {
      const fy = -38 + i * 8;
      const fx = i % 2 === 0 ? -7 : 7;
      if (i === 0) ctx.moveTo(0, -40);
      ctx.lineTo(fx, fy);
    }
    ctx.lineTo(0, -4);
    ctx.stroke();
    ctx.restore();

    // Visible fracture cracks when core is stressed
    if (this.stress > 0.25) {
      ctx.strokeStyle = `rgba(255, 235, 220, ${Math.min(0.95, this.stress)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-10, -34);
      ctx.lineTo(-2, -24);
      ctx.lineTo(-7, -15);
      if (this.stress > 0.6) {
        ctx.moveTo(10, -28);
        ctx.lineTo(2, -19);
        ctx.lineTo(8, -10);
      }
      ctx.stroke();
    }

    // Temperature indicator mini bar
    ctx.fillStyle = "#140f0d";
    ctx.fillRect(-18, 6, 36, 7);
    ctx.fillStyle = color;
    ctx.fillRect(-17, 7, Math.max(2, 34 * norm), 5);

    // Digital readout & label
    ctx.font = '700 9px "Cascadia Code", Consolas, monospace';
    ctx.textAlign = "center";
    ctx.fillStyle = color;
    ctx.fillText(`${Math.round(temp)}°`, 0, 23);

    ctx.font = '700 8px "Cascadia Code", Consolas, monospace';
    ctx.fillStyle = unstable ? "#ff8c7a" : "#bfa391";
    ctx.fillText(this.label, 0, -59);
    ctx.fillStyle = temp > this.maxTemp ? "#ff4d36" : "#9c8374";
    ctx.fillText(`MAX ${this.maxTemp}°`, 0, 34);

    ctx.restore();
  }
}
