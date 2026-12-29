(() => {
  const canvas = document.getElementById("appCanvas");
  const stage = canvas.parentElement;
  const statusText = document.getElementById("statusText");
  const dimensionsText = document.getElementById("dimensionsText");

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
    angle += (targetAngle - angle) * 0.12;
    draw();
    requestAnimationFrame(animate);
  }

  canvas.addEventListener("pointermove", (event) => {
    const rect = canvas.getBoundingClientRect();
    const dx = event.clientX - rect.left - rect.width / 2;
    const dy = event.clientY - rect.top - rect.height / 2;
    targetAngle = Math.atan2(dy, dx);
    statusText.textContent = "Interactive";
  });

  canvas.addEventListener("pointerleave", () => {
    targetAngle = 0;
    statusText.textContent = "Ready";
  });

  window.addEventListener("resize", resizeCanvas);

  resizeCanvas();
  requestAnimationFrame(animate);
})();
