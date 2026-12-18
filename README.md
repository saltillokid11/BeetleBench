<div align="center">
  <img src="assets/beetlebench-icon.png" alt="BeetleBench Logo" width="120" height="120" />
  <h1>BeetleBench</h1>
  <p><strong>A zero-dependency QA workbench for testing hardware, firmware, and embedded Android (AOSP) devices.</strong></p>

  <p>
    <img src="https://img.shields.io/badge/Python-3.10%2B-38bdf8?style=flat-square&logo=python&logoColor=white" alt="Python 3.10+"/>
    <img src="https://img.shields.io/badge/Dependencies-Zero-22c55e?style=flat-square" alt="Zero Dependencies"/>
    <img src="https://img.shields.io/badge/ADB%20%2B%20Bugreport-Supported-818cf8?style=flat-square" alt="ADB Supported"/>
    <img src="https://img.shields.io/badge/Device--Agnostic-Android%20%2F%20AOSP-f59e0b?style=flat-square" alt="Device Agnostic"/>
    <img src="https://img.shields.io/badge/License-MIT-slate?style=flat-square" alt="MIT License"/>
  </p>
</div>

---

## What Is BeetleBench?

A **beetle** is a hard-shell bug — **BeetleBench** is a lightweight, local testbench UI for finding, isolating, and reporting **hardware, firmware, kernel, peripheral, and embedded Android OS bugs** per test run.

While developer profilers like Android Studio focus on app code, **BeetleBench** is built specifically for **Hardware & System QA workflows**:

- **Live Telemetry & Soak Profiling** — Track CPU/GPU/RF/skin temperatures, 8-core CPU clock throttling, RAM leaks (`PSS` & `Native Heap`), Battery %, and FPS 1% lows (`p99` frame time).
- **Video-Editor Timeline Scrubber** — Scrub horizontally across synchronized charts and inspect the exact **time-synced `logcat` and kernel `dmesg` logs** at any spike.
- **Locked Retail `adb bugreport` Analyzer** — Unlock `KERNEL LOG (dmesg)`, Native Crash Tombstones (auto-classified by owning layer), Android Verified Boot (`AVB`), and `update_engine` OTA history from locked `user` builds.
- **Per-Gate Execution & Reporting** — Switch checklists automatically by test gate (`EVT`, `DVT`, `PVT`, `Firmware-Only`, `OS-Only`, `BT Peripheral MCU`), save timestamped `.zip` evidence bundles, reopen past runs for visual interpretation, and export **Go / Conditional Go / Hold** or **Jira Bug Reports**.

> **Works anywhere, completely offline:** No `npm install`, no Docker, and no external Python packages required. Includes built-in **DVT Demo modes** so you can try every chart, scrubber, and report immediately without plugging in hardware.

---

## Quick Start (30 Seconds)

### Requirements
- **Python 3.10+** (`python3 --version`)
- **Android Platform-Tools (`adb`)** *(optional — only needed for live USB/TCP devices; Demo Mode and Bugreport Analyzer work without `adb`)*

### Run It

```bash
# 1. Clone the repo
git clone https://github.com/<your-username>/beetlebench.git
cd beetlebench

# 2. Launch (Linux / macOS)
./start_beetlebench.sh
```

**Windows (PowerShell):**
```powershell
.\start_beetlebench.ps1
```

**Or run directly on any OS:**
```bash
python3 server.py
```

Open **`http://127.0.0.1:8765`** in your browser.  
*(Need a custom port? Run `BEETLEBENCH_PORT=9000 python3 server.py`.)*

---

## Three Ways to Use BeetleBench

### 1. Live Hardware over USB / TCP (`ADB`)
1. Connect any Android / AOSP console, TV box, VR headset, tablet, or phone (`adb devices` shows `device`).
2. Keep **Data Source** set to **Live ADB Device (Auto)**.
3. Pick your **Test Gate** (`EVT`, `DVT`, `PVT`, etc.), click **📸 Capture Once** or **▶ Start Live Soak**, then click **💾 Save & Interpret Run**.

### 2. Offline Demo Mode (No Device Needed)
1. Switch **Data Source** in the top bar to **Demo: DVT Device (Healthy)** or **Demo: DVT Device (Thermal / OOM / Coex Fault)**.
2. Click **▶ Start Live Soak** for 15–20 seconds.
3. Open **🎬 Timeline Scrubber & Logs** and drag across the spikes (or click **🔥 Peak Temp** / **🧠 Peak RAM**) to see synchronized telemetry and logs in action.

### 3. Locked Retail `adb bugreport` Analysis
1. Capture a report from any locked `user` device: `adb bugreport ./device_bugreport.zip`
2. Open **📦 Bugreport `.zip` Analyzer** in the sidebar, paste the path to your `.zip`, and click **🔍 Analyze Bugreport `.zip`**.
3. BeetleBench streams the archive directly (no manual unzipping) to extract `KERNEL LOG (dmesg)`, `AVB` security flags, OTA history, and auto-isolated Native Crash Tombstones.

---

## Workbench Sections

| Section | What It Helps You Test & Interpret |
| :--- | :--- |
| **🏠 Start Here & Saved Runs** | 3-step quick guide, device identity card, 4-layer triage findings, and a **Saved Runs Library (`runs/`)** where clicking **📊 Open & Interpret** reloads any previous `.zip` run back into all charts and reports. |
| **🎬 Timeline Scrubber & Logs** | Horizontal video-editor scrubber bar + 4 stacked clickable/draggable tracks (**Thermals**, **CPU Clocks**, **RAM**, **Battery & FPS**) synced to live `logcat` / `dmesg` logs, plus **Jump to Spike** buttons and 1-click **Capture Lower-Level Kernel Bugreport**. |
| **🔥 Thermal & CPU Lab** | Guided 3-step soak instructions, multi-sensor thermal chart (`85°C` ceiling), CPU & **GPU clock** charts, 8-core utilization bars, and a plain-English thermal throttling verdict. |
| **🎮 FPS & Frame-Pacing Lab** | Guided 3-step FPS workflow with **🔍 Auto-Detect Open App** and **↺ Reset Frame Counters (`gfxinfo reset`)**, graphing `p99` frame time (`16.67ms = 60 FPS`, `22ms = 45 FPS 1% low`) and Jank %. |
| **🧠 Memory Leak Lab** | Process switcher (`system_server` vs. foreground app), live **Total `PSS` vs. C/C++ `Native Heap`** graph, drift % calculation, and automated leak diagnosis. |
| **📡 Wi-Fi, BT, Cam & HDMI** | **Display / HDMI resolution, refresh rate (`Hz`), `HDMI-CEC`, and audio underruns**; `2.4 GHz` vs. `5 GHz` signal strength (`RSSI`) & coexistence risk; copy-paste `tc/netem` & `tcpdump` commands; Bluetooth HCI disconnect decoder (`0x08`, `0x13`, `0x16`, `0x3E`); Camera `ISP` lock check; eMMC fullness gauges; DropBox crashes; and 1-click Sleep/Wake. |
| **🔄 OTA & Slot A/B Lab** | Visual **Slot A vs. Slot B vs. Shared `/userdata`** layout, Android Verified Boot (`AVB`) state, live **`update_engine` OTA log stream**, **`/sys/fs/pstore` persistent kernel crash logs**, and `update_engine` error-code decoder (`0`, `9`, `12`, `48`, `52`). |
| **📦 Bugreport `.zip` Analyzer** | Unlocks `KERNEL LOG (dmesg)` on locked retail builds, generates a plain-English archive summary, classifies tombstones by layer, and filters kernel red flags. |
| **🏭 PVT Multi-Unit Variance** | Side-by-side comparison across multiple saved unit runs (or a built-in **6-Unit Pilot Demo**) computing cohort medians and auto-flagging factory outliers (`> +3s` boot, `> 5 dBm` weak antenna, `> +6°C` bad thermal pad, or FPS 1% low stutter). |
| **✅ Gate Checklist** | Dynamic pass/fail checklist tailored to `EVT`, `DVT`, `PVT`, `Firmware-Only`, `OS-Only`, or `BT Peripheral MCU` runs with live `>= 95%` pass-rate tracking. |
| **📊 Run Interpretation & Export** | Visual executive verdict (**Go / Conditional Go / Hold**) + auto-generated Release Readiness & Jira Bug reports with Copy Markdown, Download `.md`, Print/PDF, and `.zip` evidence bundle export. |

---

## Project Layout

```text
beetlebench/
├── assets/
│   └── beetlebench-icon.png   # Project logo for GitHub & docs
├── web/
│   ├── icon.svg               # Vector favicon & navbar emblem
│   ├── index.html             # 10-section QA workbench UI
│   ├── styles.css             # Dark engineering theme + print/PDF styles
│   └── app.js                 # Live charts, timeline scrubber & report engine
├── server.py                  # Zero-dependency Python 3 stdlib backend
├── start_beetlebench.sh       # Linux / macOS launcher
├── start_beetlebench.ps1      # Windows PowerShell launcher
├── LICENSE                    # MIT License
└── runs/                      # Local saved evidence bundles (.zip) — gitignored
```

---

## Plain-English Acronym Reference

<details>
<summary>Click to expand hardware, firmware, and Android QA terms used in BeetleBench</summary>

| Term | Plain-English Meaning |
| :--- | :--- |
| **ADB** | **Android Debug Bridge** — command-line tool for communicating with Android/AOSP devices. |
| **AVB** | **Android Verified Boot** — cryptographic boot check (`green` = locked, untampered production build). |
| **BLE DFU** | **Bluetooth Low Energy Device Firmware Update** — wireless firmware update for a Bluetooth peripheral Microcontroller (`MCU`). |
| **EVT / DVT / PVT** | **Engineering Validation Test** (board bring-up) → **Design Validation Test** (final enclosure stress) → **Production Validation Test** (factory pilot consistency). |
| **HAL** | **Hardware Abstraction Layer** — bridge between Linux kernel drivers and Android system services. |
| **ISP** | **Image Signal Processor** — hardware/driver pipeline for camera video streams. |
| **OOM** | **Out of Memory** — Linux kernel terminating a leaking process to protect system stability. |
| **OTA** | **Over-the-Air** — wireless OS/firmware update (Android Seamless Slot A/B via `update_engine`). |
| **PCAP** | **Packet Capture** — recorded network traffic file (`.pcap`) captured via `tcpdump`. |
| **PSS** | **Proportional Set Size** — accurate per-process RAM usage metric in `dumpsys meminfo`. |
| **RSSI** | **Received Signal Strength Indicator** — Wi-Fi/RF signal strength in `dBm` (closer to `0` is stronger). |
| **`tc/netem`** | **Linux Traffic Control / Network Emulator** — injects realistic packet loss, jitter, latency, and dropouts. |

</details>

---

## License

Released under the [MIT License](LICENSE).
