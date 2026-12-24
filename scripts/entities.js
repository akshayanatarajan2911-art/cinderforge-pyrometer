/**
 * Visual entities & particle classes for Cinderforge Pyrometer.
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
