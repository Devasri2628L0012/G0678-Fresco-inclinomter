(() => {
  const GameState = Object.freeze({
    MAIN_MENU: "MAIN_MENU",
    PLAYING: "PLAYING",
    PAUSED: "PAUSED",
    LEVEL_COMPLETE: "LEVEL_COMPLETE",
    GAME_OVER: "GAME_OVER",
    FINAL_VICTORY: "FINAL_VICTORY",
  });

  const MAX_LEVELS = 5;
  const SOUND_STORAGE_KEY = "fresco_inclinometer_sound";
  const CONTROL_STORAGE_KEY = "fresco_inclinometer_controls";
  const PROGRESS_STORAGE_KEY = "fresco_inclinometer_progress";

  // Held keys for smooth, frame-rate-independent keyboard controls
  const pressedKeys = new Set();

  const canvas = document.getElementById("appCanvas");
  const stage = canvas.parentElement;
  const statusText = document.getElementById("statusText");
  const dimensionsText = document.getElementById("dimensionsText");
  const hud = document.getElementById("hud");
  const hudLevel = document.getElementById("hudLevel");
  const hudScore = document.getElementById("hudScore");
  const hudTimer = document.getElementById("hudTimer");
  const hudCrystalPos = document.getElementById("hudCrystalPos");
  const hudBalancePin = document.getElementById("hudBalancePin");
  const hudPlasterText = document.getElementById("hudPlasterText");
  const hudPlasterBar = document.getElementById("hudPlasterBar");
  const hudStabilityText = document.getElementById("hudStabilityText");
  const hudStabilityBar = document.getElementById("hudStabilityBar");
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
  let time = 0;
  let lastTimestamp = 0;

  // Fragile crystal shatter particles & falling debris hazards
  let crystalShards = [];
  let crystalBroken = false;
  let failureReason = "";
  let debrisList = [];
  let debrisCooldown = 2.8;

  // Lightweight balance & beam physics
  const physics = {
    gravity: 680, // px/s² along slope
    balanceSensitivity: 0.0011, // beam torque sensitivity to crystal offset
    playerSensitivity: 0.48, // max player tilt input (radians)
    friction: 0.985, // velocity damping per frame
    warningAngle: (22 * Math.PI) / 180,
    tippingLimit: (34 * Math.PI) / 180,
    safeBoundaryRatio: 0.4, // fraction of beam width from center before failure
    beamAngle: 0,
    beamAngularVel: 0,
    orbPos: 0, // px offset from beam center
    orbVel: 0, // px/s along beam
    orbRadius: 13,
    balanceProgress: 0, // 0..1 to complete level
  };

  let currentState = GameState.MAIN_MENU;
  let level = 1;
  let score = 0;
  let levelTimer = 0;
  let stability = 100;
  let adjustmentsMade = 0;
  let lastLevelReport = null;

  // Deterministic starfield (normalized 0..1 coordinates)
  const stars = Array.from({ length: 90 }, (_, i) => ({
    x: ((i * 73.13) % 100) / 100,
    y: ((i * 41.77 + 13) % 72) / 100,
    r: 0.7 + ((i * 19) % 10) / 7,
    phase: (i * 1.37) % (Math.PI * 2),
    tint: i % 5 === 0 ? "#f2d57e" : i % 3 === 0 ? "#a5f3fc" : "#f8fafc",
  }));

  // Floating golden dome dust motes
  const dustParticles = Array.from({ length: 28 }, (_, i) => ({
    x: ((i * 37.9) % 100) / 100,
    y: ((i * 61.3 + 7) % 88) / 100,
    r: 0.9 + (i % 3) * 0.55,
    speed: 0.008 + (i % 5) * 0.003,
    phase: i * 0.9,
  }));

  // Switchables (normalized to the canvas stage)
  const switchables = [
    { id: "left", label: "A", nx: 0.23, ny: 0.72, active: false },
    { id: "center", label: "B", nx: 0.5, ny: 0.54, active: false },
    { id: "right", label: "C", nx: 0.77, ny: 0.72, active: false },
  ];

  // Platforms (normalized coordinates + dynamic angle & offsetY controlled by mosaic nodes)
  const platforms = [
    { id: "base-left", nx: 0.14, ny: 0.74, nw: 0.22, nh: 0.032, solid: true, angle: 0, offsetY: 0 },
    { id: "base-right", nx: 0.64, ny: 0.74, nw: 0.22, nh: 0.032, solid: true, angle: 0, offsetY: 0 },
    { id: "bridge-center", nx: 0.36, ny: 0.74, nw: 0.28, nh: 0.028, solid: false, poweredBy: "center", angle: 0, offsetY: 0 },
    { id: "deck-center", nx: 0.34, ny: 0.56, nw: 0.32, nh: 0.032, solid: true, angle: 0, offsetY: 0 },
    { id: "wing-left", nx: 0.18, ny: 0.42, nw: 0.16, nh: 0.026, solid: false, poweredBy: "left", angle: 0, offsetY: 0 },
    { id: "wing-right", nx: 0.66, ny: 0.42, nw: 0.16, nh: 0.026, solid: false, poweredBy: "right", angle: 0, offsetY: 0 },
  ];

  // Interactive plaster-mosaic inclinometer nodes linked to platforms
  const inclinometerNodes = [
    { id: "node-1", label: "I", nx: 0.11, ny: 0.52, targetId: "wing-left", angle: 0, offsetY: 0 },
    { id: "node-2", label: "II", nx: 0.5, ny: 0.82, targetId: "bridge-center", angle: 0, offsetY: 0 },
    { id: "node-3", label: "III", nx: 0.89, ny: 0.52, targetId: "wing-right", angle: 0, offsetY: 0 },
  ];

  let activeDragNode = null;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragStartAngle = 0;
  let dragStartOffsetY = 0;
  let hoveredNode = null;

  const soundSettings = loadSoundSettings();
  const controlSettings = loadControlSettings();
  const progress = loadProgress();

  function loadProgress() {
    try {
      const saved = JSON.parse(localStorage.getItem(PROGRESS_STORAGE_KEY));
      if (saved && typeof saved === "object") {
        return {
          unlockedLevel: Number.isFinite(saved.unlockedLevel)
            ? Math.min(MAX_LEVELS, Math.max(1, saved.unlockedLevel))
            : 1,
          completedLevels: Array.isArray(saved.completedLevels)
            ? saved.completedLevels
            : [],
          bestScore: Number.isFinite(saved.bestScore) ? saved.bestScore : 0,
        };
      }
    } catch {
      // Ignore storage errors
    }
    return { unlockedLevel: 1, completedLevels: [], bestScore: 0 };
  }

  function saveProgress() {
    try {
      localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));
    } catch {
      // Ignore storage errors
    }
  }

  function loadControlSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(CONTROL_STORAGE_KEY));
      if (saved && Number.isFinite(saved.sensitivity)) {
        return {
          sensitivity: Math.min(200, Math.max(50, saved.sensitivity)),
        };
      }
    } catch {
      // Ignore storage errors
    }
    return { sensitivity: 100 };
  }

  function saveControlSettings() {
    try {
      localStorage.setItem(CONTROL_STORAGE_KEY, JSON.stringify(controlSettings));
    } catch {
      // Ignore storage errors
    }
  }

  function getSensitivityFactor() {
    return controlSettings.sensitivity / 100;
  }

  function loadSoundSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(SOUND_STORAGE_KEY));
      if (saved && typeof saved === "object") {
        return {
          music: Boolean(saved.music),
          sfx: Boolean(saved.sfx),
          musicVolume: Number.isFinite(saved.musicVolume)
            ? Math.min(100, Math.max(0, saved.musicVolume))
            : 55,
          sfxVolume: Number.isFinite(saved.sfxVolume)
            ? Math.min(100, Math.max(0, saved.sfxVolume))
            : 75,
        };
      }
    } catch {
      // Ignore storage errors and use defaults
    }
    return { music: true, sfx: true, musicVolume: 55, sfxVolume: 75 };
  }

  // Lightweight Web Audio API synthesizer (zero external audio files)
  const audio = {
    ctx: null,
    musicGain: null,
    sfxGain: null,
    musicTimer: null,
    lastMoveSound: 0,
    lastWarnSound: 0,
  };

  function ensureAudio() {
    if (audio.ctx) {
      if (audio.ctx.state === "suspended") audio.ctx.resume().catch(() => {});
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    audio.ctx = new AC();
    audio.musicGain = audio.ctx.createGain();
    audio.sfxGain = audio.ctx.createGain();
    audio.musicGain.connect(audio.ctx.destination);
    audio.sfxGain.connect(audio.ctx.destination);
    updateAudioGains();
    startBackgroundMusic();
    return true;
  }

  function updateAudioGains() {
    if (!audio.ctx) return;
    audio.musicGain.gain.value = soundSettings.music
      ? (soundSettings.musicVolume / 100) * 0.16
      : 0;
    audio.sfxGain.gain.value = soundSettings.sfx
      ? (soundSettings.sfxVolume / 100) * 0.25
      : 0;
  }

  function playTone(freq, duration, type = "sine", dest = "sfx", startOffset = 0, vol = 0.4) {
    if (!audio.ctx) return;
    const now = audio.ctx.currentTime + startOffset;
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(dest === "music" ? audio.musicGain : audio.sfxGain);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  function startBackgroundMusic() {
    if (audio.musicTimer) return;
    // Soft Renaissance Dorian ambient arpeggio (D4, F4, A4, C5, E5)
    const notes = [293.66, 349.23, 440.0, 523.25, 440.0, 392.0, 329.63, 293.66];
    let step = 0;
    audio.musicTimer = setInterval(() => {
      if (!audio.ctx || !soundSettings.music) return;
      playTone(notes[step % notes.length], 1.1, "triangle", "music", 0, 0.35);
      step += 1;
    }, 900);
  }

  function playAdjustSfx() {
    if (!ensureAudio() || !soundSettings.sfx) return;
    playTone(520, 0.07, "square", "sfx", 0, 0.14);
  }

  function playCrystalMoveSfx() {
    const now = performance.now();
    if (now - audio.lastMoveSound < 240) return;
    if (!ensureAudio() || !soundSettings.sfx) return;
    audio.lastMoveSound = now;
    playTone(880 + Math.abs(physics.orbVel) * 2, 0.09, "sine", "sfx", 0, 0.1);
  }

  function playWarningSfx() {
    const now = performance.now();
    if (now - audio.lastWarnSound < 700) return;
    if (!ensureAudio() || !soundSettings.sfx) return;
    audio.lastWarnSound = now;
    playTone(240, 0.14, "sawtooth", "sfx", 0, 0.18);
  }

  function playLevelCompleteSfx() {
    if (!ensureAudio() || !soundSettings.sfx) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      playTone(f, 0.38, "triangle", "sfx", i * 0.11, 0.32);
    });
  }

  function saveSoundSettings() {
    updateAudioGains();
    try {
      localStorage.setItem(SOUND_STORAGE_KEY, JSON.stringify(soundSettings));
    } catch {
      // Ignore storage errors
    }
  }

  function isSwitchActive(id) {
    const sw = switchables.find((s) => s.id === id);
    return sw ? sw.active : false;
  }

  function resetSwitchables() {
    for (const sw of switchables) sw.active = false;
  }

  function resetNodes() {
    for (const node of inclinometerNodes) {
      node.angle = 0;
      node.offsetY = 0;
      syncNodeToPlatform(node);
    }
    activeDragNode = null;
  }

  function resetPhysics() {
    physics.beamAngle = 0;
    physics.beamAngularVel = 0;
    physics.orbPos = (Math.random() > 0.5 ? 1 : -1) * 18;
    physics.orbVel = 0;
    physics.balanceProgress = 0;
    levelTimer = 0;
    stability = 100;
    adjustmentsMade = 0;
    crystalShards = [];
    crystalBroken = false;
    failureReason = "";
    debrisList = [];
    debrisCooldown = 2.8;
    angle = 0;
    targetAngle = 0;
  }

  function shatterCrystal(reason) {
    if (crystalBroken) return;
    crystalBroken = true;
    failureReason = reason;

    const deck = platforms.find((p) => p.id === "deck-center");
    const cx = deck ? width * (deck.nx + deck.nw / 2) : width / 2;
    const cy = deck ? height * (deck.ny + deck.nh / 2) + (deck.offsetY || 0) : height * 0.56;
    const worldX = cx + Math.cos(physics.beamAngle) * physics.orbPos;
    const worldY = cy + Math.sin(physics.beamAngle) * physics.orbPos - 14;

    crystalShards = Array.from({ length: 14 }, (_, i) => {
      const a = (i / 14) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const speed = 70 + Math.random() * 140;
      return {
        x: worldX,
        y: worldY,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed - 60,
        size: 4 + Math.random() * 5,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 8,
        alpha: 1,
        color: i % 2 === 0 ? "#a5f3fc" : "#f2d57e",
      };
    });

    setState(GameState.GAME_OVER);
  }

  function syncNodeToPlatform(node) {
    const plat = platforms.find((p) => p.id === node.targetId);
    if (!plat) return;
    plat.angle = node.angle;
    plat.offsetY = node.offsetY;
  }

  function createButton(label, variant, onClick) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `btn btn-${variant}`;
    btn.textContent = label;
    btn.addEventListener("click", onClick);
    return btn;
  }

  function isBeginnerLevel() {
    return level === 1;
  }

  function getActiveNodes() {
    return isBeginnerLevel()
      ? inclinometerNodes.filter((n) => n.id === "node-2")
      : inclinometerNodes;
  }

  function getLevelTimeLimit() {
    if (isBeginnerLevel()) return Infinity;
    if (level === 2) return 45;
    if (level === 3) return 30;
    if (level === 4) return 28;
    return 24;
  }

  function formatTimer(seconds) {
    if (isBeginnerLevel()) return "∞ Practice";
    const remaining = Math.max(0, getLevelTimeLimit() - seconds);
    const mins = Math.floor(remaining / 60);
    const secs = Math.floor(remaining % 60);
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function updateHud() {
    hudLevel.textContent = `${level} / ${MAX_LEVELS}`;
    hudScore.textContent = `Score: ${score}`;
    hudTimer.textContent = formatTimer(levelTimer);

    const roundedPos = Math.round(physics.orbPos);
    hudCrystalPos.textContent = `${roundedPos > 0 ? "+" : ""}${roundedPos}px`;

    const balanceNorm = Math.max(
      -1,
      Math.min(1, physics.beamAngle / physics.tippingLimit)
    );
    hudBalancePin.style.left = `${50 + balanceNorm * 48}%`;
    hudBalancePin.style.background =
      Math.abs(physics.beamAngle) >= physics.warningAngle ? "#f87171" : "#38bdf8";

    const plasterPct = Math.round(physics.balanceProgress * 100);
    hudPlasterText.textContent = `${plasterPct}%`;
    hudPlasterBar.style.width = `${plasterPct}%`;

    const stabPct = Math.round(stability);
    hudStabilityText.textContent = `${stabPct}%`;
    hudStabilityBar.style.width = `${stabPct}%`;
    hudStabilityBar.style.background =
      stabPct > 55 ? "#34d399" : stabPct > 25 ? "#fbbf24" : "#f87171";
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
      ["Keyboard", "A / D or Left / Right to tilt the inclinometer."],
      ["Nodes", "Drag plaster-mosaic nodes (I, II, III) to adjust angle & height."],
      ["Reset", "Press R or double-click a node to level it."],
      ["Pause", "Press P or Escape during play to open the menu."],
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
      message: "Master the dome scaffolding and celestial dial.",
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
    volLabel.textContent = "Music Volume";

    const volWrap = document.createElement("div");
    volWrap.className = "volume-control";
    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = "0";
    slider.max = "100";
    slider.value = String(soundSettings.musicVolume);
    slider.setAttribute("aria-label", "Music Volume");

    const volValue = document.createElement("span");
    volValue.className = "volume-value";
    volValue.textContent = `${soundSettings.musicVolume}%`;

    slider.addEventListener("input", () => {
      soundSettings.musicVolume = Number(slider.value);
      volValue.textContent = `${soundSettings.musicVolume}%`;
      saveSoundSettings();
    });

    volWrap.append(slider, volValue);
    volumeRow.append(volLabel, volWrap);

    const sfxVolRow = document.createElement("div");
    sfxVolRow.className = "setting-row";
    const sfxVolLabel = document.createElement("span");
    sfxVolLabel.className = "setting-label";
    sfxVolLabel.textContent = "SFX Volume";

    const sfxVolWrap = document.createElement("div");
    sfxVolWrap.className = "volume-control";
    const sfxVolSlider = document.createElement("input");
    sfxVolSlider.type = "range";
    sfxVolSlider.min = "0";
    sfxVolSlider.max = "100";
    sfxVolSlider.value = String(soundSettings.sfxVolume);
    sfxVolSlider.setAttribute("aria-label", "SFX Volume");

    const sfxVolValue = document.createElement("span");
    sfxVolValue.className = "volume-value";
    sfxVolValue.textContent = `${soundSettings.sfxVolume}%`;

    sfxVolSlider.addEventListener("input", () => {
      soundSettings.sfxVolume = Number(sfxVolSlider.value);
      sfxVolValue.textContent = `${soundSettings.sfxVolume}%`;
      saveSoundSettings();
    });

    sfxVolWrap.append(sfxVolSlider, sfxVolValue);
    sfxVolRow.append(sfxVolLabel, sfxVolWrap);

    const sensRow = document.createElement("div");
    sensRow.className = "setting-row";
    const sensLabel = document.createElement("span");
    sensLabel.className = "setting-label";
    sensLabel.textContent = "Sensitivity";

    const sensWrap = document.createElement("div");
    sensWrap.className = "volume-control";
    const sensSlider = document.createElement("input");
    sensSlider.type = "range";
    sensSlider.min = "50";
    sensSlider.max = "200";
    sensSlider.step = "5";
    sensSlider.value = String(controlSettings.sensitivity);
    sensSlider.setAttribute("aria-label", "Control Sensitivity");

    const sensValue = document.createElement("span");
    sensValue.className = "volume-value";
    sensValue.textContent = `${controlSettings.sensitivity}%`;

    sensSlider.addEventListener("input", () => {
      controlSettings.sensitivity = Number(sensSlider.value);
      sensValue.textContent = `${controlSettings.sensitivity}%`;
      saveControlSettings();
    });

    sensWrap.append(sensSlider, sensValue);
    sensRow.append(sensLabel, sensWrap);

    container.append(musicRow, sfxRow, volumeRow, sfxVolRow, sensRow);

    renderOverlay({
      eyebrow: "Acoustics & Controls",
      title: "Settings",
      message: "Tune audio levels and inclinometer sensitivity.",
      body: container,
      buttons: [
        createButton("Back", "primary", () =>
          setState(
            currentState === GameState.PAUSED
              ? GameState.PAUSED
              : GameState.MAIN_MENU
          )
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

  function openLevelSelect() {
    const levelInfo = [
      { num: 1, name: "Beginner Scaffold", desc: "1 node • Gentle tilt • ∞ Practice" },
      { num: 2, name: "Shifting Weights", desc: "3 nodes • Moving loads • 45s timer" },
      { num: 3, name: "Grand Network", desc: "Dual crystals • Instability • 30s" },
      { num: 4, name: "Celestial Steep", desc: "Steeper slopes • Rapid debris • 28s" },
      { num: 5, name: "Master Astrolabe", desc: "Max challenge • Moving obstacles • 24s" },
    ];

    const buttons = levelInfo.map((info) => {
      const isUnlocked = info.num <= progress.unlockedLevel;
      const isDone = progress.completedLevels.includes(info.num);
      const badge = isDone ? " ✓" : isUnlocked ? "" : " (Locked)";
      const btn = createButton(
        `Level ${info.num}: ${info.name}${badge}`,
        isUnlocked ? "secondary" : "secondary",
        () => {
          if (!isUnlocked) return;
          level = info.num;
          score = 0;
          restartLevel();
        }
      );
      btn.disabled = !isUnlocked;
      btn.title = info.desc;
      if (!isUnlocked) btn.style.opacity = "0.45";
      return btn;
    });

    buttons.push(
      createButton("Back to Menu", "primary", () =>
        setState(GameState.MAIN_MENU)
      )
    );

    renderOverlay({
      eyebrow: `Unlocked ${progress.unlockedLevel} / ${MAX_LEVELS} • Best: ${progress.bestScore}`,
      title: "Select Level",
      message: "Choose an unlocked chamber to enter.",
      buttons,
    });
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
            createButton("Select Level", "secondary", openLevelSelect),
            createButton("Instructions", "secondary", openInstructions),
            createButton("Sound Settings", "secondary", openSoundSettings),
          ],
        });
        break;

      case GameState.PLAYING:
        hud.hidden = false;
        stateOverlay.hidden = true;
        statusText.textContent = "Playing — Click switches A, B, C";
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
            createButton("Settings", "secondary", openSoundSettings),
            createButton("Main Menu", "secondary", () =>
              setState(GameState.MAIN_MENU)
            ),
          ],
        });
        break;

      case GameState.LEVEL_COMPLETE: {
        hud.hidden = true;
        statusText.textContent = "Level Completed";
        const r = lastLevelReport;
        const msg = r
          ? `Grade ${r.grade} • +${r.total} pts (Balance ${r.balancePts}, Time ${r.timePts}, Stability ${r.stabilityPts}, Adjust ${r.adjustPts})`
          : `Current score: ${score}. Prepare for the next chamber.`;
        renderOverlay({
          eyebrow: r ? `Performance Grade: ${r.grade}` : "Equilibrium Achieved",
          title: `Level ${level} Completed`,
          message: msg,
          buttons: [
            createButton("Next Level", "primary", nextLevel),
            createButton("Main Menu", "secondary", () =>
              setState(GameState.MAIN_MENU)
            ),
          ],
        });
        break;
      }

      case GameState.GAME_OVER:
        hud.hidden = true;
        statusText.textContent = "Crystal Shattered";
        renderOverlay({
          eyebrow: failureReason || "Alignment Lost",
          title: "Game Over",
          message: `The fragile crystal was lost on Level ${level}. Score: ${score}.`,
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
          message: `Congratulations, you have mastered the Fresco Inclinometer! All ${MAX_LEVELS} chambers cleared — Final score: ${score}.`,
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
    resetSwitchables();
    resetNodes();
    resetPhysics();
    setState(GameState.PLAYING);
  }

  function restartLevel() {
    pressedKeys.clear();
    for (const p of platforms) {
      p.angle = 0;
      p.offsetY = 0;
    }
    resetSwitchables();
    resetNodes();
    resetPhysics();
    setState(GameState.PLAYING);
  }

  function calculateLevelReport() {
    const accuracyRatio = Math.max(
      0,
      1 - Math.abs(physics.beamAngle) / physics.tippingLimit
    );
    const balancePts = Math.round(accuracyRatio * 300);

    const limit = getLevelTimeLimit();
    const timeBonusRatio = Number.isFinite(limit)
      ? Math.max(0, (limit - levelTimer) / limit)
      : 0.7;
    const timePts = Math.round(timeBonusRatio * 250);

    const stabilityPts = Math.round((stability / 100) * 300);
    const adjustPts = Math.min(150, adjustmentsMade * 15);
    const total = balancePts + timePts + stabilityPts + adjustPts;
    const grade =
      total >= 850 ? "S" : total >= 700 ? "A" : total >= 500 ? "B" : "C";

    return { balancePts, timePts, stabilityPts, adjustPts, total, grade };
  }

  function completeLevel() {
    playLevelCompleteSfx();
    lastLevelReport = calculateLevelReport();
    score += lastLevelReport.total;
    if (!progress.completedLevels.includes(level)) {
      progress.completedLevels.push(level);
    }
    progress.unlockedLevel = Math.min(
      MAX_LEVELS,
      Math.max(progress.unlockedLevel, level + 1)
    );
    progress.bestScore = Math.max(progress.bestScore, score);
    saveProgress();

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

  // Visually distinct theme palette for each of the 5 levels
  const LEVEL_THEMES = {
    1: { skyTop: "#050711", skyMid: "#0d1228", skyBot: "#181426", nebA: "rgba(56, 189, 248, 0.14)", nebB: "rgba(212, 175, 55, 0.12)", planetX: 0.8 },
    2: { skyTop: "#0c0805", skyMid: "#1e1610", skyBot: "#241712", nebA: "rgba(245, 158, 11, 0.16)", nebB: "rgba(180, 83, 9, 0.12)", planetX: 0.22 },
    3: { skyTop: "#04110f", skyMid: "#0b2421", skyBot: "#102124", nebA: "rgba(16, 185, 129, 0.16)", nebB: "rgba(56, 189, 248, 0.12)", planetX: 0.78 },
    4: { skyTop: "#14060a", skyMid: "#290c14", skyBot: "#211018", nebA: "rgba(239, 68, 68, 0.16)", nebB: "rgba(212, 175, 55, 0.14)", planetX: 0.2 },
    5: { skyTop: "#0a0516", skyMid: "#1b0d33", skyBot: "#161129", nebA: "rgba(168, 85, 247, 0.18)", nebB: "rgba(242, 213, 126, 0.16)", planetX: 0.5 },
  };

  function drawSpaceBackground() {
    const theme = LEVEL_THEMES[level] || LEVEL_THEMES[1];
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, theme.skyTop);
    sky.addColorStop(0.5, theme.skyMid);
    sky.addColorStop(1, theme.skyBot);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    // Subtle cosmic nebula glows
    const nebulaA = ctx.createRadialGradient(
      width * 0.2,
      height * 0.22,
      10,
      width * 0.2,
      height * 0.22,
      Math.max(width, height) * 0.42
    );
    nebulaA.addColorStop(0, theme.nebA);
    nebulaA.addColorStop(0.6, "rgba(67, 56, 202, 0.05)");
    nebulaA.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = nebulaA;
    ctx.fillRect(0, 0, width, height);

    const nebulaB = ctx.createRadialGradient(
      width * 0.82,
      height * 0.28,
      10,
      width * 0.82,
      height * 0.28,
      Math.max(width, height) * 0.36
    );
    nebulaB.addColorStop(0, theme.nebB);
    nebulaB.addColorStop(0.65, "rgba(124, 58, 237, 0.05)");
    nebulaB.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = nebulaB;
    ctx.fillRect(0, 0, width, height);

    // Twinkling stars
    for (const s of stars) {
      const alpha = 0.45 + 0.45 * Math.sin(time * 1.4 + s.phase);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.tint;
      ctx.beginPath();
      ctx.arc(s.x * width, s.y * height, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Distant ringed planet visible through the dome sky
    const px = width * theme.planetX;
    const py = height * 0.2;
    const pr = Math.min(width, height) * 0.055;
    ctx.save();
    ctx.translate(px, py);
    const planetGrad = ctx.createRadialGradient(-pr * 0.3, -pr * 0.3, pr * 0.1, 0, 0, pr);
    planetGrad.addColorStop(0, "#f2d57e");
    planetGrad.addColorStop(0.55, "#5b4a78");
    planetGrad.addColorStop(1, "#1a1730");
    ctx.fillStyle = planetGrad;
    ctx.beginPath();
    ctx.arc(0, 0, pr, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(-0.28);
    ctx.strokeStyle = "rgba(242, 213, 126, 0.45)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, pr * 1.85, pr * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawMosaicBand(y, bandHeight) {
    const tileW = 28;
    const cols = Math.ceil(width / tileW) + 1;

    ctx.save();
    ctx.fillStyle = "#1d1a26";
    ctx.fillRect(0, y, width, bandHeight);

    ctx.strokeStyle = "rgba(212, 175, 55, 0.65)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.moveTo(0, y + bandHeight);
    ctx.lineTo(width, y + bandHeight);
    ctx.stroke();

    const colors = ["#d4af37", "#1e3a8a", "#9a3412", "#0284c7"];
    for (let i = 0; i < cols; i++) {
      const cx = i * tileW + tileW / 2;
      const cy = y + bandHeight / 2;
      const r = Math.min(tileW, bandHeight) * 0.34;

      ctx.fillStyle = colors[i % colors.length];
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy);
      ctx.lineTo(cx, cy + r);
      ctx.lineTo(cx - r, cy);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#f2d57e";
      ctx.shadowColor = i % 2 === 0 ? "#f2d57e" : "#38bdf8";
      ctx.shadowBlur = 4 + 4 * Math.sin(time * 2.2 + i * 0.6);
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  function drawRenaissanceDome() {
    const cx = width / 2;
    const baseY = height * 0.9;
    const rx = width * 0.48;
    const ry = height * 0.8;

    // Outer vaulted shell
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, baseY, rx, ry, 0, Math.PI, 0, false);
    ctx.lineTo(cx + rx, height);
    ctx.lineTo(cx - rx, height);
    ctx.closePath();
    ctx.fillStyle = "rgba(24, 21, 34, 0.45)";
    ctx.fill();

    // Inner ribbed arches
    const ribs = 6;
    ctx.strokeStyle = "rgba(212, 175, 55, 0.26)";
    ctx.lineWidth = 2;
    for (let i = 0; i <= ribs; i++) {
      const t = i / ribs;
      const ribRx = rx * (0.28 + 0.72 * t);
      ctx.beginPath();
      ctx.ellipse(cx, baseY, ribRx, ry * 0.96, 0, Math.PI, 0, false);
      ctx.stroke();
    }

    // Concentric dome rings
    for (const frac of [0.35, 0.58, 0.8]) {
      ctx.strokeStyle = "rgba(212, 175, 55, 0.22)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(cx, baseY, rx * frac, ry * frac, 0, Math.PI, 0, false);
      ctx.stroke();
    }

    // Primary golden arch rim
    ctx.strokeStyle = "rgba(212, 175, 55, 0.72)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(cx, baseY, rx, ry, 0, Math.PI, 0, false);
    ctx.stroke();

    // Decorative oculus at the dome crown
    const oculusY = baseY - ry;
    const oculusR = Math.min(width, height) * 0.085;
    ctx.fillStyle = "rgba(5, 7, 17, 0.7)";
    ctx.beginPath();
    ctx.arc(cx, oculusY + oculusR * 0.4, oculusR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#d4af37";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Lower mosaic frieze
    drawMosaicBand(height * 0.9, height * 0.1);
    ctx.restore();
  }

  function drawScaffoldingAndPlatforms() {
    const floorY = height * 0.9;

    // Vertical scaffolding struts & X cross-bracing
    const struts = [0.16, 0.34, 0.66, 0.84];
    ctx.save();
    for (const sx of struts) {
      const x = width * sx;
      ctx.strokeStyle = "rgba(180, 140, 78, 0.45)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x, height * 0.38);
      ctx.lineTo(x, floorY);
      ctx.stroke();
    }

    // Cross-bracing bays
    const bays = [
      [0.16, 0.34, 0.56, 0.74],
      [0.66, 0.84, 0.56, 0.74],
      [0.16, 0.34, 0.74, 0.9],
      [0.66, 0.84, 0.74, 0.9],
    ];
    ctx.strokeStyle = "rgba(212, 175, 55, 0.25)";
    ctx.lineWidth = 1.5;
    for (const [x1, x2, y1, y2] of bays) {
      ctx.beginPath();
      ctx.moveTo(width * x1, height * y1);
      ctx.lineTo(width * x2, height * y2);
      ctx.moveTo(width * x2, height * y1);
      ctx.lineTo(width * x1, height * y2);
      ctx.stroke();
    }

    // Platforms (supporting angle & vertical position from connected mosaic nodes)
    for (const p of platforms) {
      const px = width * p.nx;
      const py = height * p.ny + (p.offsetY || 0);
      const pw = width * p.nw;
      const ph = Math.max(10, height * p.nh);
      const cx = px + pw / 2;
      const cy = py + ph / 2;
      const active = p.solid || isSwitchActive(p.poweredBy);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(p.angle || 0);

      if (active) {
        const grad = ctx.createLinearGradient(0, -ph / 2, 0, ph / 2);
        if (p.solid) {
          grad.addColorStop(0, "#7c5c38");
          grad.addColorStop(1, "#3f2c1a");
        } else {
          grad.addColorStop(0, "rgba(56, 189, 248, 0.9)");
          grad.addColorStop(1, "rgba(2, 132, 199, 0.65)");
        }
        ctx.fillStyle = grad;
        ctx.fillRect(-pw / 2, -ph / 2, pw, ph);

        ctx.strokeStyle = p.solid ? "#d4af37" : "#a5f3fc";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-pw / 2, -ph / 2, pw, ph);
      } else {
        // Holographic dashed outline when unpowered
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-pw / 2, -ph / 2, pw, ph);
        ctx.setLineDash([]);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  function drawInclinometerNodes() {
    const r = Math.max(20, Math.min(width, height) * 0.036);

    // Multi-node network cross-links (Level 3)
    if (level >= 3) {
      const [n1, n2, n3] = inclinometerNodes;
      const links = [
        [n1, n2],
        [n2, n3],
        [n1, n3],
      ];
      ctx.save();
      ctx.strokeStyle = "rgba(56, 189, 248, 0.28)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 6]);
      for (const [a, b] of links) {
        ctx.beginPath();
        ctx.moveTo(width * a.nx, height * a.ny);
        ctx.lineTo(width * b.nx, height * b.ny);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    for (const node of getActiveNodes()) {
      const nx = width * node.nx;
      const ny = height * node.ny;
      const plat = platforms.find((p) => p.id === node.targetId);
      const isActive = activeDragNode === node;
      const isHover = hoveredNode === node;

      // Energy conduit linking node to connected platform
      if (plat) {
        const tx = width * (plat.nx + plat.nw / 2);
        const ty = height * (plat.ny + plat.nh / 2) + (plat.offsetY || 0);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(nx, ny);
        ctx.lineTo(tx, ty);
        ctx.strokeStyle = isActive
          ? "rgba(56, 189, 248, 0.85)"
          : "rgba(212, 175, 55, 0.35)";
        ctx.lineWidth = isActive ? 2.5 : 1.5;
        ctx.setLineDash([5, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      ctx.save();
      ctx.translate(nx, ny);

      // Outer mosaic ring glow
      if (isActive || isHover) {
        ctx.beginPath();
        ctx.arc(0, 0, r + 7, 0, Math.PI * 2);
        ctx.fillStyle = isActive
          ? "rgba(56, 189, 248, 0.25)"
          : "rgba(242, 213, 126, 0.18)";
        ctx.fill();
      }

      // Plaster-mosaic medallion outer tile ring
      const tiles = 12;
      const tileColors = ["#d4af37", "#1e3a8a", "#9a3412", "#0284c7"];
      for (let i = 0; i < tiles; i++) {
        const a0 = (i / tiles) * Math.PI * 2;
        const a1 = ((i + 1) / tiles) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(0, 0, r, a0, a1);
        ctx.arc(0, 0, r * 0.76, a1, a0, true);
        ctx.closePath();
        ctx.fillStyle = tileColors[i % tileColors.length];
        ctx.fill();
      }

      // Inner aged ivory plaster disc
      const plaster = ctx.createRadialGradient(-r * 0.2, -r * 0.2, 2, 0, 0, r * 0.76);
      plaster.addColorStop(0, "#f5ecd7");
      plaster.addColorStop(0.7, "#d9ccb0");
      plaster.addColorStop(1, "#a89878");
      ctx.fillStyle = plaster;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.76, 0, Math.PI * 2);
      ctx.fill();

      // Gold rim
      ctx.strokeStyle = isActive ? "#38bdf8" : "#d4af37";
      ctx.lineWidth = isActive ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();

      // Rotating inclinometer needle
      ctx.save();
      ctx.rotate(node.angle);
      ctx.strokeStyle = "#0284c7";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-r * 0.62, 0);
      ctx.lineTo(r * 0.62, 0);
      ctx.stroke();
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Roman numeral label
      ctx.fillStyle = "#2b2114";
      ctx.font = "700 10px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(node.label, 0, -r * 0.36);

      ctx.restore();

      // Live readout below node when active or hovered
      if (isActive || isHover) {
        const deg = ((node.angle * 180) / Math.PI).toFixed(0);
        const dy = Math.round(-node.offsetY);
        ctx.save();
        ctx.fillStyle = "#f2d57e";
        ctx.font = "600 11px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(`${deg}°  Δ${dy}px`, nx, ny + r + 15);
        ctx.restore();
      }
    }
  }

  function drawSwitchables() {
    for (const sw of switchables) {
      const x = width * sw.nx;
      const y = height * sw.ny;
      const r = 13;

      ctx.save();
      // Pedestal
      ctx.fillStyle = "#2b2533";
      ctx.fillRect(x - 10, y + 6, 20, 12);

      // Glow aura
      ctx.beginPath();
      ctx.arc(x, y, r + 6, 0, Math.PI * 2);
      ctx.fillStyle = sw.active
        ? "rgba(56, 189, 248, 0.25)"
        : "rgba(212, 175, 55, 0.16)";
      ctx.fill();

      // Switch orb
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = sw.active ? "#38bdf8" : "#3a3140";
      ctx.fill();
      ctx.strokeStyle = sw.active ? "#f8fafc" : "#d4af37";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Label
      ctx.fillStyle = sw.active ? "#0b0d14" : "#f2d57e";
      ctx.font = "700 12px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(sw.label, x, y + 0.5);
      ctx.restore();
    }
  }

  function drawInclinometerDial() {
    const cx = width / 2;
    const cy = height * 0.27;
    const radius = Math.min(width, height) * 0.13;

    ctx.save();
    ctx.translate(cx, cy);

    ctx.strokeStyle = "rgba(212, 175, 55, 0.65)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();

    for (let deg = 0; deg < 360; deg += 30) {
      const rad = (deg * Math.PI) / 180;
      const isMajor = deg % 90 === 0;
      const inner = radius - (isMajor ? 9 : 5);
      ctx.strokeStyle = isMajor ? "#f2d57e" : "rgba(212, 175, 55, 0.45)";
      ctx.lineWidth = isMajor ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(Math.cos(rad) * inner, Math.sin(rad) * inner);
      ctx.lineTo(Math.cos(rad) * radius, Math.sin(rad) * radius);
      ctx.stroke();
    }

    ctx.rotate(angle);
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-radius * 0.78, 0);
    ctx.lineTo(radius * 0.78, 0);
    ctx.stroke();

    ctx.fillStyle = "#f2d57e";
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const degrees = ((angle * 180) / Math.PI).toFixed(1);
    ctx.fillStyle = "#f6efe2";
    ctx.font = "600 13px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText(`${degrees}°`, cx, cy + radius + 18);
  }

  function drawBalanceOrb() {
    const deck = platforms.find((p) => p.id === "deck-center");
    if (!deck) return;

    const beamW = width * deck.nw;
    const beamH = Math.max(10, height * deck.nh);
    const cx = width * (deck.nx + deck.nw / 2);
    const cy = height * (deck.ny + deck.nh / 2) + (deck.offsetY || 0);
    const safeBoundary = beamW * physics.safeBoundaryRatio;
    const absAngle = Math.abs(physics.beamAngle);
    const nearEdge = Math.abs(physics.orbPos) >= safeBoundary * 0.78;
    const isDanger = absAngle >= physics.warningAngle || nearEdge;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(physics.beamAngle);

    // Safe equilibrium zone in the center of the beam
    const zoneW = beamW * 0.22;
    ctx.fillStyle = "rgba(56, 189, 248, 0.22)";
    ctx.fillRect(-zoneW / 2, -beamH / 2 - 4, zoneW, 4);

    // Animated plaster drying sheen across beam top surface
    const dryingPulse = 0.5 + 0.5 * Math.sin(time * (2.5 + physics.balanceProgress * 5));
    const dryColor =
      stability > 55
        ? `rgba(245, 236, 215, ${0.28 + dryingPulse * 0.18})`
        : stability > 25
        ? `rgba(251, 191, 36, ${0.35 + dryingPulse * 0.25})`
        : `rgba(248, 113, 113, ${0.42 + dryingPulse * 0.3})`;
    ctx.fillStyle = dryColor;
    ctx.fillRect(-beamW / 2, -beamH / 2, beamW * physics.balanceProgress, 4);

    // Safe boundary brackets on the beam
    ctx.strokeStyle = isDanger ? "#f87171" : "rgba(242, 213, 126, 0.85)";
    ctx.lineWidth = 2;
    for (const side of [-1, 1]) {
      const bx = side * safeBoundary;
      ctx.beginPath();
      ctx.moveTo(bx, -beamH / 2 - 16);
      ctx.lineTo(bx, -beamH / 2 + 2);
      ctx.stroke();
    }

    // Draw shifting bronze counterweight beneath central beam (Levels 2+)
    if (!isBeginnerLevel()) {
      const weightSpan = beamW * 0.34;
      const weightX = Math.sin(time * (0.9 + level * 0.2)) * weightSpan;
      const weightY = beamH / 2 + 8;

      ctx.save();
      ctx.strokeStyle = "rgba(212, 175, 55, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-weightSpan, weightY);
      ctx.lineTo(weightSpan, weightY);
      ctx.stroke();

      ctx.fillStyle = "#b45309";
      ctx.strokeStyle = "#f2d57e";
      ctx.lineWidth = 1.5;
      ctx.fillRect(weightX - 10, weightY - 6, 20, 12);
      ctx.strokeRect(weightX - 10, weightY - 6, 20, 12);
      ctx.restore();
    }

    if (!crystalBroken) {
      const ox = physics.orbPos;
      const oy = -beamH / 2 - physics.orbRadius - 2;

      // Balance progress halo
      if (physics.balanceProgress > 0) {
        ctx.beginPath();
        ctx.arc(
          ox,
          oy,
          physics.orbRadius + 7,
          -Math.PI / 2,
          -Math.PI / 2 + physics.balanceProgress * Math.PI * 2
        );
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      // Fragile faceted crystal payload
      const r = physics.orbRadius;
      ctx.save();
      ctx.translate(ox, oy);

      // Glow aura
      ctx.beginPath();
      ctx.arc(0, 0, r + 5, 0, Math.PI * 2);
      ctx.fillStyle = isDanger
        ? "rgba(248, 113, 113, 0.24)"
        : "rgba(56, 189, 248, 0.2)";
      ctx.fill();

      // Diamond outer silhouette
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.25);
      ctx.lineTo(r * 0.9, -r * 0.15);
      ctx.lineTo(0, r * 1.15);
      ctx.lineTo(-r * 0.9, -r * 0.15);
      ctx.closePath();

      const crystalGrad = ctx.createLinearGradient(-r, -r, r, r);
      crystalGrad.addColorStop(0, isDanger ? "#fecaca" : "#e0f2fe");
      crystalGrad.addColorStop(0.5, isDanger ? "#ef4444" : "#38bdf8");
      crystalGrad.addColorStop(1, isDanger ? "#7f1d1d" : "#0e7490");
      ctx.fillStyle = crystalGrad;
      ctx.fill();

      ctx.strokeStyle = isDanger ? "#fee2e2" : "#f2d57e";
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Inner crystal facet line
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.25);
      ctx.lineTo(0, r * 1.15);
      ctx.moveTo(-r * 0.9, -r * 0.15);
      ctx.lineTo(r * 0.9, -r * 0.15);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();

      // Secondary harmonic crystal on the final challenge (Level 3)
      if (level >= 3) {
        const ox2 = -physics.orbPos * 0.65;
        const r2 = r * 0.72;
        ctx.save();
        ctx.translate(ox2, -beamH / 2 - r2 - 2);
        ctx.beginPath();
        ctx.moveTo(0, -r2 * 1.2);
        ctx.lineTo(r2 * 0.85, -r2 * 0.1);
        ctx.lineTo(0, r2 * 1.1);
        ctx.lineTo(-r2 * 0.85, -r2 * 0.1);
        ctx.closePath();
        ctx.fillStyle = "rgba(242, 213, 126, 0.85)";
        ctx.fill();
        ctx.strokeStyle = "#a5f3fc";
        ctx.lineWidth = 1.25;
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.restore();

    // Beginner-friendly directional arrows & step-by-step instruction (Level 1)
    if (isBeginnerLevel() && currentState === GameState.PLAYING && !crystalBroken) {
      const pulse = 0.55 + 0.45 * Math.sin(time * 5);
      const arrowY = cy + 36;
      const offset = physics.orbPos;

      ctx.save();
      ctx.font = "700 22px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      // Highlight which arrow guides the crystal back to center
      if (offset > beamW * 0.08) {
        ctx.fillStyle = `rgba(56, 189, 248, ${pulse})`;
        ctx.fillText("←", cx - beamW * 0.28, arrowY);
      } else if (offset < -beamW * 0.08) {
        ctx.fillStyle = `rgba(56, 189, 248, ${pulse})`;
        ctx.fillText("→", cx + beamW * 0.28, arrowY);
      }

      // Dynamic step-by-step instruction text
      let stepText = "Step 1/3: Use ← / → (or A / D) to tilt gently.";
      if (Math.abs(physics.beamAngle) > 0.03 && Math.abs(offset) > beamW * 0.11) {
        stepText = "Step 2/3: Guide the crystal into the glowing center zone.";
      } else if (Math.abs(offset) <= beamW * 0.11) {
        stepText = "Step 3/3: Hold steady until Plaster Drying reaches 100%!";
      }

      ctx.fillStyle = "#f2d57e";
      ctx.font = "600 13px system-ui, -apple-system, sans-serif";
      ctx.fillText(stepText, cx, cy + 62);
      ctx.restore();
    }

    // Draw crystal shatter shards if broken
    for (const shard of crystalShards) {
      if (shard.alpha <= 0) continue;
      ctx.save();
      ctx.translate(shard.x, shard.y);
      ctx.rotate(shard.rot);
      ctx.globalAlpha = shard.alpha;
      ctx.fillStyle = shard.color;
      ctx.beginPath();
      ctx.moveTo(0, -shard.size);
      ctx.lineTo(shard.size * 0.7, 0);
      ctx.lineTo(0, shard.size);
      ctx.lineTo(-shard.size * 0.7, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function updateShards(dt) {
    for (const shard of crystalShards) {
      shard.vy += 420 * dt;
      shard.x += shard.vx * dt;
      shard.y += shard.vy * dt;
      shard.rot += shard.vrot * dt;
      shard.alpha = Math.max(0, shard.alpha - dt * 0.85);
    }
  }

  function updatePhysics(dt) {
    const deck = platforms.find((p) => p.id === "deck-center");
    if (!deck) return;

    const beamW = width * deck.nw;
    const beamHalfW = beamW / 2;
    const safeBoundary = beamW * physics.safeBoundaryRatio;
    const beginner = isBeginnerLevel();
    const levelScale = beginner ? 0.55 : 1 + (level - 1) * 0.25;
    const maxTilt = beginner ? (14 * Math.PI) / 180 : physics.playerSensitivity;

    // Keyboard tilt adjustment (smooth & responsive)
    const sens = getSensitivityFactor();
    const tiltLeft =
      pressedKeys.has("ArrowLeft") || pressedKeys.has("a") || pressedKeys.has("A");
    const tiltRight =
      pressedKeys.has("ArrowRight") || pressedKeys.has("d") || pressedKeys.has("D");

    if (tiltLeft || tiltRight) {
      const dir = (tiltRight ? 1 : 0) - (tiltLeft ? 1 : 0);
      targetAngle = Math.max(
        -maxTilt,
        Math.min(maxTilt, targetAngle + dir * (beginner ? 0.75 : 1.15) * sens * dt)
      );
    }

    // Connected wing node coupling + shifting weight + alternating slope (Levels 2+)
    const wingNodeTorque = beginner
      ? 0
      : (inclinometerNodes[0].angle + inclinometerNodes[2].angle) * 1.35;
    const shiftingWeightTorque = beginner
      ? 0
      : Math.sin(time * (0.9 + level * 0.2)) * (0.55 * levelScale);
    const alternatingSlopeTorque = beginner
      ? 0
      : Math.cos(time * (0.55 + level * 0.15)) * (0.35 * levelScale);

    // Subtle moving scaffold sections (Levels 2+)
    if (!beginner) {
      const leftBase = platforms.find((p) => p.id === "base-left");
      const rightBase = platforms.find((p) => p.id === "base-right");
      const bob = Math.sin(time * (1.1 + level * 0.2)) * 10;
      if (leftBase) leftBase.offsetY = bob;
      if (rightBase) rightBase.offsetY = -bob;
    }

    const steerTarget = Math.max(-maxTilt, Math.min(maxTilt, targetAngle));
    const springTorque = (steerTarget - physics.beamAngle) * 5.2 * sens;
    const orbTorque =
      physics.orbPos * physics.balanceSensitivity * levelScale * 1.4;

    physics.beamAngularVel +=
      (springTorque +
        orbTorque +
        wingNodeTorque +
        shiftingWeightTorque +
        alternatingSlopeTorque) *
      dt;
    physics.beamAngularVel *= Math.pow(0.25, dt); // angular damping
    physics.beamAngle += physics.beamAngularVel * dt;

    // Sync central beam angle & upper inclinometer dial
    deck.angle = physics.beamAngle;
    angle = physics.beamAngle;

    // Gravity-based crystal movement along steeper routes + cosmic drift on Levels 2+
    const driftForce = beginner
      ? 0
      : Math.sin(time * (1.2 + level * 0.35)) * (38 * levelScale);
    const slopeAccel =
      physics.gravity * Math.sin(physics.beamAngle) * levelScale + driftForce;
    physics.orbVel += slopeAccel * dt;
    physics.orbVel *= Math.pow(physics.friction, dt * 60);
    physics.orbPos += physics.orbVel * dt;

    // Plaster drying countdown timer on Levels 2+
    if (!beginner && levelTimer >= getLevelTimeLimit()) {
      shatterCrystal("Plaster Drying Timer Expired");
      return;
    }

    // Crystal movement shimmer sound
    if (Math.abs(physics.orbVel) > 65) {
      playCrystalMoveSfx();
    }

    // Failure triggers: tipping limit, crossing safe boundary, or falling off beam
    if (Math.abs(physics.beamAngle) >= physics.warningAngle) {
      playWarningSfx();
    }
    if (Math.abs(physics.beamAngle) >= physics.tippingLimit) {
      shatterCrystal("Beam Tipped Past Limit");
      return;
    }
    if (Math.abs(physics.orbPos) > safeBoundary) {
      shatterCrystal("Crystal Crossed Safe Boundary");
      return;
    }
    if (Math.abs(physics.orbPos) > beamHalfW) {
      shatterCrystal("Crystal Fell Off Beam");
      return;
    }

    // Update timer & remaining stability with animated plaster drying penalty
    // Timely leveling of the inclinometer slows the drying penalty by 60%
    levelTimer += dt;
    const isWellLeveled = Math.abs(physics.beamAngle) < physics.warningAngle * 0.6;
    const dryingPenaltyScale = isWellLeveled ? 0.4 : 1.0;
    const dangerRatio = Math.max(
      Math.abs(physics.beamAngle) / physics.tippingLimit,
      Math.abs(physics.orbPos) / safeBoundary
    );
    if (!beginner && physics.balanceProgress > 0.15) {
      stability = Math.max(0, stability - (1.8 * levelScale * dryingPenaltyScale) * dt);
    }
    if (dangerRatio > 0.6) {
      stability = Math.max(0, stability - (dangerRatio - 0.6) * 45 * dryingPenaltyScale * dt);
    } else if (isWellLeveled) {
      stability = Math.min(100, stability + 5 * dt);
    }
    if (stability <= 0) {
      shatterCrystal("Structure Lost Stability");
      return;
    }

    updateHud();

    // Balance progress & simultaneous balance zones (Level 3)
    const centerBalanced = Math.abs(physics.orbPos) <= beamHalfW * 0.22;
    const wingsBalanced =
      level < 3 ||
      (Math.abs(inclinometerNodes[0].angle) <= (12 * Math.PI) / 180 &&
        Math.abs(inclinometerNodes[2].angle) <= (12 * Math.PI) / 180);

    // Temporary platform instability pulses on Level 3
    if (level >= 3) {
      const isUnstable = Math.sin(time * 2.2) > 0.78;
      if (isUnstable) {
        physics.beamAngularVel += (Math.random() - 0.5) * 0.8 * dt;
        statusText.textContent = "Warning: Temporary Platform Instability!";
      }
    }

    const dryGainRate = level >= 3 ? 0.5 : 0.35;
    const dryLossRate = level >= 3 ? 0.25 : 0.15;

    if (centerBalanced && wingsBalanced) {
      physics.balanceProgress = Math.min(
        1,
        physics.balanceProgress + dt * dryGainRate
      );
      if (physics.balanceProgress >= 1) {
        completeLevel();
      }
    } else {
      physics.balanceProgress = Math.max(
        0,
        physics.balanceProgress - dt * dryLossRate
      );
    }
  }

  function drawDebris() {
    for (const d of debrisList) {
      const x = d.nx * width;
      if (d.warning > 0) {
        // Fair warning indicator before debris drops
        const pulse = 0.5 + 0.5 * Math.sin(time * 12);
        ctx.save();
        ctx.strokeStyle = `rgba(248, 113, 113, ${0.28 + pulse * 0.35})`;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(x, height * 0.14);
        ctx.lineTo(x, height * 0.62);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = `rgba(251, 191, 36, ${0.7 + pulse * 0.3})`;
        ctx.font = "700 16px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("▼", x, height * 0.14);
        ctx.restore();
      } else {
        // Falling plaster stone
        ctx.save();
        ctx.translate(x, d.y);
        ctx.rotate(d.rot);
        ctx.fillStyle = "#a89878";
        ctx.strokeStyle = "#f2d57e";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-d.size, -d.size * 0.4);
        ctx.lineTo(0, -d.size);
        ctx.lineTo(d.size, -d.size * 0.3);
        ctx.lineTo(d.size * 0.6, d.size);
        ctx.lineTo(-d.size * 0.7, d.size * 0.7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  function getBeamWorldSurfaceY(deck, worldX) {
    const cx = width * (deck.nx + deck.nw / 2);
    const cy = height * (deck.ny + deck.nh / 2) + (deck.offsetY || 0);
    const halfH = Math.max(10, height * deck.nh) / 2;
    const dx = worldX - cx;
    return cy + Math.tan(physics.beamAngle) * dx - halfH / Math.cos(physics.beamAngle);
  }

  function updateDebris(dt) {
    if (isBeginnerLevel()) return;
    debrisCooldown -= dt;
    if (debrisCooldown <= 0) {
      debrisCooldown = level >= 3 ? 2.4 : 3.6;
      debrisList.push({
        nx: 0.36 + Math.random() * 0.28,
        y: height * 0.14,
        vy: 0,
        size: 8 + Math.random() * 4,
        rot: Math.random() * Math.PI * 2,
        warning: 1.2, // fair warning duration (seconds)
      });
    }

    const deck = platforms.find((p) => p.id === "deck-center");
    if (!deck) return;

    const beamCx = width * (deck.nx + deck.nw / 2);
    const beamCy = height * (deck.ny + deck.nh / 2) + (deck.offsetY || 0);
    const beamHalfW = (width * deck.nw) / 2;
    const beamHalfH = Math.max(10, height * deck.nh) / 2;

    // World-space centers of active crystal(s)
    const crystals = [
      {
        x:
          beamCx +
          Math.cos(physics.beamAngle) * physics.orbPos +
          Math.sin(physics.beamAngle) * (beamHalfH + physics.orbRadius + 2),
        y:
          beamCy +
          Math.sin(physics.beamAngle) * physics.orbPos -
          Math.cos(physics.beamAngle) * (beamHalfH + physics.orbRadius + 2),
        r: physics.orbRadius,
      },
    ];
    if (level >= 3) {
      const ox2 = -physics.orbPos * 0.65;
      const r2 = physics.orbRadius * 0.72;
      crystals.push({
        x:
          beamCx +
          Math.cos(physics.beamAngle) * ox2 +
          Math.sin(physics.beamAngle) * (beamHalfH + r2 + 2),
        y:
          beamCy +
          Math.sin(physics.beamAngle) * ox2 -
          Math.cos(physics.beamAngle) * (beamHalfH + r2 + 2),
        r: r2,
      });
    }

    for (let i = debrisList.length - 1; i >= 0; i--) {
      const d = debrisList[i];
      if (d.warning > 0) {
        d.warning -= dt;
        continue;
      }
      d.vy += 520 * dt;
      d.y += d.vy * dt;
      d.rot += 3.5 * dt;

      const dx = d.nx * width;

      // 1. Accurate circle-to-circle collision with crystal(s)
      let hitCrystal = false;
      for (const c of crystals) {
        const dist = Math.hypot(dx - c.x, d.y - c.y);
        if (dist <= c.r + d.size * 0.85) {
          physics.orbVel += (c.x >= dx ? 1 : -1) * 95;
          stability = Math.max(0, stability - 18);
          statusText.textContent = "Crystal hit by debris! Rebalance!";
          hitCrystal = true;
          break;
        }
      }
      if (hitCrystal) {
        debrisList.splice(i, 1);
        continue;
      }

      // 2. Accurate rotated beam surface collision
      if (Math.abs(dx - beamCx) <= beamHalfW) {
        const surfaceY = getBeamWorldSurfaceY(deck, dx);
        if (d.y + d.size >= surfaceY) {
          statusText.textContent = "Debris deflected off beam";
          debrisList.splice(i, 1);
          continue;
        }
      }

      if (d.y > height) {
        debrisList.splice(i, 1);
      }
    }
  }

  function drawDustParticles() {
    ctx.save();
    for (const d of dustParticles) {
      const x = ((d.x + time * d.speed) % 1) * width;
      const y = (d.y + Math.sin(time * 0.7 + d.phase) * 0.015) * height;
      const alpha = 0.22 + 0.25 * Math.sin(time * 1.8 + d.phase);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "#f2d57e";
      ctx.beginPath();
      ctx.arc(x, y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function draw() {
    drawSpaceBackground();
    drawRenaissanceDome();
    drawDustParticles();
    drawScaffoldingAndPlatforms();
    drawBalanceOrb();
    drawDebris();
    drawInclinometerNodes();
    drawSwitchables();
    drawInclinometerDial();
  }

  function animate(timestamp = 0) {
    const dt = lastTimestamp
      ? Math.min(0.05, (timestamp - lastTimestamp) / 1000)
      : 0.016;
    lastTimestamp = timestamp;
    time += dt;

    if (currentState === GameState.PLAYING) {
      updatePhysics(dt);
      updateDebris(dt);
    } else if (crystalShards.length > 0) {
      updateShards(dt);
    }
    draw();
    requestAnimationFrame(animate);
  }

  btnPause.addEventListener("click", togglePause);

  function findNodeAt(px, py) {
    const hitRadius = Math.max(24, Math.min(width, height) * 0.045);
    for (const node of getActiveNodes()) {
      if (Math.hypot(px - width * node.nx, py - height * node.ny) <= hitRadius) {
        return node;
      }
    }
    return null;
  }

  canvas.addEventListener("pointermove", (event) => {
    if (currentState !== GameState.PLAYING) return;
    const rect = canvas.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;

    if (activeDragNode) {
      const dx = px - dragStartX;
      const dy = py - dragStartY;
      const maxAngle = (30 * Math.PI) / 180;
      const maxOffset = Math.min(height * 0.14, 90);

      activeDragNode.angle = Math.max(
        -maxAngle,
        Math.min(maxAngle, dragStartAngle + dx * 0.008 * getSensitivityFactor())
      );
      activeDragNode.offsetY = Math.max(
        -maxOffset,
        Math.min(maxOffset, dragStartOffsetY + dy * getSensitivityFactor())
      );
      syncNodeToPlatform(activeDragNode);
      canvas.style.cursor = "grabbing";
      statusText.textContent = `Node ${activeDragNode.label}: ${(
        (activeDragNode.angle * 180) /
        Math.PI
      ).toFixed(0)}° | Offset ${Math.round(-activeDragNode.offsetY)}px`;
      return;
    }

    hoveredNode = findNodeAt(px, py);
    canvas.style.cursor = hoveredNode ? "grab" : "default";

    const dx = px - rect.width / 2;
    const dy = py - rect.height * 0.27;
    targetAngle = Math.atan2(dy, dx);
  });

  canvas.addEventListener("pointerdown", (event) => {
    if (currentState !== GameState.PLAYING) return;
    const rect = canvas.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;

    // Check interactive plaster-mosaic inclinometer nodes first
    const node = findNodeAt(px, py);
    if (node) {
      activeDragNode = node;
      dragStartX = px;
      dragStartY = py;
      dragStartAngle = node.angle;
      dragStartOffsetY = node.offsetY;
      canvas.style.cursor = "grabbing";
      return;
    }

    for (const sw of switchables) {
      const sx = width * sw.nx;
      const sy = height * sw.ny;
      if (Math.hypot(px - sx, py - sy) <= 22) {
        sw.active = !sw.active;
        if (sw.active) {
          score += 50;
          updateHud();
        }
        statusText.textContent = `Switch ${sw.label}: ${sw.active ? "Active" : "Off"}`;
        break;
      }
    }
  });

  window.addEventListener("pointerup", () => {
    if (activeDragNode) {
      adjustmentsMade += 1;
      playAdjustSfx();
      activeDragNode = null;
      canvas.style.cursor = hoveredNode ? "grab" : "default";
    }
  });

  canvas.addEventListener("dblclick", (event) => {
    if (currentState !== GameState.PLAYING) return;
    const rect = canvas.getBoundingClientRect();
    const node = findNodeAt(event.clientX - rect.left, event.clientY - rect.top);
    if (node) {
      node.angle = 0;
      node.offsetY = 0;
      syncNodeToPlatform(node);
      statusText.textContent = `Node ${node.label} reset`;
    }
  });

  canvas.addEventListener("pointerleave", () => {
    hoveredNode = null;
    if (!activeDragNode) canvas.style.cursor = "default";
    if (currentState !== GameState.PLAYING) return;
    targetAngle = 0;
  });

  window.addEventListener("keydown", (event) => {
    pressedKeys.add(event.key);
    if (event.key === "Escape" || event.key.toLowerCase() === "p") {
      togglePause();
    } else if (event.key.toLowerCase() === "r" && currentState === GameState.PLAYING) {
      targetAngle = 0;
      resetNodes();
      statusText.textContent = "Inclinometer & nodes reset";
    } else if (event.key === "Enter" && currentState === GameState.MAIN_MENU) {
      startNewGame();
    }
  });

  window.addEventListener("keyup", (event) => {
    pressedKeys.delete(event.key);
  });

  window.addEventListener("blur", () => {
    pressedKeys.clear();
  });

  window.addEventListener("resize", resizeCanvas);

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
