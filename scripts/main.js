/**
 * Entry point & UI wiring for Cinderforge Pyrometer.
 */
document.addEventListener("DOMContentLoaded", () => {
  const canvas = document.getElementById("game-canvas");

  const hud = {
    score: document.getElementById("hud-score"),
    best: document.getElementById("hud-best"),
    alloy: document.getElementById("hud-alloy"),
    combo: document.getElementById("hud-combo"),
    lives: document.getElementById("hud-lives"),
  };

  const overlays = {
    menu: document.getElementById("overlay-start"),
    instructions: document.getElementById("overlay-instructions"),
    settings: document.getElementById("overlay-settings"),
    exit: document.getElementById("overlay-exit"),
    paused: document.getElementById("overlay-pause"),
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
        showOverlay(state);
      }
      btnPause.textContent = state === "paused" ? "▶" : "⏸";
    },
    onHUDUpdate({ score, best, alloy, combo, lives }) {
      hud.score.textContent = score.toLocaleString();
      hud.best.textContent = best.toLocaleString();
      hud.alloy.textContent = alloy;
      hud.combo.textContent = `x${combo}`;
      hud.lives.textContent = "●".repeat(Math.max(0, lives)) + "○".repeat(Math.max(0, 3 - lives));
    },
    onGameOver({ score, best, ingots, alloy }) {
      finalStats.score.textContent = score.toLocaleString();
      finalStats.best.textContent = best.toLocaleString();
      finalStats.ingots.textContent = String(ingots);
      finalStats.alloy.textContent = alloy;
    },
  });

  // Buttons
  btnStart.addEventListener("click", () => game.start());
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
    }
  });
});
