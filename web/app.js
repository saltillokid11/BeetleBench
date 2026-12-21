// BeetleBench — Dedicated-Labs, Timeline Scrubber & Saved-Run Interpretation Engine

const CHECKLISTS = {
  EVT: [
    { id: "EVT-01", sub: "UART & ADB Debug", desc: "Universal Asynchronous Receiver-Transmitter (UART 115200 8N1) & ADB accessible" },
    { id: "EVT-02", sub: "Boot & Fastboot", desc: "Cold boot to Launcher cleanly; fastboot flash & recovery verified" },
    { id: "EVT-03", sub: "Silicon & Storage", desc: "8-core ARM CPU, RAM, eMMC flash storage, and thermal zones all enumerate" },
    { id: "EVT-04", sub: "A/B & pstore", desc: "Slot A/B partition table (ro.boot.slot_suffix) & /sys/fs/pstore enabled" },
    { id: "EVT-05", sub: "HDMI & Audio", desc: "Basic 1080p60/4K HDMI video + stereo audio output on reference TV" },
    { id: "EVT-06", sub: "Camera ISP", desc: "Camera stream initializes < 3s with 0 MIPI/I2C errors in dmesg" },
    { id: "EVT-07", sub: "Wi-Fi & BT Peripheral", desc: "Wi-Fi 2.4/5 GHz connects; BT remote pairs & every key registers in getevent" },
  ],
  DVT: [
    { id: "DVT-01", sub: "4-Hr Thermal/FPS Soak", desc: "Sealed enclosure heavy soak: Peak <= 85°C, p99 <= 22ms, 0 panics/OOMs, PSS < 5%/hr" },
    { id: "DVT-02", sub: "12-Hr Idle & 50x Sleep", desc: "12-hr idle + 50x sleep/wake: 100% wake, camera recovers, BT peripheral reconnects <= 3s" },
    { id: "DVT-03", sub: "OTA & A/B Power-Pull", desc: "Delta/Full OTA, Wi-Fi kills (10/50/90%), hard power-pull mid-flash & mid-reboot (0 bricks)" },
    { id: "DVT-04", sub: "/userdata Rollback", desc: "Shared /userdata (profiles, credentials, app saves) intact & crash-free after Slot B -> Slot A rollback" },
    { id: "DVT-05", sub: "HDMI/EDID/CEC Matrix", desc: "5+ TV brands + AVR/projector: 1080p60/4K60, mid-session hotplug, CEC, 30m audio sync" },
    { id: "DVT-06", sub: "Wi-Fi & tc/netem", desc: "2.4/5 GHz, mesh roaming, 5% packet loss + 120ms jitter + 5s blackouts recover cleanly" },
    { id: "DVT-07", sub: "BT 5.0 Coex & BLE DFU", desc: "0 drops under 2.4 GHz Wi-Fi saturation; mid-DFU battery pull recovers without bricking peripheral" },
    { id: "DVT-08", sub: "eMMC 95%-99% Full", desc: "Graceful low-storage UX on downloads & OTA; 0 bootloops or filesystem errors" },
    { id: "DVT-09", sub: "Network Privacy PCAP", desc: "15-min tcpdump Packet Capture confirms zero unexpected raw media/video upload" },
  ],
  PVT: [
    { id: "PVT-01", sub: "Pilot Variance (10-20)", desc: "Cold boot <= +3s, Wi-Fi RSSI within ±5 dBm, 30m peak temp ±6°C across pilot cohort" },
    { id: "PVT-02", sub: "Factory Golden SHA-256", desc: "Exact signed Factory Golden Image build fingerprint & SHA-256 locked on factory line" },
    { id: "PVT-03", sub: "Locked Security Fuses", desc: "ro.build.type=user & ro.boot.verifiedbootstate=green (Android Verified Boot enforcing)" },
    { id: "PVT-04", sub: "Retail OOBE & Day-1 OTA", desc: "100% of sampled sealed boxes pass retail OOBE & upgrade cleanly to live Day-One OTA" },
    { id: "PVT-05", sub: "Factory EOLT Alignment", desc: "Factory End-of-Line Test checks RSSI floor, camera init, HDMI, SN/MAC, & Golden Image hash" },
  ],
  FW_ONLY: [
    { id: "FW-01", sub: "Kernel & pstore Health", desc: "0 kernel panics, watchdogs, or driver errors in dmesg/pstore across ALL shipped HW revs" },
    { id: "FW-02", sub: "50x Sleep/Wake Resume", desc: "Wi-Fi, Bluetooth, HDMI, and Camera ISP/I2C resume cleanly 50/50 cycles" },
    { id: "FW-03", sub: "2-4 Hr Thermal/GPU Soak", desc: "Thermal governor & CPU/GPU scaling match or beat previous baseline (0 regressions)" },
    { id: "FW-04", sub: "2.4 GHz Wi-Fi/BT Coex", desc: "Heavy 2.4 GHz download + BT peripheral simultaneous use (0 HCI 0x08 timeouts)" },
    { id: "FW-05", sub: "A/B Bootloader Swap", desc: "Power-pull mid-flash & forced Slot B -> Slot A fallback verified across all HW revs" },
  ],
  OS_ONLY: [
    { id: "OS-01", sub: "OS UI & OOBE", desc: "New OS features + Launcher, Settings, Store, and online/offline account entitlements" },
    { id: "OS-02", sub: "OTA & Rollback Compat", desc: "N-1 Delta, Oldest PVT -> Latest, Wi-Fi drops, & /userdata backward-compat after rollback" },
    { id: "OS-03", sub: "Memory Leak Check", desc: "system_server, surfaceflinger, cameraserver & target app PSS slope < 5%/hr" },
    { id: "OS-04", sub: "Network Privacy PCAP", desc: "15-min tcpdump Packet Capture verifies zero unexpected raw media/video upload on RC build" },
    { id: "OS-05", sub: "Top-App Sweep", desc: "8-10 representative apps/games launch, render, play audio, and persist saves across OTA" },
  ],
  BT_REMOTE: [
    { id: "BT-01", sub: "Pairing & Reconnect", desc: "OOBE pairing, battery-swap reconnect <= 3s, and wake-from-sleep without dropped first presses" },
    { id: "BT-02", sub: "Button Debounce / Stuck", desc: "getevent -lt verifies clean DOWN/UP pairs (0 stuck keys, 0 double-bounce)" },
    { id: "BT-03", sub: "2.4 GHz Wi-Fi Coex", desc: "10-min continuous D-pad nav during 2.4 GHz download (0 HCI 0x08 drops)" },
    { id: "BT-04", sub: "BLE DFU Happy Path", desc: "Wireless peripheral MCU update completes < 3 min & reports new FW version" },
    { id: "BT-05", sub: "Mid-DFU Battery Pull", desc: "Pulling battery at 50% DFU recovers cleanly into fallback/DFU bootloader (0 bricked units)" },
    { id: "BT-06", sub: "Low-Battery Guard", desc: "Accurate battery % reporting; host OS blocks DFU cleanly when peripheral battery < 15%" },
  ],
};

const state = {
  devices: [],
  activeSerial: null,
  samples: [],
  latest: null,
  bugreport: null,
  loadedRunName: null,
  logCategory: "panics_errors",
  pollTimer: null,
  scrubIndex: 0,
  scrubPlayTimer: null,
  syncedLogMode: "combined",
  checklistStatus: {},
  checklistNotes: {},
};

const $ = (id) => document.getElementById(id);

function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.style.display = "block";
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.style.display = "none"; }, 3400);
}

function escapeHtml(s) {
  return String(s || "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
}

function switchView(viewName) {
  document.querySelectorAll(".nav-item").forEach((n) => n.classList.toggle("active", n.dataset.view === viewName));
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${viewName}`));
  if (viewName === "report") generateReleaseReport();
  if (viewName === "timeline") renderTimeline();
  if (viewName === "pvt") loadPvtVariance(false);
}

document.querySelectorAll(".nav-item").forEach((item) => {
  item.addEventListener("click", () => switchView(item.dataset.view));
});

document.querySelectorAll("#logFilterChips .chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    document.querySelectorAll("#logFilterChips .chip").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    state.logCategory = chip.dataset.cat;
    renderLogViewer();
  });
});

document.querySelectorAll("#syncedLogTabs .chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    document.querySelectorAll("#syncedLogTabs .chip").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    state.syncedLogMode = chip.dataset.lmode;
    renderTimelineSyncedLogs();
  });
});

async function refreshDevices() {
  try {
    const res = await fetch("/api/devices").then((r) => r.json());
    state.devices = res.devices || [];
    const online = state.devices.filter((d) => d.state === "device");
    if (online.length > 0) {
      state.activeSerial = online[0].serial;
      $("connDot").className = "dot green";
      $("connText").textContent = `ADB Connected (${online.length})`;
      $("connSub").textContent = `${online[0].model} [${online[0].serial}]`;
    } else {
      state.activeSerial = null;
      $("connDot").className = "dot amber";
      $("connText").textContent = "No Live ADB Device";
      $("connSub").textContent = "Pick a DVT Demo mode, open a Saved Run, or plug in USB.";
    }
  } catch (e) {
    $("connDot").className = "dot red";
    $("connText").textContent = "Server Offline";
  }
}

async function detectForegroundApp() {
  if ($("sourceSelect").value !== "live") {
    $("pkgInput").value = "com.example.stressapp";
    toast("Demo mode target set to com.example.stressapp");
    return;
  }
  const params = new URLSearchParams();
  if (state.activeSerial) params.set("serial", state.activeSerial);
  const res = await fetch(`/api/foreground_pkg?${params}`).then((r) => r.json());
  if (res.ok && res.package) {
    $("pkgInput").value = res.package;
    toast(`Detected open app: ${res.package}`);
  } else {
    toast(res.error || "Could not detect open app.");
  }
}

async function resetGfxCounters() {
  const pkg = $("pkgInput").value.trim() || "system_server";
  if ($("sourceSelect").value !== "live") {
    toast(`Demo mode: reset FPS frame counters for ${pkg}.`);
    return;
  }
  const res = await fetch("/api/action/reset_gfx", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ serial: state.activeSerial, pkg }),
  }).then((r) => r.json());
  toast(res.ok ? res.message : `Reset failed: ${res.error}`);
}

async function captureSnapshot() {
  if (state.loadedRunName) {
    state.loadedRunName = null;
    $("loadedRunBanner").classList.remove("visible");
  }
  const mode = $("sourceSelect").value;
  const pkg = $("pkgInput").value.trim() || "system_server";
  const params = new URLSearchParams({ mode, pkg });
  if (mode === "live" && state.activeSerial) params.set("serial", state.activeSerial);
  // Auto-reset gfxinfo after each Live Soak bucket when Rolling Bucket Mode is enabled
  if (state.pollTimer && $("chkAutoResetGfx")?.checked) {
    params.set("reset_gfx", "1");
  }

  try {
    const data = await fetch(`/api/snapshot?${params}`).then((r) => r.json());
    if (!data.ok) {
      toast(`Capture failed: ${data.error}`);
      return;
    }
    state.latest = data;
    state.samples.push(data);
    if (state.samples.length > 240) state.samples.shift();
    state.scrubIndex = state.samples.length - 1;
    renderAll();
    toast(`Captured sample #${state.samples.length} (${data.device.serial || data.mode})`);
  } catch (err) {
    toast("Network error calling BeetleBench backend.");
  }
}

function togglePolling() {
  if (state.pollTimer) {
    clearInterval(state.pollTimer);
    state.pollTimer = null;
    $("btnTogglePoll").textContent = "▶ Start Live Soak";
    $("btnTogglePoll").className = "success";
    toast("Live soak stopped. Click '💾 Save & Interpret Run' to archive and inspect.");
  } else {
    const ms = parseInt($("pollIntervalSelect").value, 10) || 5000;
    captureSnapshot();
    state.pollTimer = setInterval(captureSnapshot, ms);
    $("btnTogglePoll").textContent = "⏹ Stop Live Soak";
    $("btnTogglePoll").className = "danger";
    toast(`Live soak running (sampling every ${ms / 1000}s)...`);
  }
}

function computeStats() {
  const S = state.samples;
  const cpuVals = S.map((s) => s.thermals?.cpu_c).filter((v) => v != null);
  const skinVals = S.map((s) => s.thermals?.skin_c).filter((v) => v != null);
  const p99Vals = S.map((s) => s.gfx?.p99_ms).filter((v) => v != null);
  const jankVals = S.map((s) => s.gfx?.jank_pct).filter((v) => v != null);
  const pssVals = S.map((s) => s.memory?.total_pss_mb).filter((v) => v != null);
  const natVals = S.map((s) => s.memory?.native_heap_mb).filter((v) => v != null);
  const maxThrottle = S.reduce((m, s) => Math.max(m, s.thermals?.max_status || 0), 0);

  const peakCpu = cpuVals.length ? Math.max(...cpuVals) : null;
  const peakSkin = skinVals.length ? Math.max(...skinVals) : null;
  const worstP99 = p99Vals.length ? Math.max(...p99Vals) : null;
  const worstFps1Pct = worstP99 ? +(1000 / worstP99).toFixed(1) : null;
  const maxJank = jankVals.length ? Math.max(...jankVals) : null;

  // Rolling-bucket FPS dip pattern analysis (1-time loading dip vs sustained/repeated stutter!)
  let fpsBreachCount = 0;
  let fpsMaxStreak = 0;
  let curStreak = 0;
  p99Vals.forEach((v) => {
    if (v > 22) {
      fpsBreachCount++;
      curStreak++;
      if (curStreak > fpsMaxStreak) fpsMaxStreak = curStreak;
    } else {
      curStreak = 0;
    }
  });
  const fpsBucketCount = p99Vals.length;
  const fpsBreachPct = fpsBucketCount ? +((fpsBreachCount / fpsBucketCount) * 100).toFixed(1) : 0;
  // Classification: "NONE" | "CLEAN" | "ISOLATED" | "REPEATED" | "SUSTAINED"
  let fpsPattern = "NONE";
  if (fpsBucketCount > 0) {
    if (fpsBreachCount === 0) fpsPattern = "CLEAN";
    else if (fpsMaxStreak >= 2) fpsPattern = "SUSTAINED";
    else if (fpsBreachCount === 1 && fpsBucketCount >= 3) fpsPattern = "ISOLATED";
    else if (fpsBreachCount >= 2 || fpsBreachPct >= 20) fpsPattern = "REPEATED";
    else fpsPattern = "ISOLATED";
  }

  const pssDriftPct = pssVals.length >= 2 && pssVals[0] > 0
    ? +(((pssVals[pssVals.length - 1] - pssVals[0]) / pssVals[0]) * 100).toFixed(1)
    : null;
  const nativeDeltaMb = natVals.length >= 2 ? +(natVals[natVals.length - 1] - natVals[0]).toFixed(1) : null;

  // Check if any core throttled (<70% of max freq) in latest sample
  const latestCpus = state.latest?.cpus || [];
  const throttledCores = latestCpus.filter((c) => c.pct < 70);

  return {
    peakCpu, peakSkin, maxThrottle, worstP99, worstFps1Pct, maxJank,
    fpsBucketCount, fpsBreachCount, fpsMaxStreak, fpsBreachPct, fpsPattern,
    pssDriftPct, nativeDeltaMb, throttledCores,
    latestPss: pssVals[pssVals.length - 1] ?? null, latestNat: natVals[natVals.length - 1] ?? null,
  };
}

function renderLabInterpretations() {
  const st = computeStats();
  const d = state.latest;
  if (!d) return;

  // 1. Thermal Lab Interpretation
  const thBox = $("thermalInterpBox");
  if (st.peakCpu == null) {
    thBox.className = "interp-box";
    thBox.innerHTML = `<div class="interp-headline"><span class="pill info">NO SENSOR DATA</span> Thermal sensors unavailable on this capture.</div>`;
  } else if (st.peakCpu >= 90 || st.maxThrottle >= 3) {
    thBox.className = "interp-box fail";
    thBox.innerHTML = `
      <div class="interp-headline"><span class="pill red">FAIL — THERMAL THROTTLING / RUNAWAY</span> Peak SoC ${st.peakCpu}°C (Ceiling: 85°C)</div>
      <div class="interp-body"><b>What this means:</b> The processor crossed severe thermal thresholds (${d.thermals.status_label})${st.throttledCores.length ? ` and throttled ${st.throttledCores.length} CPU core(s) below 70% max speed` : ""}.<br>
      <b>Next QA Step:</b> Reproduce on a 2nd unit. If 2+ units overheat &rarr; route to <b>Layer 2A (Thermal Governor / Firmware)</b>. If only 1 unit overheats &rarr; quarantine for <b>Layer 1 (Hardware Failure Analysis — heatsink TIM pad)</b>.</div>`;
  } else if (st.peakCpu >= 82 || (st.peakSkin && st.peakSkin >= 47)) {
    thBox.className = "interp-box warn";
    thBox.innerHTML = `
      <div class="interp-headline"><span class="pill warn">WARNING — APPROACHING THERMAL CEILING</span> Peak SoC ${st.peakCpu}°C | Outer Skin ${st.peakSkin ?? "--"}°C</div>
      <div class="interp-body"><b>What this means:</b> Temperatures are nearing passive throttle thresholds (85°C silicon / 47°C touch skin). Keep running the soak for 2–4 hours to confirm whether temps plateau safely or keep climbing.</div>`;
  } else {
    thBox.className = "interp-box pass";
    thBox.innerHTML = `
      <div class="interp-headline"><span class="pill pass">PASS — THERMALS HEALTHY</span> Peak SoC ${st.peakCpu}°C | Outer Skin ${st.peakSkin ?? "--"}°C (${d.thermals.status_label})</div>
      <div class="interp-body"><b>What this means:</b> Zero thermal throttling observed across ${state.samples.length} sample(s). CPU clocks are operating freely near max frequency.</div>`;
  }

  // 2. FPS Lab Interpretation (Distinguishes 1-time loading dip vs Repeated vs Sustained Stutter!)
  const fpsBox = $("fpsInterpBox");
  if (st.fpsPattern === "NONE") {
    fpsBox.className = "interp-box";
    fpsBox.innerHTML = `
      <div class="interp-headline"><span class="pill info">NO RENDERED FRAMES FOR <code>${escapeHtml(d.package_name)}</code></span></div>
      <div class="interp-body"><b>Why:</b> <code>${escapeHtml(d.package_name)}</code> did not emit Android UI/game frames. Open a 3D app/game on your device, click <b>🔍 Auto-Detect Open App</b>, click <b>↺ Reset Frame Counters</b>, interact for 30s, then click <b>📸 Measure FPS Now</b> (or switch to a DVT Demo mode).</div>`;
  } else if (st.fpsPattern === "SUSTAINED" || st.fpsPattern === "REPEATED") {
    const label = st.fpsPattern === "SUSTAINED"
      ? `FAIL — SUSTAINED STUTTER (${st.fpsMaxStreak} CONSECUTIVE BUCKETS > 22ms)`
      : `FAIL — REPEATED STUTTER (${st.fpsBreachCount}/${st.fpsBucketCount} BUCKETS > 22ms)`;
    fpsBox.className = "interp-box fail";
    fpsBox.innerHTML = `
      <div class="interp-headline"><span class="pill red">${label}</span> Worst p99 = ${st.worstP99}ms (~${st.worstFps1Pct} FPS 1% Low) | ${st.fpsBreachPct}% of buckets breached</div>
      <div class="interp-body"><b>What this means:</b> This is NOT a one-time loading dip — <b>${st.fpsBreachCount} of ${st.fpsBucketCount}</b> sampled intervals breached the 22ms (45 FPS 1% low) budget (longest consecutive streak: <b>${st.fpsMaxStreak}</b>). Users visibly feel ongoing hitching.<br>
      <b>Layer Isolation:</b> Check the <b>Thermal Lab</b> — if CPU/GPU clocks dropped at the same timestamp, it's <b>Layer 2A (Thermal/GPU Firmware)</b>; if thermals &amp; clocks stayed cool/maxed, it's <b>Layer 4 (App Rendering / GC Spike)</b>.</div>`;
  } else if (st.fpsPattern === "ISOLATED") {
    fpsBox.className = "interp-box warn";
    fpsBox.innerHTML = `
      <div class="interp-headline"><span class="pill warn">WATCH — 1 ISOLATED DIP (LIKELY LOADING)</span> 1 of ${st.fpsBucketCount} bucket(s) peaked at ${st.worstP99}ms (~${st.worstFps1Pct} FPS 1% Low)</div>
      <div class="interp-body"><b>What this means:</b> Only <b>1 single interval</b> exceeded 22ms (no consecutive streak). A one-off dip during level loading or scene transitions is normally <b>NOT a release blocker</b>. Keep soaking with <b>Rolling Bucket Mode</b> checked to confirm whether it stays isolated or repeats!</div>`;
  } else {
    fpsBox.className = "interp-box pass";
    fpsBox.innerHTML = `
      <div class="interp-headline"><span class="pill pass">PASS — SMOOTH FRAME PACING</span> 0/${st.fpsBucketCount} breaches | Worst p99 = ${st.worstP99}ms (~${st.worstFps1Pct} FPS 1% Low) | Jank ${st.maxJank ?? "--"}%</div>
      <div class="interp-body"><b>What this means:</b> Every sampled interval stayed within the smoothness budget (&le; 22ms), keeping playback fluid without micro-stutters.</div>`;
  }

  // 3. Memory Lab Interpretation
  const memBox = $("memInterpBox");
  if (st.latestPss == null) {
    memBox.className = "interp-box";
    memBox.innerHTML = `<div class="interp-headline"><span class="pill info">NO MEMORY DATA</span> Target process <code>${escapeHtml(d.package_name)}</code> may not be running.</div>`;
  } else if (st.pssDriftPct != null && st.pssDriftPct >= 15) {
    memBox.className = "interp-box fail";
    memBox.innerHTML = `
      <div class="interp-headline"><span class="pill red">FAIL — LIKELY MEMORY LEAK</span> Total PSS grew +${st.pssDriftPct}% (Latest: ${st.latestPss} MB | Native Heap delta: +${st.nativeDeltaMb ?? "--"} MB)</div>
      <div class="interp-body"><b>What this means:</b> Memory is climbing monotonically instead of plateauing. If Native Heap (C/C++) keeps rising, Android's garbage collector cannot reclaim it and the Linux <b>Out-of-Memory (OOM) Killer</b> will terminate <code>${escapeHtml(d.package_name)}</code>.</div>`;
  } else if (st.pssDriftPct != null && st.pssDriftPct >= 5) {
    memBox.className = "interp-box warn";
    memBox.innerHTML = `
      <div class="interp-headline"><span class="pill warn">WATCH — MODERATE MEMORY GROWTH</span> Total PSS +${st.pssDriftPct}% (Latest: ${st.latestPss} MB)</div>
      <div class="interp-body"><b>What this means:</b> Slightly above the 5%/hr steady-state target. Continue soaking past warm-up (15+ min) to confirm whether memory flattens out or keeps climbing.</div>`;
  } else {
    memBox.className = "interp-box pass";
    memBox.innerHTML = `
      <div class="interp-headline"><span class="pill pass">PASS — MEMORY STABLE</span> Total PSS = ${st.latestPss} MB | Native Heap = ${st.latestNat ?? "--"} MB ${st.pssDriftPct != null ? `(Drift: ${st.pssDriftPct}%)` : "(Capture 2+ samples for slope)"}</div>
      <div class="interp-body"><b>What this means:</b> Memory footprint is stable with no signs of a leak toward Out-of-Memory (OOM).</div>`;
  }
}

function renderAll() {
  const d = state.latest;
  if (!d) return;
  const st = computeStats();

  // Sidebar badges
  $("badgeTimeline").textContent = state.samples.length;
  $("badgeTemp").textContent = d.thermals.cpu_c != null ? `${d.thermals.cpu_c}°C` : "--";
  $("badgeFps").textContent = d.gfx.est_fps_1pct_low != null ? `${d.gfx.est_fps_1pct_low}` : "--";
  $("badgeMem").textContent = d.memory.total_pss_mb != null ? `${Math.round(d.memory.total_pss_mb)}M` : "--";
  $("badgeSlot").textContent = d.device.slot || "--";
  $("badgeBand").textContent = d.wifi.band || "--";

  // Home KPI cards
  $("kpiCpuTemp").textContent = d.thermals.cpu_c != null ? `${d.thermals.cpu_c} °C` : "N/A";
  $("kpiCpuTemp").style.color = (d.thermals.cpu_c || 0) >= 88 ? "var(--red)" : ((d.thermals.cpu_c || 0) >= 82 ? "var(--amber)" : "var(--green)");
  $("kpiThrottle").textContent = `Throttle: ${d.thermals.status_label}`;

  $("kpiFps").textContent = d.gfx.est_fps_1pct_low != null ? `${d.gfx.est_fps_1pct_low} FPS` : "N/A";
  $("kpiFps").style.color = (d.gfx.p99_ms || 0) > 22 ? "var(--red)" : "var(--green)";
  $("kpiJank").textContent = `p99: ${d.gfx.p99_ms ?? "--"} ms | Jank: ${d.gfx.jank_pct ?? "--"}%`;

  $("kpiPss").textContent = d.memory.total_pss_mb != null ? `${d.memory.total_pss_mb} MB` : "N/A";
  $("kpiNative").textContent = `Native Heap: ${d.memory.native_heap_mb != null ? d.memory.native_heap_mb + " MB" : "N/A"} (${d.package_name})`;

  $("kpiWifi").textContent = d.wifi.rssi_dbm != null ? `${d.wifi.rssi_dbm} dBm` : "N/A";
  $("kpiBand").textContent = `${d.wifi.band} (${d.wifi.frequency_mhz || "--"} MHz) | ${d.wifi.link_speed_mbps || "--"} Mbps`;

  // Device Identity
  $("pillBuildType").textContent = d.device.build_type || "unknown";
  const metaRows = [
    ["Model / Hardware Rev", `${escapeHtml(d.device.model || "—")} | Rev: <code>${escapeHtml(d.device.hw_rev || "—")}</code>`],
    ["Serial Number", `<code>${escapeHtml(d.device.serial || "—")}</code>`],
    ["Build Fingerprint", `<code style="font-size:11px">${escapeHtml(d.device.fingerprint || "—")}</code>`],
    ["Linux Kernel", `<code style="font-size:11px">${escapeHtml(d.device.kernel || "—")}</code>`],
    ["Active A/B Slot & AVB", `Slot <code>${escapeHtml(d.device.slot || "—")}</code> | Verified Boot: <span class="pill ${d.device.avb === "green" ? "pass" : "warn"}">${escapeHtml(d.device.avb || "—")}</span>`],
    ["Last Boot Reason", `<code>${escapeHtml(d.device.boot_reason || "—")}</code>${d.device.boot_time_s ? ` | Cold Boot: <b>${d.device.boot_time_s}s</b>` : ""}`],
    ["Total RAM / GPU Clock", `${d.device.ram_gb ? d.device.ram_gb + " GB" : "—"} | GPU: <b>${d.gpu_mhz != null ? d.gpu_mhz + " MHz" : "N/A"}</b>`],
  ];
  $("deviceMetaTable").innerHTML = metaRows.map(([k, v]) => `<tr><td style="color:var(--muted); width:36%">${k}</td><td>${v}</td></tr>`).join("");

  // Findings & Overall Verdict
  const findings = d.findings || [];
  const hasP0 = findings.some((f) => f.severity === "P0");
  const hasP1 = findings.some((f) => f.severity === "P1");
  const verdict = hasP0 ? "HOLD (P0 BLOCKER)" : (hasP1 ? "CONDITIONAL / P1 RISK" : "HEALTHY / GO");
  const vClass = hasP0 ? "red" : (hasP1 ? "amber" : "green");
  $("verdictPillWrap").innerHTML = `<span class="pill ${vClass}">${verdict}</span>`;
  $("badgeVerdict").textContent = hasP0 ? "HOLD" : (hasP1 ? "WARN" : "GO");

  $("findingsList").innerHTML = findings.map((f) => `
    <div class="finding ${f.severity}">
      <div class="finding-top">
        <span class="pill ${f.severity.toLowerCase()}">${f.severity}</span>
        <span class="finding-title">${escapeHtml(f.title)}</span>
        <span class="finding-layer">[${escapeHtml(f.layer)}]</span>
      </div>
      <div class="finding-detail">${escapeHtml(f.detail)}</div>
    </div>
  `).join("");

  // CPU & Thermal tables
  $("cpuCoreTable").innerHTML = (d.cpus || []).map((c) => {
    const cls = c.pct < 65 ? "red" : (c.pct < 85 ? "amber" : "green");
    return `<tr>
      <td><code>${c.core}</code></td>
      <td>${c.cur_mhz} MHz</td>
      <td>${c.max_mhz} MHz</td>
      <td style="width:40%"><div class="bar-bg"><div class="bar-fill ${cls}" style="width:${c.pct}%"></div></div></td>
    </tr>`;
  }).join("") || `<tr><td colspan="4" style="color:var(--muted)">CPU frequency nodes not readable.</td></tr>`;

  $("thermalSensorTable").innerHTML = (d.thermals.sensors || []).slice(0, 12).map((s) => `
    <tr>
      <td><code>${escapeHtml(s.name)}</code></td>
      <td><b>${s.value_c}°C</b></td>
      <td><span class="pill ${s.status === 0 ? "pass" : (s.status >= 3 ? "red" : "warn")}">mStatus=${s.status}</span></td>
    </tr>
  `).join("");

  // FPS Detail Table
  $("fpsDetailTable").innerHTML = [
    ["Target Package", `<code>${escapeHtml(d.package_name)}</code>`],
    ["Total Frames Rendered", `<b>${d.gfx.total_frames ?? "N/A"}</b>`],
    ["Janky Frames %", `<b>${d.gfx.jank_pct != null ? d.gfx.jank_pct + "%" : "N/A"}</b>`],
    ["50th Percentile (Median)", `${d.gfx.p50_ms != null ? d.gfx.p50_ms + " ms" : "N/A"}`],
    ["90th Percentile", `${d.gfx.p90_ms != null ? d.gfx.p90_ms + " ms" : "N/A"}`],
    ["95th Percentile", `${d.gfx.p95_ms != null ? d.gfx.p95_ms + " ms" : "N/A"}`],
    ["99th Percentile (p99)", `<b>${d.gfx.p99_ms != null ? d.gfx.p99_ms + " ms" : "N/A"}</b> (Target &le; 22 ms)`],
    ["Estimated FPS 1% Low", `<b>${d.gfx.est_fps_1pct_low != null ? d.gfx.est_fps_1pct_low + " FPS" : "N/A"}</b> (1000 / p99)`],
    ["Soak Dip Pattern", `<span class="pill ${st.fpsPattern === "SUSTAINED" || st.fpsPattern === "REPEATED" ? "red" : (st.fpsPattern === "ISOLATED" ? "warn" : "pass")}">${st.fpsPattern}</span> (${st.fpsBreachCount}/${st.fpsBucketCount} buckets &gt; 22ms, max streak: ${st.fpsMaxStreak})`],
  ].map(([k, v]) => `<tr><td style="color:var(--muted); width:46%">${k}</td><td>${v}</td></tr>`).join("");

  // Memory Detail Table
  $("pillMemSlope").textContent = st.pssDriftPct !== null ? `Run Drift: ${st.pssDriftPct >= 0 ? "+" : ""}${st.pssDriftPct}%` : "Slope: Need 2+ samples";
  $("memDetailTable").innerHTML = [
    ["Target Process", `<code>${escapeHtml(d.package_name)}</code>`],
    ["Total PSS (Proportional Set Size)", `<b>${d.memory.total_pss_mb ?? "N/A"} MB</b> — Gold-standard leak metric (fairly splits shared libraries)`],
    ["C/C++ Native Heap", `<b>${d.memory.native_heap_mb ?? "N/A"} MB</b> — Engine/native code (NOT garbage-collected; climbs until OOM if leaked)`],
    ["Dalvik / ART Heap", `<b>${d.memory.dalvik_heap_mb ?? "N/A"} MB</b> — Java/Kotlin Android framework &amp; UI objects`],
    ["Graphics / GL mtrack", `<b>${d.memory.graphics_mb ?? "N/A"} MB</b> — GPU textures, shaders, and framebuffers`],
    ["Total RSS (Resident Set Size)", `${d.memory.total_rss_mb ?? "N/A"} MB — Includes full shared libraries`],
  ].map(([k, v]) => `<tr><td style="color:var(--muted); width:38%">${k}</td><td>${v}</td></tr>`).join("");

  // Display / HDMI / CEC & Audio
  if ($("pillGpuClock")) $("pillGpuClock").textContent = `GPU: ${d.gpu_mhz != null ? d.gpu_mhz + " MHz" : "N/A"}`;
  const da = d.display_audio || {};
  const hzLow = da.refresh_hz != null && da.refresh_hz < 50;
  const underrunWarn = (da.audio_underruns || 0) > 0;
  if ($("displayAudioTable")) {
    $("displayAudioTable").innerHTML = [
      ["Active Resolution", `<b>${escapeHtml(da.resolution || "Unknown")}</b> (${escapeHtml(da.display_state || "—")})`],
      ["Refresh Rate (Hz)", `<span class="pill ${hzLow ? "warn" : "pass"}">${da.refresh_hz != null ? da.refresh_hz + " Hz" : "N/A"}</span> ${hzLow ? "(Check 30Hz fallback on 60Hz TV!)" : ""}`],
      ["HDMI-CEC Control", `<code>${escapeHtml(da.cec_status || "N/A")}</code>`],
      ["Audio Sample Rate", `<code>${escapeHtml(da.audio_sample_rate || "Unknown")}</code>`],
      ["Audio Underruns", `<span class="pill ${underrunWarn ? "warn" : "pass"}">${da.audio_underruns ?? 0}</span> ${underrunWarn ? "(Audio dropout/crackle risk!)" : "(Clean)"}`],
    ].map(([k, v]) => `<tr><td style="color:var(--muted); width:40%">${k}</td><td>${v}</td></tr>`).join("");
  }

  // Subsystems
  $("wifiTable").innerHTML = [
    ["SSID", `<code>${escapeHtml(d.wifi.ssid)}</code>`],
    ["Band & Frequency", `<b>${d.wifi.band}</b> (${d.wifi.frequency_mhz || "--"} MHz)`],
    ["Signal Strength (RSSI)", `<b>${d.wifi.rssi_dbm ?? "--"} dBm</b>`],
    ["Link Speed & Standard", `${d.wifi.link_speed_mbps ?? "--"} Mbps (${d.wifi.wifi_standard || "—"})`],
    ["Device IP", `<code>${d.wifi.ip || "—"}</code>`],
    ["2.4 GHz BT Coex Risk", `<span class="pill ${d.wifi.band === "2.4 GHz" ? "warn" : "pass"}">${d.wifi.coex_risk}</span>`],
  ].map(([k, v]) => `<tr><td style="color:var(--muted); width:40%">${k}</td><td>${v}</td></tr>`).join("");

  if (d.wifi.ip) {
    $("netCommandsBox").textContent =
`# Inject 5% packet loss + 120ms ± 40ms jitter on Linux test AP:
sudo tc qdisc add dev wlan0 root netem delay 120ms 40ms distribution normal loss 5%

# Privacy Zero-Video-Upload Packet Capture (15 min active session):
sudo tcpdump -i wlan0 host ${d.wifi.ip} -w privacy_audit.pcap`;
  }

  $("btRawBox").textContent = d.bluetooth_raw;
  $("camRawBox").textContent = d.camera_raw;
  $("dropboxBox").textContent = d.dropbox_raw;

  $("storageTable").innerHTML = (d.storage || []).map((p) => {
    const cls = p.use_pct >= 95 ? "red" : (p.use_pct >= 80 ? "amber" : "green");
    return `<tr>
      <td><code>${p.mount}</code></td><td>${p.size}</td><td>${p.used}</td><td>${p.avail}</td>
      <td style="width:30%">${p.use_pct}%<div class="bar-bg"><div class="bar-fill ${cls}" style="width:${p.use_pct}%"></div></div></td>
    </tr>`;
  }).join("") || `<tr><td colspan="5" style="color:var(--muted)">No storage data.</td></tr>`;

  // OTA & Slot A/B
  const slot = d.device.slot || "";
  $("slotBoxA").className = "slot-box" + (slot === "_a" ? " active-slot" : "");
  $("slotBoxB").className = "slot-box" + (slot === "_b" ? " active-slot" : "");
  $("slotBadgeA").textContent = slot === "_a" ? "ACTIVE BOOTED" : "INACTIVE TARGET";
  $("slotBadgeA").className = "pill " + (slot === "_a" ? "pass" : "info");
  $("slotBadgeB").textContent = slot === "_b" ? "ACTIVE BOOTED" : "INACTIVE TARGET";
  $("slotBadgeB").className = "pill " + (slot === "_b" ? "pass" : "info");

  $("otaStateTable").innerHTML = [
    ["A/B Seamless Updates Supported", `<code>${d.device.ab_update || "true"}</code>`],
    ["Current Booted Slot", `<code>${slot || "unknown"}</code>`],
    ["Android Verified Boot (AVB)", `<span class="pill ${d.device.avb === "green" ? "pass" : "warn"}">${d.device.avb || "unknown"}</span>`],
    ["Last Boot Reason", `<code>${d.device.boot_reason || "unknown"}</code>`],
    ["Build Type", `<code>${d.device.build_type || "unknown"}</code>`],
  ].map(([k, v]) => `<tr><td style="color:var(--muted)">${k}</td><td>${v}</td></tr>`).join("");

  if ($("otaLogBox")) $("otaLogBox").textContent = d.ota_log_raw || "(No live update_engine log entries captured)";
  if ($("pstoreBox")) $("pstoreBox").textContent = d.pstore_raw || "(No /sys/fs/pstore crash files detected)";

  renderLabInterpretations();
  renderCharts();
  renderTimeline();
  renderLogViewer();
}

// =========================================================================
// VIDEO-EDITOR SYNCHRONIZED TIMELINE SCRUBBER & SYNCED LOGS
// =========================================================================
function setScrubIndex(idx) {
  if (!state.samples.length) return;
  state.scrubIndex = Math.max(0, Math.min(state.samples.length - 1, idx));
  renderTimeline();
}

function drawScrubTrack(containerId, seriesList, yMin, yMax, thresholdLine = null) {
  const el = $(containerId);
  if (!el) return;
  const w = 540, h = 110, padL = 36, padR = 10, padT = 10, padB = 14;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const count = state.samples.length;
  const n = Math.max(2, count);

  const mapX = (i) => padL + (count <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const mapY = (v) => padT + plotH - ((Math.max(yMin, Math.min(yMax, v)) - yMin) / (yMax - yMin)) * plotH;

  let svg = `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">`;
  for (let g = 0; g <= 2; g++) {
    const val = yMin + ((yMax - yMin) * g) / 2;
    const y = mapY(val);
    svg += `<line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="#1e293b" stroke-width="1"/>`;
    svg += `<text x="${padL - 4}" y="${y + 3}" fill="#64748b" font-size="8.5" text-anchor="end">${Math.round(val)}</text>`;
  }
  if (thresholdLine) {
    const ty = mapY(thresholdLine.value);
    svg += `<line x1="${padL}" y1="${ty}" x2="${w - padR}" y2="${ty}" stroke="${thresholdLine.color}" stroke-width="1" stroke-dasharray="4,3"/>`;
  }
  seriesList.forEach((s) => {
    const pts = [];
    s.values.forEach((v, i) => {
      if (v != null && !Number.isNaN(v)) pts.push(`${mapX(i).toFixed(1)},${mapY(v).toFixed(1)}`);
    });
    if (pts.length === 1) {
      const [cx, cy] = pts[0].split(",");
      svg += `<circle cx="${cx}" cy="${cy}" r="3" fill="${s.color}"/>`;
    } else if (pts.length > 1) {
      svg += `<polyline fill="none" stroke="${s.color}" stroke-width="2" points="${pts.join(" ")}"/>`;
    }
  });

  // Glowing Vertical Playhead synced to state.scrubIndex!
  if (count > 0) {
    const px = mapX(state.scrubIndex);
    svg += `<line x1="${px}" y1="${padT}" x2="${px}" y2="${h - padB}" stroke="#38bdf8" stroke-width="2"/>`;
    svg += `<polygon points="${px - 5},${padT - 2} ${px + 5},${padT - 2} ${px},${padT + 5}" fill="#38bdf8"/>`;
    seriesList.forEach((s) => {
      const v = s.values[state.scrubIndex];
      if (v != null && !Number.isNaN(v)) {
        svg += `<circle cx="${px}" cy="${mapY(v)}" r="4" fill="${s.color}" stroke="#ffffff" stroke-width="1.2"/>`;
      }
    });
  }
  svg += `</svg>`;
  el.innerHTML = svg;

  // Bind click & drag scrubbing directly on the chart canvas!
  if (!el._scrubBound) {
    el._scrubBound = true;
    const scrubFromPointer = (ev) => {
      if (state.samples.length <= 1) return;
      const rect = el.getBoundingClientRect();
      const relX = (ev.clientX - rect.left) / rect.width;
      const padLeftFrac = padL / w;
      const padRightFrac = padR / w;
      const frac = Math.max(0, Math.min(1, (relX - padLeftFrac) / (1 - padLeftFrac - padRightFrac)));
      setScrubIndex(Math.round(frac * (state.samples.length - 1)));
    };
    el.addEventListener("pointerdown", (ev) => {
      el._dragging = true;
      el.setPointerCapture(ev.pointerId);
      scrubFromPointer(ev);
    });
    el.addEventListener("pointermove", (ev) => {
      if (el._dragging) scrubFromPointer(ev);
    });
    el.addEventListener("pointerup", () => { el._dragging = false; });
  }
}

function renderTimelineSyncedLogs() {
  const s = state.samples[state.scrubIndex];
  const box = $("syncedLogBox");
  if (!box) return;
  if (!s) {
    $("syncedLogTs").textContent = "--";
    box.textContent = "Capture live samples or open a Saved Run to view time-synced logs.";
    return;
  }
  $("syncedLogTs").textContent = `S${state.scrubIndex + 1} @ ${(s.timestamp || "").replace("T", " ").replace("Z", " UTC")}`;

  const mode = state.syncedLogMode;
  const sections = [];
  if (mode === "combined" || mode === "logcat") {
    const lc = s.logcat_slice || "(Older saved run — no per-sample logcat captured. Start a new Live Soak to record per-sample logcat!)";
    sections.push(`=== [ANDROID LOGCAT @ SAMPLE #${state.scrubIndex + 1}] ===\n${lc}`);
  }
  if (mode === "combined" || mode === "dmesg") {
    const dm = s.dmesg_preview || "(No kernel dmesg captured)";
    sections.push(`=== [KERNEL LOG (dmesg) @ SAMPLE #${state.scrubIndex + 1}] ===\n${dm}`);
  }
  if (mode === "combined" && s.dropbox_raw) {
    sections.push(`=== [SYSTEM DROPBOX EVENTS] ===\n${s.dropbox_raw}`);
  }

  const filter = ($("syncedLogFilter")?.value || "").trim().toLowerCase();
  let lines = sections.join("\n\n").split("\n");
  if (filter) {
    lines = lines.filter((l) => l.startsWith("===") || l.toLowerCase().includes(filter));
    if (lines.every((l) => l.startsWith("==="))) lines.push(`(No log lines matched '${filter}' at Sample #${state.scrubIndex + 1})`);
  }

  box.innerHTML = lines.map((l) => {
    const safe = escapeHtml(l);
    if (l.startsWith("===")) return `<span style="color:#38bdf8; font-weight:700;">${safe}</span>`;
    if (/panic|oom|killed process|sigabrt|error|fail|timeout|reason=0x08| E /i.test(l)) return `<span class="hl-err">${safe}</span>`;
    if (/throttl|warn|skipped|low memory| W /i.test(l)) return `<span class="hl-warn">${safe}</span>`;
    return safe;
  }).join("\n");
}

function renderTimeline() {
  const S = state.samples;
  const slider = $("scrubberRange");
  if (!slider) return;

  $("badgeTimeline").textContent = S.length;
  slider.max = Math.max(0, S.length - 1);
  if (state.scrubIndex >= S.length) state.scrubIndex = Math.max(0, S.length - 1);
  slider.value = state.scrubIndex;
  $("scrubberMaxLabel").textContent = `S${S.length}`;

  if (S.length === 0) {
    $("playheadReadout").innerHTML = `<span>Capture samples (or click <b>📊 Open &amp; Interpret</b> on a Saved Run) to scrub synchronized charts &amp; logs.</span>`;
  } else {
    const s = S[state.scrubIndex];
    const c0 = s.cpus?.[0]?.cur_mhz ?? "--";
    const c4 = s.cpus?.[4]?.cur_mhz ?? "--";
    const batt = s.battery?.level != null ? `${s.battery.level}% (${s.battery.status})` : "N/A";
    $("playheadReadout").innerHTML = `
      <span>Sample <b>#${state.scrubIndex + 1} / ${S.length}</b></span>
      <span>Time: <b>${escapeHtml(s.timestamp || "--")}</b></span>
      <span>CPU Temp: <b>${s.thermals?.cpu_c ?? "--"}°C</b></span>
      <span>CPU4: <b>${c4} MHz</b></span>
      <span>RAM PSS: <b>${s.memory?.total_pss_mb ?? "--"} MB</b></span>
      <span>FPS p99: <b>${s.gfx?.p99_ms ?? "--"} ms</b></span>
      <span>Battery: <b>${escapeHtml(batt)}</b></span>
    `;
    $("trackValTemp").textContent = `CPU ${s.thermals?.cpu_c ?? "--"}°C | Skin ${s.thermals?.skin_c ?? "--"}°C`;
    $("trackValCpu").textContent = `cpu0 ${c0} MHz | cpu4 ${c4} MHz`;
    $("trackValRam").textContent = `PSS ${s.memory?.total_pss_mb ?? "--"} MB | Native ${s.memory?.native_heap_mb ?? "--"} MB`;
    $("trackValBatt").textContent = `Batt ${s.battery?.level ?? "--"}% | p99 ${s.gfx?.p99_ms ?? "--"} ms`;
  }

  drawScrubTrack("trackThermal", [
    { color: "#ef4444", values: S.map((x) => x.thermals?.cpu_c) },
    { color: "#22c55e", values: S.map((x) => x.thermals?.skin_c) },
  ], 15, 100, { value: 85, color: "#ef4444" });

  drawScrubTrack("trackCpu", [
    { color: "#38bdf8", values: S.map((x) => x.cpus?.[0]?.cur_mhz) },
    { color: "#a855f7", values: S.map((x) => x.cpus?.[4]?.cur_mhz) },
  ], 0, 3000);

  const maxMem = Math.max(1500, ...S.map((x) => x.memory?.total_pss_mb || 0)) * 1.15;
  drawScrubTrack("trackRam", [
    { color: "#818cf8", values: S.map((x) => x.memory?.total_pss_mb) },
    { color: "#f43f5e", values: S.map((x) => x.memory?.native_heap_mb) },
  ], 0, maxMem);

  drawScrubTrack("trackBattFps", [
    { color: "#14b8a6", values: S.map((x) => x.battery?.level) },
    { color: "#f59e0b", values: S.map((x) => x.gfx?.p99_ms) },
  ], 0, 100, { value: 22, color: "#f59e0b" });

  renderTimelineSyncedLogs();
}

function toggleScrubPlay() {
  if (state.scrubPlayTimer) {
    clearInterval(state.scrubPlayTimer);
    state.scrubPlayTimer = null;
    $("btnScrubPlay").textContent = "▶ Play";
    $("btnScrubPlay").className = "sm success";
  } else {
    if (state.samples.length < 2) {
      toast("Need at least 2 samples to play back timeline.");
      return;
    }
    if (state.scrubIndex >= state.samples.length - 1) state.scrubIndex = 0;
    $("btnScrubPlay").textContent = "⏸ Pause";
    $("btnScrubPlay").className = "sm danger";
    state.scrubPlayTimer = setInterval(() => {
      if (state.scrubIndex < state.samples.length - 1) {
        setScrubIndex(state.scrubIndex + 1);
      } else {
        toggleScrubPlay();
      }
    }, 650);
  }
}

function jumpToSpike(kind) {
  const S = state.samples;
  if (!S.length) return;
  let bestIdx = 0;
  if (kind === "temp") {
    let best = -Infinity;
    S.forEach((s, i) => { const v = s.thermals?.cpu_c ?? -Infinity; if (v > best) { best = v; bestIdx = i; } });
    toast(`Jumped to Peak CPU Temp (${best}°C) at Sample #${bestIdx + 1}`);
  } else if (kind === "cpu") {
    let best = Infinity;
    S.forEach((s, i) => { const v = s.cpus?.[4]?.cur_mhz ?? s.cpus?.[0]?.cur_mhz ?? Infinity; if (v < best) { best = v; bestIdx = i; } });
    toast(`Jumped to Lowest CPU Clock (${best} MHz) at Sample #${bestIdx + 1}`);
  } else if (kind === "ram") {
    let best = -Infinity;
    S.forEach((s, i) => { const v = s.memory?.total_pss_mb ?? -Infinity; if (v > best) { best = v; bestIdx = i; } });
    toast(`Jumped to Peak RAM PSS (${best} MB) at Sample #${bestIdx + 1}`);
  } else if (kind === "fps") {
    let best = -Infinity;
    S.forEach((s, i) => { const v = s.gfx?.p99_ms ?? -Infinity; if (v > best) { best = v; bestIdx = i; } });
    toast(`Jumped to Worst FPS p99 (${best} ms) at Sample #${bestIdx + 1}`);
  }
  setScrubIndex(bestIdx);
}

async function captureLiveBugreport() {
  if ($("sourceSelect").value !== "live") {
    toast("Switch Data Source to 'Live ADB Device' to run adb bugreport.");
    return;
  }
  const btn = $("btnCaptureFullBugreport");
  btn.disabled = true;
  btn.textContent = "⏳ Capturing adb bugreport (30-90s)...";
  toast("Running adb bugreport — this pulls lower-level KERNEL LOG (dmesg) + tombstones...");
  try {
    const res = await fetch("/api/action/capture_bugreport", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ serial: state.activeSerial }),
    }).then((r) => r.json());
    if (!res.ok) {
      toast(`Bugreport failed: ${res.error}`);
    } else {
      $("bugreportPathInput").value = res.zip_path;
      await analyzeBugreport();
      switchView("bugreport");
      toast(`Captured & analyzed lower-level bugreport: ${res.zip_path}`);
    }
  } finally {
    btn.disabled = false;
    btn.textContent = "📦 Capture Lower-Level Kernel Bugreport (ADB)";
  }
}

// SVG Time-Series Renderer
function drawLineChart(containerId, seriesList, yMin, yMax, thresholdLine = null) {
  const el = $(containerId);
  if (!el) return;
  const w = 520, h = 190, padL = 38, padR = 12, padT = 14, padB = 22;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const n = Math.max(2, state.samples.length);

  const mapX = (i) => padL + (state.samples.length <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const mapY = (v) => padT + plotH - ((Math.max(yMin, Math.min(yMax, v)) - yMin) / (yMax - yMin)) * plotH;

  let svg = `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">`;
  for (let g = 0; g <= 4; g++) {
    const val = yMin + ((yMax - yMin) * g) / 4;
    const y = mapY(val);
    svg += `<line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="#1e293b" stroke-width="1"/>`;
    svg += `<text x="${padL - 5}" y="${y + 3}" fill="#64748b" font-size="9" text-anchor="end">${Math.round(val)}</text>`;
  }
  if (thresholdLine) {
    const ty = mapY(thresholdLine.value);
    svg += `<line x1="${padL}" y1="${ty}" x2="${w - padR}" y2="${ty}" stroke="${thresholdLine.color}" stroke-width="1.2" stroke-dasharray="4,3"/>`;
    svg += `<text x="${w - padR - 2}" y="${ty - 4}" fill="${thresholdLine.color}" font-size="9" text-anchor="end">${thresholdLine.label}</text>`;
  }
  seriesList.forEach((s) => {
    const pts = [];
    s.values.forEach((v, i) => {
      if (v != null && !Number.isNaN(v)) pts.push(`${mapX(i).toFixed(1)},${mapY(v).toFixed(1)}`);
    });
    if (pts.length === 1) {
      const [cx, cy] = pts[0].split(",");
      svg += `<circle cx="${cx}" cy="${cy}" r="3.5" fill="${s.color}"/>`;
    } else if (pts.length > 1) {
      svg += `<polyline fill="none" stroke="${s.color}" stroke-width="2" points="${pts.join(" ")}"/>`;
      const [lx, ly] = pts[pts.length - 1].split(",");
      svg += `<circle cx="${lx}" cy="${ly}" r="3" fill="${s.color}"/>`;
    }
  });
  svg += `<text x="${w / 2}" y="${h - 4}" fill="#64748b" font-size="9" text-anchor="middle">Samples (${state.samples.length})</text></svg>`;
  el.innerHTML = svg;
}

function renderCharts() {
  const S = state.samples;
  drawLineChart("chartThermals", [
    { color: "#ef4444", values: S.map((x) => x.thermals?.cpu_c) },
    { color: "#f59e0b", values: S.map((x) => x.thermals?.gpu_c) },
    { color: "#38bdf8", values: S.map((x) => x.thermals?.rfpa_c) },
    { color: "#22c55e", values: S.map((x) => x.thermals?.skin_c) },
  ], 15, 100, { value: 85, color: "#ef4444", label: "85°C SoC Ceiling" });

  drawLineChart("chartClocks", [
    { color: "#38bdf8", values: S.map((x) => x.cpus?.[0]?.cur_mhz) },
    { color: "#a855f7", values: S.map((x) => x.cpus?.[4]?.cur_mhz) },
    { color: "#22c55e", values: S.map((x) => x.gpu_mhz) },
  ], 0, 3000);

  const maxMem = Math.max(1500, ...S.map((x) => x.memory?.total_pss_mb || 0)) * 1.15;
  drawLineChart("chartMemory", [
    { color: "#818cf8", values: S.map((x) => x.memory?.total_pss_mb) },
    { color: "#f43f5e", values: S.map((x) => x.memory?.native_heap_mb) },
  ], 0, maxMem);

  drawLineChart("chartGfx", [
    { color: "#22c55e", values: S.map((x) => x.gfx?.p99_ms) },
    { color: "#f59e0b", values: S.map((x) => x.gfx?.jank_pct) },
  ], 0, 60, { value: 22, color: "#f59e0b", label: "22ms (45 FPS 1% Low)" });
}

// Bugreport .zip Analyzer with Plain-English Interpretation
async function analyzeBugreport() {
  const path = $("bugreportPathInput").value.trim();
  if (!path) {
    toast("Paste the path to an adb bugreport .zip file first.");
    return;
  }
  $("bugreportMeta").textContent = "Streaming & parsing bugreport.zip...";
  try {
    const data = await fetch(`/api/bugreport?path=${encodeURIComponent(path)}`).then((r) => r.json());
    if (!data.ok) {
      $("bugreportMeta").innerHTML = `<span class="hl-err">Error: ${escapeHtml(data.error)}</span>`;
      return;
    }
    state.bugreport = data;
    $("badgeTombs").textContent = data.tombstones.length;
    $("bugreportMeta").innerHTML = `<span class="hl-ok">Loaded ${escapeHtml(data.zip_path)} (${data.size_mb} MB)</span> — Main log: <code>${escapeHtml(data.main_txt)}</code> | OTA previous-version: <code>${escapeHtml(data.ota_previous_version || "N/A")}</code>`;

    // Plain-English Interpretation of Bugreport
    const ib = $("bugreportInterpBox");
    ib.style.display = "block";
    const oomCount = (data.red_flags?.oom_memory || []).length;
    const panicCount = (data.red_flags?.panics_errors || []).length;
    const hasCritical = data.tombstones.length > 0 || oomCount > 0;
    ib.className = "interp-box " + (hasCritical ? "warn" : "pass");
    $("bugreportInterpHeadline").innerHTML = `<span class="pill ${hasCritical ? "warn" : "pass"}">${hasCritical ? "DEFECTS DETECTED IN ARCHIVE" : "ARCHIVE CLEAN"}</span> Plain-English Bugreport Interpretation`;
    $("bugreportInterpBody").innerHTML = `
      <b>Hardware / Boot Integrity:</b> Device model <code>${escapeHtml(data.kernel_model || "Unknown")}</code> running <code>${escapeHtml(data.avb_summary?.buildvariant || "unknown")}</code> build with Android Verified Boot (AVB) = <code>${escapeHtml(data.avb_summary?.["androidboot.verifiedbootstate"] || "unknown")}</code>.<br>
      <b>Crash &amp; Kernel Findings:</b> Found <b>${data.tombstones.length} native crash tombstone(s)</b>, <b>${oomCount} OOM/memory hit(s)</b>, and <b>${panicCount} kernel error/warning line(s)</b>.
      ${data.tombstones.length ? `<br><b>Top Crash Ownership:</b> <code>${escapeHtml(data.tombstones[0].executable)}</code> &rarr; <b>${escapeHtml(data.tombstones[0].inferred_layer)}</b>.` : ""}
    `;

    if (data.tombstones.length === 0) {
      $("tombstonesWrap").innerHTML = `<span class="pill pass">0 Native Crash Tombstones Found</span>`;
    } else {
      $("tombstonesWrap").innerHTML = data.tombstones.map((t) => `
        <div class="finding P1">
          <div class="finding-top">
            <span class="pill red">NATIVE CRASH</span>
            <span class="finding-title"><code>${escapeHtml(t.executable)}</code></span>
          </div>
          <div class="finding-layer" style="margin-bottom:4px;">Owning Layer: ${escapeHtml(t.inferred_layer)}</div>
          <div class="finding-detail"><b>Signal:</b> ${escapeHtml(t.signal)}<br><b>${escapeHtml(t.abort_message || "")}</b><br><b>Time:</b> ${escapeHtml(t.timestamp)}</div>
          <pre class="logbox" style="max-height:130px;">${escapeHtml(t.header)}</pre>
        </div>
      `).join("");
    }

    const avbRows = [
      ["Machine Model", `<code>${escapeHtml(data.kernel_model || "—")}</code>`],
      ["Linux Kernel", `<code style="font-size:11px">${escapeHtml(data.kernel_version || "—")}</code>`],
      ["OTA Previous Version", `<code>${escapeHtml(data.ota_previous_version || "—")}</code>`],
      ...Object.entries(data.avb_summary || {}).map(([k, v]) => [k, `<code>${escapeHtml(v)}</code>`]),
    ];
    $("bugreportAvbTable").innerHTML = avbRows.map(([k, v]) => `<tr><td style="color:var(--muted)">${k}</td><td>${v}</td></tr>`).join("");

    renderLogViewer();
    toast(`Analyzed bugreport: ${data.tombstones.length} tombstone(s) & unlocked KERNEL LOG (dmesg)!`);
  } catch (e) {
    $("bugreportMeta").innerHTML = `<span class="hl-err">Request failed: ${escapeHtml(e)}</span>`;
  }
}

function renderLogViewer() {
  const cat = state.logCategory;
  let lines = [];
  if (cat === "live_dmesg") {
    lines = (state.latest?.dmesg_preview || "Capture a snapshot first.").split("\n");
  } else if (state.bugreport) {
    lines = cat === "kernel_head"
      ? (state.bugreport.kernel_head || [])
      : (state.bugreport.red_flags?.[cat] || []);
    if (lines.length === 0) lines = [`(No '${cat}' matches found in this bugreport — clean!)`];
  } else if (state.latest) {
    lines = (state.latest.dmesg_preview || "").split("\n");
  } else {
    lines = ["Load a bugreport.zip or capture a live snapshot to inspect logs."];
  }
  $("logViewerBox").innerHTML = lines.map((l) => {
    const safe = escapeHtml(l);
    if (/panic|oom|killed process|sigabrt|error|fail|timeout|reason=0x08/i.test(l)) return `<span class="hl-err">${safe}</span>`;
    if (/throttl|warn|9[0-9]{4}mC/i.test(l)) return `<span class="hl-warn">${safe}</span>`;
    return safe;
  }).join("\n");
}

// Dynamic Checklist
function renderChecklist() {
  const gate = $("gateSelect").value;
  const items = CHECKLISTS[gate] || [];
  $("checklistTitle").textContent = `${gate} Gate Execution Checklist`;

  let passed = 0, failed = 0;
  $("checklistTableBody").innerHTML = items.map((item) => {
    const st = state.checklistStatus[item.id] || "PENDING";
    if (st === "PASS") passed++;
    if (st === "FAIL") failed++;
    const note = state.checklistNotes[item.id] || "";
    return `<tr>
      <td><code>${item.id}</code></td>
      <td><b>${item.sub}</b></td>
      <td>${item.desc}</td>
      <td>
        <select data-cid="${item.id}" class="chk-status">
          <option value="PENDING" ${st === "PENDING" ? "selected" : ""}>⏳ Pending</option>
          <option value="PASS" ${st === "PASS" ? "selected" : ""}>✅ Pass</option>
          <option value="FAIL" ${st === "FAIL" ? "selected" : ""}>❌ Fail</option>
          <option value="BLOCKED" ${st === "BLOCKED" ? "selected" : ""}>⛔ Blocked</option>
        </select>
      </td>
      <td><input type="text" data-nid="${item.id}" class="chk-note" value="${escapeHtml(note)}" placeholder="SN / link / notes" style="width:100%"></td>
    </tr>`;
  }).join("");

  const pct = items.length ? Math.round((passed / items.length) * 100) : 0;
  $("checklistStats").textContent = `${passed} / ${items.length} Passed (${pct}%) | ${failed} Failed`;
  $("checklistStats").className = "pill " + (failed > 0 ? "red" : (pct >= 95 ? "pass" : "info"));
  $("badgeChecklist").textContent = `${pct}%`;

  document.querySelectorAll(".chk-status").forEach((sel) => {
    sel.addEventListener("change", (e) => {
      state.checklistStatus[e.target.dataset.cid] = e.target.value;
      renderChecklist();
    });
  });
  document.querySelectorAll(".chk-note").forEach((inp) => {
    inp.addEventListener("input", (e) => {
      state.checklistNotes[e.target.dataset.nid] = e.target.value;
    });
  });
}

// Visual Run Interpretation + Executive Markdown Report
function generateReleaseReport() {
  const gate = $("gateSelect").value;
  const runName = $("runNameInput").value.trim() || "QA_Run";
  const d = state.latest;
  const st = computeStats();
  const items = CHECKLISTS[gate] || [];
  const passed = items.filter((i) => state.checklistStatus[i.id] === "PASS").length;
  const failed = items.filter((i) => state.checklistStatus[i.id] === "FAIL").length;
  const pct = items.length ? ((passed / items.length) * 100).toFixed(1) : "0.0";

  const findings = d?.findings || [];
  const p0s = findings.filter((f) => f.severity === "P0");
  const p1s = findings.filter((f) => f.severity === "P1");
  const rec = (p0s.length > 0 || failed > 0) ? "HOLD (NO-GO)" : (p1s.length > 0 ? "CONDITIONAL GO (WITH MITIGATION)" : "GO");
  const boxCls = rec.startsWith("HOLD") ? "fail" : (rec.startsWith("CONDITIONAL") ? "warn" : "pass");
  const pillCls = rec.startsWith("HOLD") ? "red" : (rec.startsWith("CONDITIONAL") ? "warn" : "pass");

  // Render Visual Interpretation Card
  const summaryEl = $("visualRunSummary");
  if (!d) {
    summaryEl.className = "interp-box";
    summaryEl.innerHTML = `<div class="interp-headline"><span class="pill info">NO CAPTURE LOADED</span> Run a live soak or click "📊 Open &amp; Interpret" on a saved run on the Home tab.</div>`;
    $("reportSummaryCards").innerHTML = "";
  } else {
    summaryEl.className = `interp-box ${boxCls}`;
    summaryEl.innerHTML = `
      <div class="interp-headline"><span class="pill ${pillCls}">${rec}</span> Interpretation for Run: <code>${escapeHtml(runName)}</code> (${gate} Gate — ${state.samples.length} Samples)</div>
      <div class="interp-body">
        <b>Device:</b> ${escapeHtml(d.device.model || "Unknown")} (<code>${escapeHtml(d.device.hw_rev || "—")}</code>, Slot <code>${escapeHtml(d.device.slot || "—")}</code>, AVB <code>${escapeHtml(d.device.avb || "—")}</code>).<br>
        <b>Key Automated Takeaways:</b>
        Peak SoC Temp = <b>${st.peakCpu ?? "N/A"}°C</b> (${st.peakCpu != null && st.peakCpu > 85 ? "EXCEEDS 85°C ceiling" : "within safe thermal budget"}) &bull;
        Worst Frame Time = <b>${st.worstP99 != null ? `${st.worstP99}ms (~${st.worstFps1Pct} FPS 1% low)` : "Not measured (target a rendering app in FPS Lab)"}</b> &bull;
        Memory Drift = <b>${st.pssDriftPct != null ? `${st.pssDriftPct}%` : "Need 2+ samples"}</b> &bull;
        Blockers = <b>${p0s.length} P0 / ${p1s.length} P1</b> &bull;
        Checklist = <b>${passed}/${items.length} (${pct}%)</b>.
      </div>`;

    $("reportSummaryCards").innerHTML = `
      <div class="card"><div class="kpi-label">Peak SoC Temp</div><div class="kpi-val" style="color:${(st.peakCpu || 0) > 85 ? "var(--red)" : "var(--green)"}">${st.peakCpu ?? "--"}°C</div><div class="kpi-sub">Target &le; 85°C</div></div>
      <div class="card"><div class="kpi-label">Worst FPS 1% Low</div><div class="kpi-val" style="color:${(st.worstP99 || 0) > 22 ? "var(--red)" : "var(--green)"}">${st.worstFps1Pct ?? "--"}</div><div class="kpi-sub">p99: ${st.worstP99 ?? "--"} ms (Target &le; 22ms)</div></div>
      <div class="card"><div class="kpi-label">Memory PSS Drift</div><div class="kpi-val" style="color:${(st.pssDriftPct || 0) >= 15 ? "var(--red)" : "var(--green)"}">${st.pssDriftPct != null ? st.pssDriftPct + "%" : "--"}</div><div class="kpi-sub">Target &lt; 5% / hr</div></div>
      <div class="card"><div class="kpi-label">Gate Checklist</div><div class="kpi-val">${pct}%</div><div class="kpi-sub">${passed} Pass / ${failed} Fail</div></div>
    `;
  }

  const md = `# BeetleBench — ${gate} Release Readiness & Interpretation Report
**Run Name:** ${runName} | **Generated (UTC):** ${new Date().toISOString()}
**QA Recommendation:** **${rec}**

---

## 1. Device & Firmware Under Test
- **Model / Hardware Revision:** ${d?.device?.model || "N/A"} (${d?.device?.hw_rev || "N/A"})
- **Serial Number:** ${d?.device?.serial || "N/A"}
- **Build Type / Fingerprint:** ${d?.device?.build_type || "N/A"} | \`${d?.device?.fingerprint || "N/A"}\`
- **Linux Kernel:** \`${d?.device?.kernel || "N/A"}\`
- **Active A/B Slot / Android Verified Boot (AVB):** Slot \`${d?.device?.slot || "N/A"}\` | AVB: \`${d?.device?.avb || "N/A"}\`
- **Last Boot Reason:** \`${d?.device?.boot_reason || "N/A"}\`

## 2. Quantitative Soak & Telemetry Summary (${state.samples.length} Samples)
| Metric | Exit Target | Observed Result | Status |
| :--- | :---: | :---: | :---: |
| Gate Checklist Pass Rate | >= 95.0% | ${pct}% (${passed}/${items.length}, ${failed} Fail) | ${failed === 0 && parseFloat(pct) >= 95 ? "PASS" : "REVIEW"} |
| Peak SoC CPU Temperature | <= 85.0 °C | ${st.peakCpu ?? "N/A"} °C | ${st.peakCpu != null && st.peakCpu > 85 ? "FAIL" : "PASS"} |
| Worst Frame Time (99th Pct) | <= 22 ms (45 FPS 1% low) | ${st.worstP99 != null ? st.worstP99 + " ms (" + st.worstFps1Pct + " FPS) — " + st.fpsPattern + " (" + st.fpsBreachCount + "/" + st.fpsBucketCount + " buckets, streak " + st.fpsMaxStreak + ")" : "N/A"} | ${st.fpsPattern === "SUSTAINED" || st.fpsPattern === "REPEATED" ? "FAIL" : (st.fpsPattern === "ISOLATED" ? "WATCH (1-time dip)" : "PASS")} |
| Memory (PSS) Drift | < +5.0% / hr | ${st.pssDriftPct != null ? st.pssDriftPct + "%" : "Need 2+ samples"} | ${st.pssDriftPct != null && st.pssDriftPct > 5 ? "WARN" : "PASS"} |
| Wi-Fi Band & Signal (RSSI) | Within ±5 dBm baseline | ${d?.wifi?.band || "N/A"} (${d?.wifi?.rssi_dbm ?? "N/A"} dBm) | INFO |

## 3. Automated 4-Layer Triage Findings
${findings.length ? findings.map((f) => `- **[${f.severity}] [${f.layer}]** ${f.title} — ${f.detail}`).join("\n") : "- No automated findings recorded yet."}

${state.bugreport ? `## 4. Bugreport.zip Deep Analysis (${state.bugreport.zip_path})
- **OTA Previous Version:** \`${state.bugreport.ota_previous_version || "N/A"}\`
- **Native Crash Tombstones Found:** ${state.bugreport.tombstones.length}
${state.bugreport.tombstones.map((t) => `  - \`${t.executable}\` (${t.signal}) -> **${t.inferred_layer}**`).join("\n")}
` : ""}
## 5. Checklist Breakdown
${items.map((i) => `- [${state.checklistStatus[i.id] === "PASS" ? "x" : " "}] **${i.id} (${i.sub}):** ${state.checklistStatus[i.id] || "PENDING"}${state.checklistNotes[i.id] ? " — " + state.checklistNotes[i.id] : ""}`).join("\n")}
`;
  $("reportHeading").textContent = `Executive Release Readiness Report (${rec})`;
  $("reportOutput").value = md;
}

function generateJiraBugReport() {
  const d = state.latest;
  const topFinding = (d?.findings || []).find((f) => f.severity === "P0" || f.severity === "P1") || (d?.findings || [])[0];
  const md = `# [Jira Bug Report] ${topFinding ? `[${topFinding.layer}] ${topFinding.title}` : "[Layer] Concise Symptom + Condition"}

- **Severity:** ${topFinding?.severity || "P1"}
- **Suspected Owning Layer:** ${topFinding?.layer || "Layer 2A: Console Firmware / Kernel"}
- **Cross-Unit Repro Proof:** ___ / ___ attempts across ___ distinct devices (confirm N >= 2!)

## Environment & Versions
- **Serial Number:** \`${d?.device?.serial || "N/A"}\`
- **Hardware Revision:** \`${d?.device?.hw_rev || "N/A"}\`
- **OS / Android Fingerprint:** \`${d?.device?.fingerprint || "N/A"}\`
- **Linux Kernel:** \`${d?.device?.kernel || "N/A"}\`
- **Active A/B Slot / AVB / Boot Reason:** \`${d?.device?.slot || "N/A"}\` / \`${d?.device?.avb || "N/A"}\` / \`${d?.device?.boot_reason || "N/A"}\`
- **Wi-Fi / Band / RSSI:** ${d?.wifi?.band || "N/A"} (${d?.wifi?.frequency_mhz || "--"} MHz, ${d?.wifi?.rssi_dbm ?? "--"} dBm)

## Observed Telemetry Snapshot
- **CPU Temp / Throttle:** ${d?.thermals?.cpu_c ?? "--"}°C (${d?.thermals?.status_label || "--"})
- **Memory (${d?.package_name || "pkg"}):** Total PSS = ${d?.memory?.total_pss_mb ?? "--"} MB | Native Heap = ${d?.memory?.native_heap_mb ?? "--"} MB
- **Frame Pacing:** p99 = ${d?.gfx?.p99_ms ?? "--"} ms | Jank = ${d?.gfx?.jank_pct ?? "--"}%

## Smoking-Gun Log Excerpt
\`\`\`text
${(d?.dmesg_preview || "").split("\n").slice(-8).join("\n")}
\`\`\`

## Evidence Packet Attached
- [x] BeetleBench timestamped \`.zip\` bundle (\`soak_telemetry.csv\`, device metadata, logs, report)
- [ ] Video / photo (if HDMI, camera, or peripheral UX defect)
`;
  $("reportHeading").textContent = "Jira-Ready Hardware / Firmware Bug Report";
  $("reportOutput").value = md;
}

// Save AND Immediately Open Interpretation
async function saveEvidenceBundle() {
  if (state.samples.length === 0) {
    toast("Capture at least 1 snapshot before saving a Run!");
    return;
  }
  generateReleaseReport();
  const payload = {
    run_name: $("runNameInput").value.trim() || "beetlebench_run",
    gate: $("gateSelect").value,
    samples: state.samples,
    checklist_status: state.checklistStatus,
    checklist_notes: state.checklistNotes,
    report_markdown: $("reportOutput").value,
  };
  const res = await fetch("/api/save_run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }).then((r) => r.json());

  if (res.ok) {
    await loadSavedRuns();
    switchView("report");
    toast(`Saved ${res.bundle_name} — opened Run Interpretation Report!`);
  } else {
    toast("Failed to save bundle.");
  }
}

// Open & Interpret Any Previously Saved Run .zip Back Into the Studio!
async function openSavedRun(bundleName) {
  if (state.pollTimer) togglePolling();
  const res = await fetch(`/api/load_run?name=${encodeURIComponent(bundleName)}`).then((r) => r.json());
  if (!res.ok) {
    toast(`Could not load run: ${res.error}`);
    return;
  }
  state.samples = res.samples || [];
  state.latest = state.samples.length ? state.samples[state.samples.length - 1] : null;
  state.scrubIndex = Math.max(0, state.samples.length - 1);
  state.checklistStatus = res.checklist_status || {};
  state.checklistNotes = res.checklist_notes || {};
  state.loadedRunName = bundleName;

  if (res.run_name) $("runNameInput").value = res.run_name;
  if (res.gate && CHECKLISTS[res.gate]) $("gateSelect").value = res.gate;

  $("loadedRunBannerText").innerHTML = `📂 Viewing Saved Run Archive: <b>${escapeHtml(bundleName)}</b> (${state.samples.length} samples reloaded across all Labs &amp; Charts)`;
  $("loadedRunBanner").classList.add("visible");

  renderChecklist();
  renderAll();
  generateReleaseReport();
  switchView("report");
  toast(`Loaded ${bundleName} — inspect Interpretation Report or click any Lab to view its charts!`);
}

async function loadSavedRuns() {
  const res = await fetch("/api/runs").then((r) => r.json());
  const runs = res.runs || [];
  $("badgeRuns").textContent = runs.length;
  $("savedRunsTable").innerHTML = runs.length
    ? runs.map((r) => `<tr>
        <td><code>${escapeHtml(r.name)}</code></td>
        <td>${r.size_kb} KB</td>
        <td>${r.modified}</td>
        <td style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="sm primary btn-open-run" data-run="${escapeHtml(r.name)}">📊 Open &amp; Interpret</button>
          <a href="/api/download_bundle?name=${encodeURIComponent(r.name)}" style="color:var(--accent); font-weight:700; align-self:center; font-size:12px;">⬇ Download .zip</a>
        </td>
      </tr>`).join("")
    : `<tr><td colspan="4" style="color:var(--muted)">No saved runs yet. Capture a live soak or snapshot, then click <b>💾 Save &amp; Interpret Run</b>.</td></tr>`;

  document.querySelectorAll(".btn-open-run").forEach((btn) => {
    btn.addEventListener("click", () => openSavedRun(btn.dataset.run));
  });
}

// Event Wiring
$("btnCaptureOnce").addEventListener("click", captureSnapshot);
$("btnCaptureFps").addEventListener("click", captureSnapshot);
$("btnCaptureMem").addEventListener("click", captureSnapshot);
$("btnTogglePoll").addEventListener("click", togglePolling);
$("btnSaveBundle").addEventListener("click", saveEvidenceBundle);
$("btnRefreshDevices").addEventListener("click", refreshDevices);
$("btnReloadRuns").addEventListener("click", loadSavedRuns);
$("btnAnalyzeBugreport").addEventListener("click", analyzeBugreport);
$("btnDetectPkg").addEventListener("click", detectForegroundApp);
$("btnDetectPkgMem").addEventListener("click", detectForegroundApp);
$("btnResetGfx").addEventListener("click", resetGfxCounters);
$("btnTargetSys").addEventListener("click", () => { $("pkgInput").value = "system_server"; toast("Memory target set to system_server."); });
$("btnThermalClear").addEventListener("click", () => { state.samples = []; renderCharts(); toast("Cleared run samples."); });
$("btnClearLoadedRun").addEventListener("click", () => {
  state.loadedRunName = null;
  state.samples = [];
  state.latest = null;
  $("loadedRunBanner").classList.remove("visible");
  renderCharts();
  toast("Cleared loaded archive — ready for a fresh live run.");
});
$("gateSelect").addEventListener("change", renderChecklist);
$("btnMarkAllPass").addEventListener("click", () => {
  (CHECKLISTS[$("gateSelect").value] || []).forEach((i) => { state.checklistStatus[i.id] = "PASS"; });
  renderChecklist();
});
$("btnResetChecklist").addEventListener("click", () => {
  (CHECKLISTS[$("gateSelect").value] || []).forEach((i) => { state.checklistStatus[i.id] = "PENDING"; });
  renderChecklist();
});
$("btnGenReleaseReport").addEventListener("click", generateReleaseReport);
$("btnGenBugTicket").addEventListener("click", generateJiraBugReport);
$("btnCopyReport").addEventListener("click", () => {
  navigator.clipboard.writeText($("reportOutput").value);
  toast("Copied Markdown report to clipboard!");
});
$("btnDownloadMd").addEventListener("click", () => {
  const blob = new Blob([$("reportOutput").value], { type: "text/markdown" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${$("runNameInput").value.trim() || "beetlebench_report"}.md`;
  a.click();
});
$("btnPrintPdf").addEventListener("click", () => window.print());
$("btnSleepWake").addEventListener("click", async () => {
  if ($("sourceSelect").value !== "live") {
    toast("Switch Data Source to 'Live ADB Device' to trigger physical sleep/wake.");
    return;
  }
  const res = await fetch("/api/action/sleep_wake", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ serial: state.activeSerial }),
  }).then((r) => r.json());
  toast(res.message || "Sleep/Wake triggered.");
});

async function loadPvtVariance(useDemo = false) {
  const res = await fetch(`/api/pvt_compare?demo=${useDemo ? "1" : "0"}`).then((r) => r.json());
  if (!res.ok) return;
  $("badgePvt").textContent = res.unit_count;
  const med = res.medians || {};
  $("pvtMedianCards").innerHTML = `
    <div class="card"><div class="kpi-label">Cohort Median Cold Boot</div><div class="kpi-val">${med.boot_s != null ? med.boot_s + " s" : "N/A"}</div><div class="kpi-sub">Tolerance: &le; +3.0s above median</div></div>
    <div class="card"><div class="kpi-label">Cohort Median Wi-Fi RSSI</div><div class="kpi-val">${med.rssi_dbm != null ? med.rssi_dbm + " dBm" : "N/A"}</div><div class="kpi-sub">Tolerance: within &plusmn;5 dBm (catches bad antenna)</div></div>
    <div class="card"><div class="kpi-label">Cohort Median Peak SoC</div><div class="kpi-val">${med.peak_temp_c != null ? med.peak_temp_c + " °C" : "N/A"}</div><div class="kpi-sub">Tolerance: within &plusmn;6°C (catches bad TIM pad)</div></div>
  `;

  const box = $("pvtInterpBox");
  if (res.unit_count === 0) {
    box.className = "interp-box";
    box.innerHTML = `<div class="interp-headline"><span class="pill info">NO SAVED RUNS</span> Save runs from multiple devices (or click "🧪 Load 6-Unit Pilot Demo") to compare unit-to-unit variance.</div>`;
    $("pvtTableBody").innerHTML = `<tr><td colspan="8" style="color:var(--muted)">No saved unit runs found in <code>runs/</code> yet.</td></tr>`;
    return;
  }

  const hasOutliers = res.outlier_count > 0;
  box.className = "interp-box " + (hasOutliers ? "fail" : "pass");
  box.innerHTML = `
    <div class="interp-headline"><span class="pill ${hasOutliers ? "red" : "pass"}">${hasOutliers ? `${res.outlier_count} OUTLIER UNIT(S) FLAGGED` : "COHORT CONSISTENT — PASS"}</span> ${res.demo ? "6-Unit PVT Pilot Demo" : `Comparing ${res.unit_count} Saved Run(s)`}</div>
    <div class="interp-body">${hasOutliers
      ? "One or more pilot units deviated outside factory tolerances. Quarantine flagged serial numbers for Hardware Failure Analysis (FA) and audit Factory End-of-Line Test (EOLT) station thresholds before signing Mass Production (MP) Go/No-Go."
      : "All sampled units sit cleanly within cohort tolerances for boot time, RF signal strength, and thermal performance."}</div>`;

  $("pvtTableBody").innerHTML = (res.units || []).map((u) => `
    <tr>
      <td><b><code>${escapeHtml(u.serial)}</code></b><div style="font-size:10.5px; color:var(--muted)">${escapeHtml(u.run_file)}</div></td>
      <td><code>${escapeHtml(u.hw_rev)}</code></td>
      <td>${u.boot_s != null ? u.boot_s + "s" : "—"}</td>
      <td>${u.rssi_dbm != null ? u.rssi_dbm + " dBm" : "—"}</td>
      <td>${u.peak_temp_c != null ? u.peak_temp_c + "°C" : "—"}</td>
      <td>${u.worst_p99_ms != null ? u.worst_p99_ms + " ms" : "—"}</td>
      <td><code>${escapeHtml(u.slot)}</code> / <span class="pill ${u.avb === "green" ? "pass" : "warn"}">${escapeHtml(u.avb)}</span></td>
      <td>
        <span class="pill ${u.status === "OUTLIER" ? "red" : "pass"}">${u.status}</span>
        ${u.flags.length ? `<div style="font-size:11px; color:#fca5a5; margin-top:4px;">${u.flags.map(escapeHtml).join("<br>")}</div>` : ""}
      </td>
    </tr>
  `).join("");
}

// Timeline Scrubber Wiring
$("scrubberRange").addEventListener("input", (e) => setScrubIndex(parseInt(e.target.value, 10)));
$("btnScrubFirst").addEventListener("click", () => setScrubIndex(0));
$("btnScrubPrev").addEventListener("click", () => setScrubIndex(state.scrubIndex - 1));
$("btnScrubNext").addEventListener("click", () => setScrubIndex(state.scrubIndex + 1));
$("btnScrubLast").addEventListener("click", () => setScrubIndex(state.samples.length - 1));
$("btnScrubPlay").addEventListener("click", toggleScrubPlay);
$("btnJumpTemp").addEventListener("click", () => jumpToSpike("temp"));
$("btnJumpCpu").addEventListener("click", () => jumpToSpike("cpu"));
$("btnJumpRam").addEventListener("click", () => jumpToSpike("ram"));
$("btnJumpFps").addEventListener("click", () => jumpToSpike("fps"));
$("syncedLogFilter").addEventListener("input", renderTimelineSyncedLogs);
$("btnCaptureFullBugreport").addEventListener("click", captureLiveBugreport);
$("btnLoadPvtSaved").addEventListener("click", () => loadPvtVariance(false));
$("btnLoadPvtDemo").addEventListener("click", () => loadPvtVariance(true));

// Boot
refreshDevices();
renderChecklist();
loadSavedRuns();
renderCharts();
renderTimeline();
