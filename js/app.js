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
  const SOUND_STORAGE_KEY = "fresco_inclinometer_sound";

  const canvas = document.getElementById("appCanvas");
  const stage = canvas.parentElement;
  const statusText = document.getElementById("statusText");
  const dimensionsText = document.getElementById("dimensionsText");
  const hud = document.getElementById("hud");
  const hudLevel = document.getElementById("hudLevel");
  const hudScore = document.getElementById("hudScore");
  const btnPause = document.getElementById("btnPause");
  const stateOverlay = document.getElementById("stateOverlay");
  const overlayEyebrow = document.getElementById("overlayEyebrow");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlayMessage = document.getElementById("overlayMessage");
  const overlayBody = document.getElementById("overlayBody");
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
  let menuSpin = 0;

  let currentState = GameState.MAIN_MENU;
  let level = 1;
  let score = 0;

  const soundSettings = loadSoundSettings();

  function loadSoundSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(SOUND_STORAGE_KEY));
      if (saved && typeof saved === "object") {
        return {
          music: Boolean(saved.music),
          sfx: Boolean(saved.sfx),
          volume: Number.isFinite(saved.volume)
            ? Math.min(100, Math.max(0, saved.volume))
            : 75,
        };
      }
    } catch {
      // Ignore storage errors and use defaults
    }
    return { music: true, sfx: true, volume: 75 };
  }

  function saveSoundSettings() {
    try {
      localStorage.setItem(SOUND_STORAGE_KEY, JSON.stringify(soundSettings));
    } catch {
      // Ignore storage errors
    }
  }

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

  function renderOverlay({ eyebrow, title, message, body = null, buttons }) {
    overlayEyebrow.textContent = eyebrow;
    overlayTitle.textContent = title;
    overlayMessage.textContent = message;

    if (body) {
      overlayBody.replaceChildren(body);
      overlayBody.hidden = false;
    } else {
      overlayBody.replaceChildren();
      overlayBody.hidden = true;
    }

    overlayActions.replaceChildren(...buttons);
    stateOverlay.hidden = false;
  }

  function openInstructions() {
    const list = document.createElement("ul");
    list.className = "instructions-list";

    const items = [
      ["Move", "Glide pointer or touch to tilt the astrolabe horizon."],
      ["Balance", "Keep the dial aligned to clear each chamber."],
      ["Pause", "Press P or Escape during play to open the menu."],
      ["Victory", `Complete all ${MAX_LEVELS} chambers for Final Victory.`],
    ];

    for (const [key, desc] of items) {
      const li = document.createElement("li");
      const strong = document.createElement("strong");
      strong.textContent = key;
      const span = document.createElement("span");
      span.textContent = desc;
      li.append(strong, span);
      list.append(li);
    }

    renderOverlay({
      eyebrow: "Codex • Controls",
      title: "Instructions",
      message: "Master the celestial inclinometer.",
      body: list,
      buttons: [
        createButton("Start Game", "primary", startNewGame),
        createButton("Back to Menu", "secondary", () =>
          setState(GameState.MAIN_MENU)
        ),
      ],
    });
  }

  function openSoundSettings() {
    const container = document.createElement("div");

    const musicRow = createToggleRow("Music", soundSettings.music, (checked) => {
      soundSettings.music = checked;
      saveSoundSettings();
    });

    const sfxRow = createToggleRow("Sound FX", soundSettings.sfx, (checked) => {
      soundSettings.sfx = checked;
      saveSoundSettings();
    });

    const volumeRow = document.createElement("div");
    volumeRow.className = "setting-row";
    const volLabel = document.createElement("span");
    volLabel.className = "setting-label";
    volLabel.textContent = "Master Volume";

    const volWrap = document.createElement("div");
    volWrap.className = "volume-control";
    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = "0";
    slider.max = "100";
    slider.value = String(soundSettings.volume);
    slider.setAttribute("aria-label", "Master Volume");

    const volValue = document.createElement("span");
    volValue.className = "volume-value";
    volValue.textContent = `${soundSettings.volume}%`;

    slider.addEventListener("input", () => {
      soundSettings.volume = Number(slider.value);
      volValue.textContent = `${soundSettings.volume}%`;
      saveSoundSettings();
    });

    volWrap.append(slider, volValue);
    volumeRow.append(volLabel, volWrap);

    container.append(musicRow, sfxRow, volumeRow);

    renderOverlay({
      eyebrow: "Acoustics • Chamber",
      title: "Sound Settings",
      message: "Tune the harmonic audio levels.",
      body: container,
      buttons: [
        createButton("Back to Menu", "primary", () =>
          setState(GameState.MAIN_MENU)
        ),
      ],
    });
  }

  function createToggleRow(label, initialValue, onChange) {
    const row = document.createElement("div");
    row.className = "setting-row";

    const title = document.createElement("span");
    title.className = "setting-label";
    title.textContent = label;

    const toggle = document.createElement("label");
    toggle.className = "toggle-switch";

    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = initialValue;

    const stateLabel = document.createElement("span");
    stateLabel.textContent = initialValue ? "On" : "Off";

    input.addEventListener("change", () => {
      stateLabel.textContent = input.checked ? "On" : "Off";
      onChange(input.checked);
    });

    toggle.append(input, stateLabel);
    row.append(title, toggle);
    return row;
  }

  function setState(nextState) {
    currentState = nextState;
    updateHud();

    switch (currentState) {
      case GameState.MAIN_MENU:
        hud.hidden = true;
        statusText.textContent = "Main Menu";
        targetAngle = 0;
        renderOverlay({
          eyebrow: "Anno MMXXVI • Astrolabe Edition",
          title: "Fresco Inclinometer",
          message: "Align the celestial horizon across every chamber.",
          buttons: [
            createButton("Start Game", "primary", startNewGame),
            createButton("Instructions", "secondary", openInstructions),
            createButton("Sound Settings", "secondary", openSoundSettings),
          ],
        });
        break;

      case GameState.PLAYING:
        hud.hidden = false;
        stateOverlay.hidden = true;
        statusText.textContent = "Playing";
        break;

      case GameState.PAUSED:
        hud.hidden = false;
        statusText.textContent = "Paused";
        renderOverlay({
          eyebrow: `Chamber ${level} of ${MAX_LEVELS}`,
          title: "Paused",
          message: "Time stands still within the observatory.",
          buttons: [
            createButton("Resume", "primary", () => setState(GameState.PLAYING)),
            createButton("Restart Level", "secondary", restartLevel),
            createButton("Complete Level (Demo)", "secondary", completeLevel),
            createButton("Trigger Game Over (Demo)", "secondary", () =>
              setState(GameState.GAME_OVER)
            ),
            createButton("Main Menu", "secondary", () =>
              setState(GameState.MAIN_MENU)
            ),
          ],
        });
        break;

      case GameState.LEVEL_COMPLETE:
        hud.hidden = true;
        statusText.textContent = "Level Completed";
        renderOverlay({
          eyebrow: "Equilibrium Achieved",
          title: `Level ${level} Completed`,
          message: `Current score: ${score}. Prepare for the next chamber.`,
          buttons: [
            createButton("Next Level", "primary", nextLevel),
            createButton("Main Menu", "secondary", () =>
              setState(GameState.MAIN_MENU)
            ),
          ],
        });
        break;

      case GameState.GAME_OVER:
        hud.hidden = true;
        statusText.textContent = "Game Over";
        renderOverlay({
          eyebrow: "Alignment Lost",
          title: "Game Over",
          message: `You reached Level ${level} with a score of ${score}.`,
          buttons: [
            createButton("Retry Level", "primary", restartLevel),
            createButton("Main Menu", "secondary", () =>
              setState(GameState.MAIN_MENU)
            ),
          ],
        });
        break;

      case GameState.FINAL_VICTORY:
        hud.hidden = true;
        statusText.textContent = "Final Victory";
        renderOverlay({
          eyebrow: "Grand Master of Balance",
          title: "Final Victory",
          message: `All ${MAX_LEVELS} chambers cleared! Final score: ${score}.`,
          buttons: [
            createButton("Play Again", "primary", startNewGame),
            createButton("Main Menu", "secondary", () =>
              setState(GameState.MAIN_MENU)
            ),
          ],
        });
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

    // Subtle Renaissance blueprint grid
    ctx.save();
    ctx.strokeStyle = "rgba(212, 175, 55, 0.06)";
    ctx.lineWidth = 1;
    const gridSize = 44;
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

    // Outer astrolabe ring
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(currentState === GameState.MAIN_MENU ? menuSpin : 0);

    ctx.strokeStyle = "rgba(212, 175, 55, 0.32)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, radius + 18, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "rgba(212, 175, 55, 0.5)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();

    // Degree ticks
    for (let deg = 0; deg < 360; deg += 15) {
      const rad = (deg * Math.PI) / 180;
      const isMajor = deg % 45 === 0;
      const inner = radius - (isMajor ? 14 : 7);
      ctx.strokeStyle = isMajor ? "rgba(242, 213, 126, 0.85)" : "rgba(212, 175, 55, 0.35)";
      ctx.lineWidth = isMajor ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(Math.cos(rad) * inner, Math.sin(rad) * inner);
      ctx.lineTo(Math.cos(rad) * radius, Math.sin(rad) * radius);
      ctx.stroke();
    }
    ctx.restore();

    // Horizon indicator line
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-radius * 0.8, 0);
    ctx.lineTo(radius * 0.8, 0);
    ctx.stroke();

    // Center pivot
    ctx.fillStyle = "#f2d57e";
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Angle readout
    const degrees = ((angle * 180) / Math.PI).toFixed(1);
    ctx.fillStyle = "#f6efe2";
    ctx.font = "600 18px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText(`${degrees}°`, cx, cy + radius + 42);
  }

  function animate() {
    if (currentState === GameState.MAIN_MENU) {
      menuSpin += 0.002;
    } else if (currentState === GameState.PLAYING) {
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
    getSoundSettings: () => ({ ...soundSettings }),
  };

  resizeCanvas();
  setState(GameState.MAIN_MENU);
  requestAnimationFrame(animate);
})();
