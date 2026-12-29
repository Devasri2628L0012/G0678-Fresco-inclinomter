(() => {
  const GameState = Object.freeze({
    MAIN_MENU: "MAIN_MENU",
    PLAYING: "PLAYING",
    PAUSED: "PAUSED",
    LEVEL_COMPLETE: "LEVEL_COMPLETE",
    GAME_OVER: "GAME_OVER",
    FINAL_VICTORY: "FINAL_VICTORY",
  });

  const MAX_LEVELS = 3;

  const canvas = document.getElementById("appCanvas");
  const stage = canvas.parentElement;
  const statusText = document.getElementById("statusText");
  const dimensionsText = document.getElementById("dimensionsText");
  const hud = document.getElementById("hud");
  const hudLevel = document.getElementById("hudLevel");
  const hudScore = document.getElementById("hudScore");
  const btnPause = document.getElementById("btnPause");
  const stateOverlay = document.getElementById("stateOverlay");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlayMessage = document.getElementById("overlayMessage");
  const overlayActions = document.getElementById("overlayActions");

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    statusText.textContent = "Canvas 2D context unavailable";
    return;
  }

  let width = 0;
  let height = 0;
  let dpr = 1;
  let angle = 0;
  let targetAngle = 0;

  let currentState = GameState.MAIN_MENU;
  let level = 1;
  let score = 0;

  function createButton(label, variant, onClick) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `btn btn-${variant}`;
    btn.textContent = label;
    btn.addEventListener("click", onClick);
    return btn;
  }

  function updateHud() {
    hudLevel.textContent = `Level ${level} / ${MAX_LEVELS}`;
    hudScore.textContent = `Score: ${score}`;
  }

  function renderOverlay(title, message, buttons) {
    overlayTitle.textContent = title;
    overlayMessage.textContent = message;
    overlayActions.replaceChildren(...buttons);
    stateOverlay.hidden = false;
  }

  function setState(nextState) {
    currentState = nextState;
    updateHud();

    switch (currentState) {
      case GameState.MAIN_MENU:
        hud.hidden = true;
        statusText.textContent = "Main Menu";
        targetAngle = 0;
        renderOverlay(
          "Fresco Inclinometer",
          "Tilt and balance through all levels to achieve victory.",
          [createButton("Play", "primary", startNewGame)]
        );
        break;

      case GameState.PLAYING:
        hud.hidden = false;
        stateOverlay.hidden = true;
        statusText.textContent = "Playing";
        break;

      case GameState.PAUSED:
        hud.hidden = false;
        statusText.textContent = "Paused";
        renderOverlay("Paused", `Level ${level} — take a breather.`, [
          createButton("Resume", "primary", () => setState(GameState.PLAYING)),
          createButton("Restart Level", "secondary", restartLevel),
          createButton("Complete Level (Demo)", "secondary", completeLevel),
          createButton("Trigger Game Over (Demo)", "secondary", () =>
            setState(GameState.GAME_OVER)
          ),
          createButton("Main Menu", "secondary", () =>
            setState(GameState.MAIN_MENU)
          ),
        ]);
        break;

      case GameState.LEVEL_COMPLETE:
        hud.hidden = true;
        statusText.textContent = "Level Completed";
        renderOverlay(
          `Level ${level} Completed!`,
          `Current score: ${score}. Ready for the next challenge?`,
          [
            createButton("Next Level", "primary", nextLevel),
            createButton("Main Menu", "secondary", () =>
              setState(GameState.MAIN_MENU)
            ),
          ]
        );
        break;

      case GameState.GAME_OVER:
        hud.hidden = true;
        statusText.textContent = "Game Over";
        renderOverlay(
          "Game Over",
          `You reached Level ${level} with a score of ${score}.`,
          [
            createButton("Retry Level", "primary", restartLevel),
            createButton("Main Menu", "secondary", () =>
              setState(GameState.MAIN_MENU)
            ),
          ]
        );
        break;

      case GameState.FINAL_VICTORY:
        hud.hidden = true;
        statusText.textContent = "Final Victory";
        renderOverlay(
          "Final Victory!",
          `All ${MAX_LEVELS} levels cleared! Final score: ${score}.`,
          [
            createButton("Play Again", "primary", startNewGame),
            createButton("Main Menu", "secondary", () =>
              setState(GameState.MAIN_MENU)
            ),
          ]
        );
        break;
    }
  }

  function startNewGame() {
    level = 1;
    score = 0;
    angle = 0;
    targetAngle = 0;
    setState(GameState.PLAYING);
  }

  function restartLevel() {
    angle = 0;
    targetAngle = 0;
    setState(GameState.PLAYING);
  }

  function completeLevel() {
    score += level * 100;
    if (level >= MAX_LEVELS) {
      setState(GameState.FINAL_VICTORY);
    } else {
      setState(GameState.LEVEL_COMPLETE);
    }
  }

  function nextLevel() {
    if (level < MAX_LEVELS) {
      level += 1;
      restartLevel();
    } else {
      setState(GameState.FINAL_VICTORY);
    }
  }

  function togglePause() {
    if (currentState === GameState.PLAYING) {
      setState(GameState.PAUSED);
    } else if (currentState === GameState.PAUSED) {
      setState(GameState.PLAYING);
    }
  }

  function resizeCanvas() {
    const rect = stage.getBoundingClientRect();
    width = Math.max(1, Math.floor(rect.width));
    height = Math.max(1, Math.floor(rect.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    dimensionsText.textContent = `${width} × ${height}`;
    draw();
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);

    const cx = width / 2;
    const cy = height / 2;
    const radius = Math.min(width, height) * 0.34;

    // Subtle background grid
    ctx.save();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.08)";
    ctx.lineWidth = 1;
    const gridSize = 40;
    for (let x = cx % gridSize; x < width; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = cy % gridSize; y < height; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.restore();

    // Outer dial ring
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();

    // Degree ticks
    for (let deg = 0; deg < 360; deg += 15) {
      const rad = (deg * Math.PI) / 180;
      const isMajor = deg % 45 === 0;
      const inner = radius - (isMajor ? 14 : 7);
      ctx.strokeStyle = isMajor ? "#94a3b8" : "#475569";
      ctx.lineWidth = isMajor ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(Math.cos(rad) * inner, Math.sin(rad) * inner);
      ctx.lineTo(Math.cos(rad) * radius, Math.sin(rad) * radius);
      ctx.stroke();
    }

    // Horizon indicator line
    ctx.rotate(angle);
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-radius * 0.8, 0);
    ctx.lineTo(radius * 0.8, 0);
    ctx.stroke();

    // Center pivot
    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Angle readout
    const degrees = ((angle * 180) / Math.PI).toFixed(1);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "600 18px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`${degrees}°`, cx, cy + radius + 32);
  }

  function animate() {
    if (currentState === GameState.PLAYING) {
      angle += (targetAngle - angle) * 0.12;
    }
    draw();
    requestAnimationFrame(animate);
  }

  btnPause.addEventListener("click", togglePause);

  canvas.addEventListener("pointermove", (event) => {
    if (currentState !== GameState.PLAYING) return;
    const rect = canvas.getBoundingClientRect();
    const dx = event.clientX - rect.left - rect.width / 2;
    const dy = event.clientY - rect.top - rect.height / 2;
    targetAngle = Math.atan2(dy, dx);
  });

  canvas.addEventListener("pointerleave", () => {
    if (currentState !== GameState.PLAYING) return;
    targetAngle = 0;
  });

  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" || event.key.toLowerCase() === "p") {
      togglePause();
    } else if (event.key === "Enter" && currentState === GameState.MAIN_MENU) {
      startNewGame();
    }
  });

  window.addEventListener("resize", resizeCanvas);

  // Expose minimal API for debugging or future game logic
  window.GameApp = {
    GameState,
    getState: () => currentState,
    setState,
    completeLevel,
  };

  resizeCanvas();
  setState(GameState.MAIN_MENU);
  requestAnimationFrame(animate);
})();
