/**
 * Entry point & UI wiring for Cinderforge Pyrometer.
 */
document.addEventListener("DOMContentLoaded", () => {
  const canvas = document.getElementById("game-canvas");

  const hud = {
    score: document.getElementById("hud-score"),
    timer: document.getElementById("hud-timer"),
    health: document.getElementById("hud-health"),
    healthFill: document.getElementById("hud-health-fill"),
    temp: document.getElementById("hud-temp"),
    level: document.getElementById("hud-level"),
    actions: document.getElementById("hud-actions"),
  };

  function formatTime(seconds) {
    const total = Math.max(0, Math.floor(seconds));
    const m = String(Math.floor(total / 60)).padStart(2, "0");
    const s = String(total % 60).padStart(2, "0");
    return `${m}:${s}`;
  }

  const overlays = {
    menu: document.getElementById("overlay-start"),
    instructions: document.getElementById("overlay-instructions"),
    settings: document.getElementById("overlay-settings"),
    exit: document.getElementById("overlay-exit"),
    paused: document.getElementById("overlay-pause"),
    victory: document.getElementById("overlay-victory"),
    gameover: document.getElementById("overlay-gameover"),
  };

  function showOverlay(name) {
    Object.entries(overlays).forEach(([key, el]) => {
      if (el) el.classList.toggle("hidden", key !== name);
    });
  }

  const finalStats = {
    score: document.getElementById("final-score"),
    best: document.getElementById("final-best"),
    ingots: document.getElementById("final-ingots"),
    alloy: document.getElementById("final-alloy"),
  };

  const btnStart = document.getElementById("btn-start");
  const btnLvlEasy = document.getElementById("btn-lvl-easy");
  const btnLvlMedium = document.getElementById("btn-lvl-medium");
  const btnLvlHard = document.getElementById("btn-lvl-hard");

  function refreshLevelButtons() {
    const med = localStorage.getItem("cinderforge_medium_unlocked") === "1";
    const hard = localStorage.getItem("cinderforge_hard_unlocked") === "1";
    btnLvlMedium.disabled = !med;
    btnLvlMedium.textContent = med ? "Medium" : "🔒 Medium";
    btnLvlHard.disabled = !hard;
    btnLvlHard.textContent = hard ? "Hard" : "🔒 Hard";
  }
  refreshLevelButtons();
  const btnInstructions = document.getElementById("btn-instructions");
  const btnSettings = document.getElementById("btn-settings");
  const btnExit = document.getElementById("btn-exit");
  const btnBackInstructions = document.getElementById("btn-back-instructions");
  const btnBackSettings = document.getElementById("btn-back-settings");
  const btnBackExit = document.getElementById("btn-back-exit");
  const btnResetBest = document.getElementById("btn-reset-best");
  const btnResume = document.getElementById("btn-resume");
  const btnRestart = document.getElementById("btn-restart");
  const btnRestartPause = document.getElementById("btn-restart-pause");
  const btnMenuPause = document.getElementById("btn-menu-pause");
  const btnMenuGameover = document.getElementById("btn-menu-gameover");
  const btnNextLevel = document.getElementById("btn-next-level");
  const btnMenuVictory = document.getElementById("btn-menu-victory");
  const btnMute = document.getElementById("btn-mute");
  const btnPause = document.getElementById("btn-pause");
  const btnHeat = document.getElementById("btn-heat");
  const btnCool = document.getElementById("btn-cool");
  const btnStrike = document.getElementById("btn-strike");

  const settingSound = document.getElementById("setting-sound");
  const settingShake = document.getElementById("setting-shake");
  const settingParticles = document.getElementById("setting-particles");

  const audio = new ForgeAudio();

  const game = new CinderforgeGame(canvas, audio, {
    onStateChange(state) {
      if (state === "playing") {
        showOverlay(null);
      } else {
        if (state === "menu") refreshLevelButtons();
        showOverlay(state);
      }
      btnPause.textContent = state === "paused" ? "▶" : "⏸";
    },
    onHUDUpdate({ score, alloy, level, lives, maxLives, temp, timer, actions }) {
      const hpPct = Math.round((Math.max(0, lives) / Math.max(1, maxLives)) * 100);
      hud.score.textContent = score.toLocaleString();
      hud.timer.textContent = formatTime(timer);
      hud.health.textContent = `${hpPct}%`;
      hud.healthFill.style.width = `${hpPct}%`;
      hud.temp.textContent = `${Math.round(temp)}°C`;
      hud.temp.className = "stat-value temp-val " + (temp < 220 ? "cold" : temp > 1000 ? "danger" : "hot");
      hud.level.textContent = `${level} · ${alloy}`;
      hud.actions.textContent = String(actions);
    },
    onVictory({ score, time, ingots, reward }) {
      document.getElementById("victory-score").textContent = score.toLocaleString();
      document.getElementById("victory-time").textContent = formatTime(time);
      document.getElementById("victory-ingots").textContent = String(ingots);
      document.getElementById("victory-reward").textContent = reward;
    },
    onGameOver({ score, best, ingots, alloy }) {
      finalStats.score.textContent = score.toLocaleString();
      finalStats.best.textContent = best.toLocaleString();
      finalStats.ingots.textContent = String(ingots);
      finalStats.alloy.textContent = alloy;
    },
  });

  // Buttons
  btnStart.addEventListener("click", () => game.start(0));
  btnLvlEasy.addEventListener("click", () => game.start(0));
  btnLvlMedium.addEventListener("click", () => game.start(1));
  btnLvlHard.addEventListener("click", () => game.start(2));
  btnInstructions.addEventListener("click", () => showOverlay("instructions"));
  btnSettings.addEventListener("click", () => showOverlay("settings"));
  btnExit.addEventListener("click", () => showOverlay("exit"));
  btnBackInstructions.addEventListener("click", () => showOverlay("menu"));
  btnBackSettings.addEventListener("click", () => showOverlay("menu"));
  btnBackExit.addEventListener("click", () => showOverlay("menu"));
  btnResetBest.addEventListener("click", () => game.resetBestScore());

  btnRestart.addEventListener("click", () => game.start());
  btnRestartPause.addEventListener("click", () => game.start());
  btnMenuPause.addEventListener("click", () => game.returnToMenu());
  btnMenuGameover.addEventListener("click", () => game.returnToMenu());
  btnNextLevel.addEventListener("click", () => game.continueToMedium());
  btnMenuVictory.addEventListener("click", () => game.returnToMenu());
  btnResume.addEventListener("click", () => game.togglePause());
  btnPause.addEventListener("click", () => game.togglePause());

  btnMute.addEventListener("click", () => {
    const muted = audio.toggleMute();
    btnMute.textContent = muted ? "🔇" : "🔊";
    settingSound.checked = !muted;
  });

  // Settings wiring
  settingSound.addEventListener("change", () => {
    audio.muted = !settingSound.checked;
    btnMute.textContent = audio.muted ? "🔇" : "🔊";
  });
  settingShake.addEventListener("change", () => {
    game.applySettings({ screenShake: settingShake.checked });
  });
  settingParticles.addEventListener("change", () => {
    game.applySettings({ particleDensity: settingParticles.value });
  });

  // Hold helper for touch & mouse footer buttons
  function bindHoldButton(btn, onChange) {
    const press = (e) => {
      e.preventDefault();
      btn.classList.add("active");
      onChange(true);
    };
    const release = () => {
      btn.classList.remove("active");
      onChange(false);
    };
    btn.addEventListener("pointerdown", press);
    window.addEventListener("pointerup", release);
    btn.addEventListener("pointercancel", release);
    btn.addEventListener("pointerleave", release);
  }

  bindHoldButton(btnHeat, (active) => game.setHeatInput(active));
  bindHoldButton(btnCool, (active) => game.setCoolInput(active));
  btnStrike.addEventListener("click", () => game.triggerStrike());

  // Canvas pointer convenience: left-click pumps bellows, right-click vents steam
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button === 2) {
      game.setCoolInput(true);
    } else {
      game.setHeatInput(true);
    }
  });
  window.addEventListener("pointerup", () => {
    game.setHeatInput(false);
    game.setCoolInput(false);
  });

  // Keyboard controls
  window.addEventListener("keydown", (e) => {
    const code = e.code;
    if (["Space", "ArrowUp", "ArrowDown"].includes(code)) {
      e.preventDefault();
    }
    if (code === "KeyW" || code === "ArrowUp" || code === "Space") {
      game.setHeatInput(true);
      btnHeat.classList.add("active");
    } else if (code === "KeyS" || code === "ArrowDown") {
      game.setCoolInput(true);
      btnCool.classList.add("active");
    } else if (code === "KeyA" || code === "ArrowLeft") {
      game.setMoveLeft(true);
    } else if (code === "KeyD" || code === "ArrowRight") {
      game.setMoveRight(true);
    } else if (code === "KeyJ" || code === "ShiftLeft" || code === "ShiftRight") {
      game.jumpBlacksmith();
    } else if (code === "KeyF" || code === "Enter") {
      if (game.state === "menu" || game.state === "gameover") {
        game.start();
      } else {
        game.triggerStrike();
      }
    } else if (code === "KeyP" || code === "Escape") {
      game.togglePause();
    } else if (code === "KeyM") {
      const muted = audio.toggleMute();
      btnMute.textContent = muted ? "🔇" : "🔊";
    }
  });

  window.addEventListener("keyup", (e) => {
    const code = e.code;
    if (code === "KeyW" || code === "ArrowUp" || code === "Space") {
      game.setHeatInput(false);
      btnHeat.classList.remove("active");
    } else if (code === "KeyS" || code === "ArrowDown") {
      game.setCoolInput(false);
      btnCool.classList.remove("active");
    } else if (code === "KeyA" || code === "ArrowLeft") {
      game.setMoveLeft(false);
    } else if (code === "KeyD" || code === "ArrowRight") {
      game.setMoveRight(false);
    }
  });
});
