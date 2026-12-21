#!/usr/bin/env python3
"""
BeetleBench — Local Hardware, Firmware & Embedded Android QA Workbench Backend
Zero external Python dependencies (Python 3.10+ stdlib only).
Bridges the browser UI to:
  1. Live ADB devices (Android / AOSP embedded consoles, TV boxes, VR headsets, phones)
  2. Real adb bugreport .zip archives (unlocks KERNEL LOG dmesg & tombstones on locked 'user' builds)
  3. Simulated DVT Demo mode (Healthy & Fault-Injected presets for instant offline testing)
  4. Persistent per-run telemetry, checklists, evidence bundles (.zip), and reports
"""

from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
import json
import math
import os
import re
import shutil
import subprocess
import time
import zipfile
from datetime import datetime, timezone
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
WEB_DIR = BASE_DIR / "web"
RUNS_DIR = BASE_DIR / "runs"
RUNS_DIR.mkdir(exist_ok=True)


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def run_cmd(args: list[str], timeout: int = 12) -> tuple[int, str, str]:
    try:
        res = subprocess.run(
            args, capture_output=True, text=True, timeout=timeout
        )
        return res.returncode, res.stdout.strip(), res.stderr.strip()
    except FileNotFoundError:
        return 127, "", f"Command not found: {args[0]}"
    except subprocess.TimeoutExpired:
        return 124, "", f"Command timed out after {timeout}s"
    except Exception as exc:
        return 1, "", str(exc)


def adb_shell(serial: str | None, cmd: str, timeout: int = 10) -> tuple[int, str, str]:
    base = ["adb"]
    if serial:
        base += ["-s", serial]
    base += ["shell", cmd]
    return run_cmd(base, timeout=timeout)


def list_adb_devices() -> list[dict]:
    code, out, _ = run_cmd(["adb", "devices", "-l"], timeout=5)
    devices = []
    if code != 0:
        return devices
    for line in out.splitlines()[1:]:
        line = line.strip()
        if not line:
            continue
        parts = line.split()
        if len(parts) >= 2:
            serial, state = parts[0], parts[1]
            meta = {}
            for p in parts[2:]:
                if ":" in p:
                    k, v = p.split(":", 1)
                    meta[k] = v
            devices.append({
                "serial": serial,
                "state": state,
                "model": meta.get("model", meta.get("product", "Android Device")),
                "device": meta.get("device", ""),
            })
    return devices


def parse_thermalservice(raw: str) -> dict:
    sensors = []
    thresholds = {}
    max_status = 0
    for line in raw.splitlines():
        m = re.search(
            r"Temperature\{mValue=([-\d.]+),\s*mType=(\d+),\s*mName=([^,]+),\s*mStatus=(\d+)\}",
            line,
        )
        if m:
            val = round(float(m.group(1)), 1)
            stype = int(m.group(2))
            name = m.group(3).strip()
            status = int(m.group(4))
            if status > max_status:
                max_status = status
            sensors.append({"name": name, "value_c": val, "type": stype, "status": status})
            continue
        mt = re.search(
            r"TemperatureThreshold\{mType=(\d+),\s*mName=([^,]+),\s*mHotThrottlingThresholds=\[([^\]]+)\]",
            line,
        )
        if mt:
            name = mt.group(2).strip()
            vals = [v.strip() for v in mt.group(3).split(",")]
            thresholds[name] = vals

    # Deduplicate keeping last (most recent HAL reading) per sensor name
    latest = {}
    for s in sensors:
        latest[s["name"]] = s

    def pick(patterns: list[str]) -> float | None:
        for pat in patterns:
            for name, s in latest.items():
                if re.search(pat, name, re.I):
                    return s["value_c"]
        return None

    cpu_c = pick([r"^cpuss-0", r"^cpu-1-0", r"^soc_thermal", r"^cpu"])
    gpu_c = pick([r"^gpuss-0", r"^gpu"])
    rfpa_c = pick([r"^rfpa", r"wlan", r"wifi"])
    skin_c = pick([r"front-panel", r"skin", r"pcb1", r"case"])

    status_labels = {
        0: "NONE (Healthy)",
        1: "LIGHT Throttling",
        2: "MODERATE Throttling",
        3: "SEVERE Throttling",
        4: "CRITICAL Throttling",
        5: "EMERGENCY",
        6: "SHUTDOWN",
    }
    return {
        "cpu_c": cpu_c,
        "gpu_c": gpu_c,
        "rfpa_c": rfpa_c,
        "skin_c": skin_c,
        "max_status": max_status,
        "status_label": status_labels.get(max_status, f"Status {max_status}"),
        "sensors": list(latest.values())[:24],
        "thresholds": {
            k: v for k, v in thresholds.items()
            if any(x != "NaN" for x in v)
        },
    }


def parse_cpu_freqs(raw: str) -> list[dict]:
    cores = []
    for line in raw.splitlines():
        m = re.match(r"(cpu\d+):\s*cur=(\d+)\s+max=(\d+)", line.strip())
        if m:
            cur_mhz = round(int(m.group(2)) / 1000)
            max_mhz = round(int(m.group(3)) / 1000)
            pct = round((cur_mhz / max_mhz) * 100, 1) if max_mhz else 0
            cores.append({
                "core": m.group(1),
                "cur_mhz": cur_mhz,
                "max_mhz": max_mhz,
                "pct": pct,
            })
    return cores


def parse_wifi(raw: str) -> dict:
    info = {
        "ssid": "Unknown",
        "frequency_mhz": None,
        "band": "Unknown",
        "rssi_dbm": None,
        "link_speed_mbps": None,
        "wifi_standard": None,
        "ip": None,
        "coex_risk": "LOW",
    }
    m_ssid = re.search(r'SSID:\s*"([^"]+)"', raw)
    if m_ssid:
        info["ssid"] = m_ssid.group(1)
    m_freq = re.search(r"Frequency:\s*(\d+)\s*MHz", raw)
    if m_freq:
        freq = int(m_freq.group(1))
        info["frequency_mhz"] = freq
        if 2400 <= freq <= 2500:
            info["band"] = "2.4 GHz"
            info["coex_risk"] = "ELEVATED (Shared 2.4 GHz band with Bluetooth 5.0)"
        elif freq >= 5000:
            info["band"] = "5 GHz"
            info["coex_risk"] = "LOW (Separated from 2.4 GHz Bluetooth)"
    m_rssi = re.search(r"RSSI:\s*(-?\d+)", raw)
    if m_rssi:
        info["rssi_dbm"] = int(m_rssi.group(1))
    m_spd = re.search(r"Link speed:\s*(\d+)\s*Mbps", raw)
    if m_spd:
        info["link_speed_mbps"] = int(m_spd.group(1))
    m_std = re.search(r"Wi-Fi standard:\s*(\d+)", raw)
    if m_std:
        info["wifi_standard"] = f"Wi-Fi {m_std.group(1)}"
    m_ip = re.search(r"IP:\s*/?([\d.]+)", raw)
    if m_ip:
        info["ip"] = m_ip.group(1)
    return info


def parse_meminfo(raw: str) -> dict:
    res = {"total_pss_mb": None, "total_rss_mb": None, "native_heap_mb": None, "dalvik_heap_mb": None, "graphics_mb": None}
    m = re.search(r"TOTAL PSS:\s+(\d+)", raw)
    if m:
        res["total_pss_mb"] = round(int(m.group(1)) / 1024, 1)
    m = re.search(r"TOTAL RSS:\s+(\d+)", raw)
    if m:
        res["total_rss_mb"] = round(int(m.group(1)) / 1024, 1)
    m = re.search(r"Native Heap\s+(\d+)", raw)
    if m:
        res["native_heap_mb"] = round(int(m.group(1)) / 1024, 1)
    m = re.search(r"Dalvik Heap\s+(\d+)", raw)
    if m:
        res["dalvik_heap_mb"] = round(int(m.group(1)) / 1024, 1)
    m = re.search(r"Graphics\s+(\d+)", raw)
    if m:
        res["graphics_mb"] = round(int(m.group(1)) / 1024, 1)
    return res


def parse_gfxinfo(raw: str) -> dict:
    res = {"total_frames": None, "jank_pct": None, "p50_ms": None, "p90_ms": None, "p95_ms": None, "p99_ms": None, "est_fps_1pct_low": None}
    m = re.search(r"Total frames rendered:\s*(\d+)", raw)
    if m:
        res["total_frames"] = int(m.group(1))
    m = re.search(r"Janky frames:\s*\d+\s*\(([\d.]+)%\)", raw)
    if m:
        res["jank_pct"] = float(m.group(1))
    for pct_key, label in [("p50_ms", "50th"), ("p90_ms", "90th"), ("p95_ms", "95th"), ("p99_ms", "99th")]:
        m = re.search(rf"{label} percentile:\s*(\d+)ms", raw)
        if m:
            res[pct_key] = int(m.group(1))
    if res["p99_ms"] and res["p99_ms"] > 0:
        res["est_fps_1pct_low"] = round(1000.0 / res["p99_ms"], 1)
    return res


def parse_storage(raw: str) -> list[dict]:
    rows = []
    for line in raw.splitlines()[1:]:
        parts = line.split()
        if len(parts) >= 6:
            mount = parts[5]
            if mount in ("/", "/data", "/vendor", "/system", "/sdcard", "/storage/emulated"):
                use_pct = int(parts[4].replace("%", "")) if parts[4].endswith("%") else 0
                rows.append({
                    "filesystem": parts[0],
                    "size": parts[1],
                    "used": parts[2],
                    "avail": parts[3],
                    "use_pct": use_pct,
                    "mount": mount,
                })
    return rows


def parse_display_audio(disp_raw: str, cec_raw: str, audio_raw: str) -> dict:
    info = {
        "resolution": "Unknown",
        "refresh_hz": None,
        "display_state": "Unknown",
        "cec_status": "Not exposed / N/A",
        "audio_underruns": 0,
        "audio_sample_rate": "Unknown",
    }
    m_res = re.search(r"(\d{3,4})\s*x\s*(\d{3,4})", disp_raw)
    if m_res:
        info["resolution"] = f"{m_res.group(1)}x{m_res.group(2)}"
    m_hz = re.search(r"(?:fps=|refreshRate=|@ )([\d.]+)", disp_raw)
    if m_hz:
        try:
            info["refresh_hz"] = round(float(m_hz.group(1)), 1)
        except ValueError:
            pass
    m_st = re.search(r"mState=([A-Z_]+)", disp_raw)
    if m_st:
        info["display_state"] = m_st.group(1)
    if cec_raw and "Can't find service" not in cec_raw:
        if "mProhibitMode" in cec_raw or "HdmiCecLocalDevice" in cec_raw or "ActiveSource" in cec_raw:
            info["cec_status"] = "Active / Service Running"
        else:
            info["cec_status"] = cec_raw.splitlines()[0][:80]
    underruns = [int(x) for x in re.findall(r"underrun[s]?[:=\s]+(\d+)", audio_raw, re.I)]
    if underruns:
        info["audio_underruns"] = sum(underruns)
    m_sr = re.search(r"Sample rate:\s*(\d+\s*Hz)", audio_raw, re.I)
    if m_sr:
        info["audio_sample_rate"] = m_sr.group(1)
    return info


def parse_gpu_mhz(raw: str) -> int | None:
    m = re.search(r"(\d+)", raw or "")
    if not m:
        return None
    val = int(m.group(1))
    if val > 10_000_000:
        return round(val / 1_000_000)
    if val > 10_000:
        return round(val / 1000)
    return val


def parse_boot_time_sec(raw: str) -> float | None:
    for pat in (r"sf_stop_bootanim:\s*(\d+)", r"boot_progress_enable_screen:\s*(\d+)", r"wm_boot_animation_done:\s*(\d+)"):
        m = re.search(pat, raw or "")
        if m:
            ms = int(m.group(1))
            if 1000 <= ms <= 300000:
                return round(ms / 1000.0, 1)
    return None


def parse_battery(raw: str) -> dict:
    info = {"level": None, "temp_c": None, "voltage_mv": None, "status": "Unknown"}
    m = re.search(r"level:\s*(\d+)", raw)
    if m:
        info["level"] = int(m.group(1))
    m = re.search(r"temperature:\s*(\d+)", raw)
    if m:
        info["temp_c"] = round(int(m.group(1)) / 10.0, 1)
    m = re.search(r"voltage:\s*(\d+)", raw)
    if m:
        info["voltage_mv"] = int(m.group(1))
    m = re.search(r"status:\s*(\d+)", raw)
    if m:
        info["status"] = {1: "Unknown", 2: "Charging", 3: "Discharging", 4: "Not Charging", 5: "Full"}.get(int(m.group(1)), m.group(1))
    return info


def capture_live_adb_snapshot(serial: str | None, package_name: str = "system_server", reset_gfx: bool = False) -> dict:
    meta_cmd = (
        'echo "serial=$(getprop ro.serialno)"; '
        'echo "model=$(getprop ro.product.model)"; '
        'echo "hw_rev=$(getprop ro.boot.hardware.revision)"; '
        'echo "build_type=$(getprop ro.build.type)"; '
        'echo "fingerprint=$(getprop ro.build.fingerprint)"; '
        'echo "bootloader=$(getprop ro.bootloader)"; '
        'echo "slot=$(getprop ro.boot.slot_suffix)"; '
        'echo "ab_update=$(getprop ro.build.ab_update)"; '
        'echo "avb=$(getprop ro.boot.verifiedbootstate)"; '
        'echo "boot_reason=$(getprop sys.boot.reason)"; '
        'echo "kernel=$(uname -a)"; '
        'echo "uptime=$(cat /proc/uptime)"; '
        'echo "mem_total_kb=$(awk \'/MemTotal/{print $2}\' /proc/meminfo)"'
    )
    code, meta_raw, err = adb_shell(serial, meta_cmd, timeout=8)
    if code != 0:
        return {"ok": False, "error": err or "ADB shell failed. Is the device authorized and connected?"}

    device = {}
    for line in meta_raw.splitlines():
        if "=" in line:
            k, v = line.split("=", 1)
            device[k.strip()] = v.strip()
    if device.get("mem_total_kb", "").isdigit():
        device["ram_gb"] = round(int(device["mem_total_kb"]) / (1024 * 1024), 1)

    _, therm_raw, _ = adb_shell(serial, "dumpsys thermalservice | grep -E 'Temperature|Current Status'", timeout=8)
    _, cpu_raw, _ = adb_shell(
        serial,
        'for c in /sys/devices/system/cpu/cpu[0-7]/cpufreq; do '
        '[ -r "$c/scaling_cur_freq" ] && echo "$(basename $(dirname $c)): cur=$(cat $c/scaling_cur_freq 2>/dev/null) max=$(cat $c/scaling_max_freq 2>/dev/null)"; '
        'done',
        timeout=6,
    )
    _, wifi_raw, _ = adb_shell(serial, "dumpsys wifi | grep -E 'mWifiInfo|SSID:|Frequency:|RSSI:|Link speed:' | head -n 12", timeout=6)
    _, bt_raw, _ = adb_shell(serial, "dumpsys bluetooth_manager | grep -iE 'enabled:|Bonded|Connected|ConnectionState|Battery|Reason|AdapterProperties' | head -n 25", timeout=6)
    _, cam_raw, _ = adb_shell(serial, "dumpsys media.camera | grep -iE 'Number of|Device |Active Camera|Client|Conflicting|closed|open' | head -n 20", timeout=6)
    _, df_raw, _ = adb_shell(serial, "df -h", timeout=5)
    _, mem_raw, _ = adb_shell(serial, f"dumpsys meminfo {package_name} | grep -E 'Native Heap|Dalvik Heap|Graphics|TOTAL PSS|TOTAL RSS'", timeout=8)
    _, gfx_raw, _ = adb_shell(serial, f"dumpsys gfxinfo {package_name} framestats 2>/dev/null | grep -E 'Total frames|Janky|50th|90th|95th|99th'", timeout=6)
    if reset_gfx and package_name and package_name != "system_server":
        adb_shell(serial, f"dumpsys gfxinfo {package_name} reset 2>/dev/null", timeout=4)
    _, drop_raw, _ = adb_shell(serial, "dumpsys dropbox | head -n 25", timeout=6)
    _, batt_raw, _ = adb_shell(serial, "dumpsys battery", timeout=5)
    _, disp_raw, _ = adb_shell(serial, "dumpsys display | grep -E 'mActiveDisplayMode|DisplayModeRecord|mState=|mBaseDisplayInfo|real ' | head -n 12", timeout=6)
    _, cec_raw, _ = adb_shell(serial, "dumpsys hdmi_control 2>&1 | head -n 12", timeout=5)
    _, audio_raw, _ = adb_shell(serial, "dumpsys media.audio_flinger 2>&1 | grep -iE 'Output thread|HDMI|underrun|Sample rate' | head -n 15", timeout=5)
    _, gpu_raw, _ = adb_shell(serial, "cat /sys/class/mpgpu/cur_freq /sys/class/kgsl/kgsl-3d0/gpuclk /sys/class/devfreq/*gpu*/cur_freq 2>/dev/null | head -n 1", timeout=5)
    _, boot_ev_raw, _ = adb_shell(serial, "logcat -b events -d 2>/dev/null | grep -E 'sf_stop_bootanim|boot_progress_enable_screen|wm_boot_animation_done' | tail -n 5", timeout=6)
    _, ota_raw, _ = adb_shell(serial, "logcat -d -v time -s update_engine:* UpdateEngineService:* 2>/dev/null | tail -n 25", timeout=5)
    _, pstore_raw, _ = adb_shell(serial, "ls -la /sys/fs/pstore/ 2>&1; tail -n 20 /sys/fs/pstore/console-ramoops* 2>/dev/null", timeout=5)
    _, logcat_raw, _ = adb_shell(serial, "logcat -d -v time -t 35 2>&1", timeout=6)
    _, dmesg_raw, dmesg_err = adb_shell(serial, "dmesg -T 2>&1 | tail -n 45", timeout=6)

    thermals = parse_thermalservice(therm_raw)
    cpus = parse_cpu_freqs(cpu_raw)
    gpu_mhz = parse_gpu_mhz(gpu_raw)
    boot_time_s = parse_boot_time_sec(boot_ev_raw)
    if boot_time_s is not None:
        device["boot_time_s"] = boot_time_s
    wifi = parse_wifi(wifi_raw)
    storage = parse_storage(df_raw)
    memory = parse_meminfo(mem_raw)
    gfx = parse_gfxinfo(gfx_raw)
    battery = parse_battery(batt_raw)
    display_audio = parse_display_audio(disp_raw, cec_raw, audio_raw)

    dmesg_restricted = "Operation not permitted" in dmesg_raw or "Operation not permitted" in dmesg_err

    # Auto-generate plain-English health findings
    findings = evaluate_findings(device, thermals, cpus, wifi, storage, memory, gfx, dmesg_restricted, drop_raw)

    return {
        "ok": True,
        "mode": "live_adb",
        "timestamp": utc_now(),
        "package_name": package_name,
        "device": device,
        "thermals": thermals,
        "cpus": cpus,
        "gpu_mhz": gpu_mhz,
        "wifi": wifi,
        "battery": battery,
        "display_audio": display_audio,
        "bluetooth_raw": bt_raw or "(No Bluetooth info returned)",
        "camera_raw": cam_raw or "(No CameraService info returned)",
        "storage": storage,
        "memory": memory,
        "gfx": gfx,
        "rolling_bucket_reset": bool(reset_gfx),
        "dropbox_raw": drop_raw,
        "ota_log_raw": ota_raw or "(No recent update_engine log entries in current logcat buffer)",
        "pstore_raw": pstore_raw or "(Empty / no crash logs in /sys/fs/pstore)",
        "logcat_slice": logcat_raw or "(No logcat lines returned)",
        "dmesg_restricted": dmesg_restricted,
        "dmesg_preview": dmesg_raw if not dmesg_restricted else "dmesg blocked on locked 'user' retail build (klogctl: Operation not permitted). Use 'Capture Lower-Level Kernel Bugreport' or 'Bugreport .zip Analyzer' to pull unlocked KERNEL LOG (dmesg) + tombstones!",
        "findings": findings,
    }


def evaluate_findings(device, thermals, cpus, wifi, storage, memory, gfx, dmesg_restricted, drop_raw) -> list[dict]:
    findings = []
    # Boot reason check
    br = (device.get("boot_reason") or "").lower()
    if any(bad in br for bad in ("panic", "watchdog", "thermal")):
        findings.append({
            "severity": "P0",
            "layer": "Layer 2A: Console Firmware / Kernel",
            "title": f"Abnormal Last Boot Reason Detected: {device.get('boot_reason')}",
            "detail": "Device last rebooted due to a kernel panic, watchdog hang, or thermal emergency. Pull /sys/fs/pstore/console-ramoops or adb bugreport immediately.",
        })
    elif "ota" in br:
        findings.append({
            "severity": "INFO",
            "layer": "Layer 3: Android OS / OTA",
            "title": f"Clean Over-the-Air (OTA) Reboot Confirmed ({device.get('boot_reason')})",
            "detail": f"Active Slot is {device.get('slot', 'unknown')} with Android Verified Boot (AVB) = {device.get('avb', 'unknown')}.",
        })

    # Thermal check
    if thermals.get("max_status", 0) >= 3 or (thermals.get("cpu_c") or 0) >= 88:
        findings.append({
            "severity": "P0" if (thermals.get("cpu_c") or 0) >= 92 else "P1",
            "layer": "Layer 2A: Console Firmware (Thermal Governor)",
            "title": f"High Thermal / Throttling State ({thermals.get('cpu_c')}°C — {thermals.get('status_label')})",
            "detail": "System-on-Chip temperature is near or above throttling ceiling (85°C target). Check CPU/GPU clock step-downs and verify on a 2nd unit to rule out bad heatsink Thermal Interface Material (TIM) pad.",
        })
    elif thermals.get("cpu_c") is not None:
        findings.append({
            "severity": "PASS",
            "layer": "Layer 2A: Thermal Governor",
            "title": f"Thermals Healthy (CPU {thermals.get('cpu_c')}°C, Skin {thermals.get('skin_c') or 'N/A'}°C — {thermals.get('status_label')})",
            "detail": "Zero thermal throttling active.",
        })

    # Wi-Fi Coexistence check
    if wifi.get("band") == "2.4 GHz":
        findings.append({
            "severity": "WARN",
            "layer": "Layer 2A: Wireless Coexistence",
            "title": f"Connected on 2.4 GHz Wi-Fi ({wifi.get('frequency_mhz')} MHz, RSSI {wifi.get('rssi_dbm')} dBm)",
            "detail": "Great for Bluetooth 5.0 coexistence stress testing! Download a large game while pressing remote buttons to verify zero HCI 0x08 disconnects.",
        })
    elif wifi.get("rssi_dbm") is not None and wifi["rssi_dbm"] < -72:
        findings.append({
            "severity": "WARN",
            "layer": "Layer 1: Physical Hardware / RF Antenna",
            "title": f"Weak Wi-Fi Signal Strength ({wifi.get('rssi_dbm')} dBm)",
            "detail": "If adjacent control consoles read > -50 dBm in the same spot, quarantine unit for Hardware Failure Analysis (loose antenna coax).",
        })

    # Storage check
    for part in storage:
        if part["mount"] == "/data" and part["use_pct"] >= 95:
            findings.append({
                "severity": "WARN",
                "layer": "Layer 2A/3: eMMC Storage",
                "title": f"/data Partition Critically Full ({part['use_pct']}% Used, {part['avail']} Free)",
                "detail": "Verify the OS displays graceful low-storage prompts for app downloads & OTA instead of crashing or bootlooping.",
            })

    # Memory / Native Heap check
    if (memory.get("native_heap_mb") or 0) > 2500:
        findings.append({
            "severity": "P1",
            "layer": "Layer 4: Application / Game (Native Heap)",
            "title": f"Elevated Native Heap Usage ({memory.get('native_heap_mb')} MB)",
            "detail": "C/C++ Native Heap is unusually high. Track Proportional Set Size (PSS) slope over 30–60 min for a memory leak toward Linux Out-of-Memory (OOM) kill.",
        })

    # FPS 1% Low check
    if gfx.get("p99_ms") and gfx["p99_ms"] > 22:
        findings.append({
            "severity": "P1",
            "layer": "Layer 3/4: Rendering & Frame Pacing",
            "title": f"Frame Time 99th Percentile Breach ({gfx['p99_ms']}ms ≈ {gfx['est_fps_1pct_low']} FPS 1% Low)",
            "detail": "60 FPS target budget is 16.67ms/frame (22ms ceiling ≈ 45 FPS 1% low). Cross-check against thermal throttling to separate BSP vs. Game.",
        })

    if dmesg_restricted:
        findings.append({
            "severity": "INFO",
            "layer": "Build Security (PVT / Retail 'user' Build)",
            "title": "Direct ADB dmesg Blocked (Expected on Locked 'user' Build)",
            "detail": "Run 'adb bugreport' and open it in the Bugreport Analyzer tab to inspect unlocked KERNEL LOG (dmesg) and native crash tombstones.",
        })

    return findings


# Simulated DVT Device Demo Generator (for offline testing, training, or live demos!)
DEMO_TICK = 0

def generate_demo_snapshot(preset: str = "healthy", package_name: str = "com.example.stressapp") -> dict:
    global DEMO_TICK
    DEMO_TICK += 1
    t = DEMO_TICK

    if preset == "fault_thermal_oom":
        cpu_c = round(min(94.5, 76.0 + t * 2.1 + math.sin(t) * 0.6), 1)
        gpu_c = round(cpu_c - 2.3, 1)
        rfpa_c = round(min(74.0, 56.0 + t * 1.1), 1)
        skin_c = round(min(54.2, 42.0 + t * 1.2), 1)
        throttle_status = 3 if cpu_c >= 90 else (2 if cpu_c >= 85 else 1)
        cpu0_cur = 1000 if cpu_c >= 88 else 1500
        cpu4_cur = 1200 if cpu_c >= 88 else 1800
        pss_mb = round(1420 + t * 340, 1)
        native_mb = round(920 + t * 310, 1)
        p99_ms = min(54, 21 + t * 4)
        jank_pct = round(min(38.5, 6.2 + t * 3.1), 1)
        freq = 2437
        rssi = -52
        boot_reason = "reboot,thermal"
        dmesg_text = "\n".join([
            "[2026-12-17 20:10:02] thermal_zone0: soc_thermal crossed passive trip 82000mC -> throttling cpu4-7 to 1608000 kHz",
            "[2026-12-17 20:22:18] thermal_zone0: soc_thermal=88400mC -> throttling cpu4-7 to 1200000 kHz, mali gpu to 400 MHz",
            f"[2026-12-17 20:28:41] mali_kbase ffe40000.bifrost: GPU job soft-stop timeout (slot 0, ctx={package_name})",
            f"[2026-12-17 20:29:03] thermal_zone0: soc_thermal={int(cpu_c*1000)}mC -> severe thermal throttling active",
            "[2026-12-17 20:31:15] Bluetooth: hci0: ACL link timeout (reason=0x08) during wlan0 2.4GHz burst (ch6 2437MHz)",
            f"[2026-12-17 20:34:52] Out of memory: Killed process 4812 ({package_name}) anon-rss:{int(native_mb*1024)}kB",
        ])
    else:
        cpu_c = round(74.2 + math.sin(t * 0.7) * 1.4, 1)
        gpu_c = round(71.5 + math.cos(t * 0.6) * 1.2, 1)
        rfpa_c = round(50.1 + math.sin(t * 0.5) * 0.8, 1)
        skin_c = round(39.4 + math.sin(t * 0.4) * 0.5, 1)
        throttle_status = 0
        cpu0_cur = 1800
        cpu4_cur = 2208
        pss_mb = round(1285 + math.sin(t * 0.5) * 18, 1)
        native_mb = round(610 + math.sin(t * 0.5) * 12, 1)
        p99_ms = 17 + (t % 3)
        jank_pct = round(1.4 + (t % 3) * 0.3, 1)
        freq = 5180
        rssi = -44
        boot_reason = "reboot,ota"
        dmesg_text = "\n".join([
            "[2026-12-17 19:00:01] Machine model: ARM Embedded Console (DVT_REV_B)",
            "[2026-12-17 19:00:02] mmcblk0: mmc0:0001 64G_EMMC 58.2 GiB (HS400 Enhanced Strobe)",
            "[2026-12-17 19:00:03] amhdmitx: HPD plugin detected, EDID=LG OLED55C3, mode=2160p60hz, audio=PCM_48kHz",
            "[2026-12-17 19:00:04] mipi_csi: wide-angle camera sensor online (i2c-2 addr 0x36), ISP stream ready",
            "[2026-12-17 19:00:05] wlan0: associated 5GHz AP (freq=5180 MHz, rssi=-44 dBm)",
            "[2026-12-17 19:00:06] Bluetooth: hci0: Gen2 BLE 5.0 Remote [AA:BB:CC:11:22:33] connected (interval=7.5ms)",
            f"[2026-12-17 19:45:00] thermal_zone0: soc_thermal={int(cpu_c*1000)}mC (steady state, 0 throttle trips)",
        ])

    device = {
        "serial": "DVT-B-004" if preset == "healthy" else "DVT-B-007",
        "model": "Embedded Android Device (Simulated DVT)",
        "hw_rev": "DVT_REV_B",
        "build_type": "userdebug",
        "fingerprint": "vendor/dvt_console/arm64:13/AOSP.261217.002/2502:userdebug/dev-keys",
        "bootloader": "uboot-arm64-v1.6.2",
        "slot": "_a",
        "ab_update": "true",
        "avb": "green",
        "boot_reason": boot_reason,
        "kernel": "Linux localhost 5.15.110-amlogic-a311d2 #1 SMP PREEMPT aarch64",
        "uptime": f"{5400 + t*5}.12",
        "boot_time_s": 18.4 if preset == "healthy" else 23.8,
        "ram_gb": 16.0,
    }
    status_labels = {0: "NONE (Healthy)", 1: "LIGHT Throttling", 2: "MODERATE Throttling", 3: "SEVERE Throttling"}
    thermals = {
        "cpu_c": cpu_c,
        "gpu_c": gpu_c,
        "rfpa_c": rfpa_c,
        "skin_c": skin_c,
        "max_status": throttle_status,
        "status_label": status_labels[throttle_status],
        "sensors": [
            {"name": "soc_thermal (A311D2 CPU)", "value_c": cpu_c, "type": 0, "status": throttle_status},
            {"name": "gpu_thermal (Mali)", "value_c": gpu_c, "type": 1, "status": throttle_status},
            {"name": "rfpa_thermal (Wi-Fi/BT)", "value_c": rfpa_c, "type": 3, "status": 0},
            {"name": "cube_skin_enclosure", "value_c": skin_c, "type": 3, "status": 1 if skin_c > 47 else 0},
        ],
        "thresholds": {
            "soc_thermal": ["NaN", "82.0", "88.0", "91.0", "95.0", "NaN", "105.0"],
            "cube_skin_enclosure": ["NaN", "47.0", "51.0", "52.0", "NaN", "NaN", "60.0"],
        },
    }
    cpus = [
        {"core": f"cpu{i}", "cur_mhz": cpu0_cur, "max_mhz": 1800, "pct": round(cpu0_cur/1800*100, 1)} for i in range(4)
    ] + [
        {"core": f"cpu{i}", "cur_mhz": cpu4_cur, "max_mhz": 2208, "pct": round(cpu4_cur/2208*100, 1)} for i in range(4, 8)
    ]
    wifi = {
        "ssid": "LivingRoom_24G" if freq < 3000 else "LivingRoom_5G_Mesh",
        "frequency_mhz": freq,
        "band": "2.4 GHz" if freq < 3000 else "5 GHz",
        "rssi_dbm": rssi,
        "link_speed_mbps": 72 if freq < 3000 else 866,
        "wifi_standard": "Wi-Fi 5",
        "ip": "192.168.50.42",
        "coex_risk": "ELEVATED (Shared 2.4 GHz band with Bluetooth 5.0)" if freq < 3000 else "LOW (Separated from 2.4 GHz Bluetooth)",
    }
    storage = [
        {"filesystem": "/dev/block/dm-0", "size": "3.2G", "used": "2.7G", "avail": "480M", "use_pct": 85, "mount": "/"},
        {"filesystem": "/dev/block/mmcblk0p24", "size": "54G", "used": "52G" if preset != "healthy" else "19G", "avail": "1.6G" if preset != "healthy" else "35G", "use_pct": 97 if preset != "healthy" else 35, "mount": "/data"},
    ]
    memory = {"total_pss_mb": pss_mb, "total_rss_mb": round(pss_mb + 210, 1), "native_heap_mb": native_mb, "dalvik_heap_mb": 148.2, "graphics_mb": 264.5}
    gfx = {"total_frames": 3600, "jank_pct": jank_pct, "p50_ms": 13, "p90_ms": 16, "p95_ms": p99_ms - 2, "p99_ms": p99_ms, "est_fps_1pct_low": round(1000.0 / p99_ms, 1)}
    bt_raw = (
        "enabled: true\n"
        "Bonded: AA:BB:CC:11:22:33 (BLE 5.0 Remote Gen2 — MCU FW v2.1.0)\n"
        "ConnectionState: " + ("DISCONNECTED (Reason: 0x08 Connection Timeout)" if preset != "healthy" else "CONNECTED (HID + GATT Battery: 84%)")
    )
    cam_raw = (
        "Number of all camera devices: 1 (Wide-Angle ISP)\n"
        f"Active Camera Clients: {package_name} (30.0 FPS, 0 dropped buffers)\n"
        "Physical Privacy Shutter: OPEN | Network PCAP Outbound: 0.7 MB / 15m (0 raw video streams)"
    )
    findings = evaluate_findings(device, thermals, cpus, wifi, storage, memory, gfx, False, "")
    batt_lvl = max(12, 92 - t * (3 if preset != "healthy" else 1))
    battery = {
        "level": batt_lvl,
        "temp_c": round(28.0 + t * (1.1 if preset != "healthy" else 0.2), 1),
        "voltage_mv": 4120 - t * 18,
        "status": "Discharging",
    }
    now_hms = datetime.now().strftime("%m-%d %H:%M:%S")
    if preset != "healthy":
        logcat_slice = "\n".join([
            f"{now_hms}.112  1104  1288 W ThermalService: CPU temp={cpu_c}C (status={throttle_status}) throttling active",
            f"{now_hms}.284  4812  4850 W Choreographer: Skipped {max(3, t*2)} frames! Main thread doing too much work (p99={p99_ms}ms)",
            f"{now_hms}.419   892  1450 I CameraService: ISP frame buffer queue depth elevated (temp={cpu_c}C)",
            f"{now_hms}.601  1104  1165 W ActivityManager: Low memory pressure — {package_name} Native Heap={native_mb}MB",
            f"{now_hms}.882  1002  1091 E bt_hci: ACL link supervision timeout (reason=0x08) on 2.4GHz ch6 burst",
        ])
    else:
        logcat_slice = "\n".join([
            f"{now_hms}.104  1104  1288 I ThermalService: Steady state CPU={cpu_c}C Skin={skin_c}C (mStatus=0)",
            f"{now_hms}.310  4812  4850 I FrameMetrics: {package_name} smooth 60FPS pacing (p99={p99_ms}ms, jank={jank_pct}%)",
            f"{now_hms}.518   892  1450 I CameraService: ISP stream healthy 30.0 FPS (0 dropped frames)",
            f"{now_hms}.740  1104  1165 I MemMonitor: {package_name} PSS={pss_mb}MB NativeHeap={native_mb}MB (stable)",
            f"{now_hms}.912  1002  1091 I BtGatt: Peripheral HID connected (5GHz Wi-Fi active, RSSI={rssi}dBm)",
        ])
    gpu_mhz = 400 if (preset != "healthy" and cpu_c >= 88) else (620 if preset != "healthy" else 800)
    display_audio = {
        "resolution": "3840x2160",
        "refresh_hz": 30.0 if preset != "healthy" else 60.0,
        "display_state": "ON",
        "cec_status": "Active / HDMI-CEC Connected (ActiveSource=TV)",
        "audio_underruns": 14 if preset != "healthy" else 0,
        "audio_sample_rate": "48000 Hz",
    }
    ota_log_raw = (
        "12-17 20:04:43 update_engine: UpdateStatus: UPDATE_STATUS_VERIFYING (target_slot=_b)\n"
        "12-17 20:04:44 update_engine: ActionCompleted: ErrorCode::kNotEnoughSpace (48) — /data 97% full"
        if preset != "healthy" else
        "12-17 19:00:14 update_engine: markBootSuccessful() -> Slot _a marked bootable=true, successful=true\n"
        "12-17 19:00:15 update_engine: ActionCompleted: ErrorCode::kSuccess (0)"
    )
    pstore_raw = (
        "/sys/fs/pstore/console-ramoops-0 (present — previous thermal panic!)\n"
        "[ 5412.881] thermal_zone0: soc_thermal reached 96200 mC (critical trip)\n"
        "[ 5413.107] Kernel panic - not syncing: Fatal exception (mali_kbase)"
        if preset != "healthy" else
        "/sys/fs/pstore/ — 0 kernel crash logs (clean boot history)"
    )
    return {
        "ok": True,
        "mode": f"demo_{preset}",
        "timestamp": utc_now(),
        "package_name": package_name,
        "device": device,
        "thermals": thermals,
        "cpus": cpus,
        "gpu_mhz": gpu_mhz,
        "wifi": wifi,
        "battery": battery,
        "display_audio": display_audio,
        "bluetooth_raw": bt_raw,
        "camera_raw": cam_raw,
        "storage": storage,
        "memory": memory,
        "gfx": gfx,
        "dropbox_raw": "SYSTEM_BOOT (healthy)\n" + (f"app_crash: {package_name} OOM killed" if preset != "healthy" else "0 critical crashes"),
        "ota_log_raw": ota_log_raw,
        "pstore_raw": pstore_raw,
        "logcat_slice": logcat_slice,
        "dmesg_restricted": False,
        "dmesg_preview": dmesg_text,
        "findings": findings,
    }


def analyze_bugreport_zip(zip_path_str: str) -> dict:
    p = Path(zip_path_str).expanduser()
    if not p.exists() or not p.is_file():
        return {"ok": False, "error": f"File not found: {p}"}
    if not zipfile.is_zipfile(p):
        return {"ok": False, "error": f"Not a valid .zip archive: {p}"}

    result = {
        "ok": True,
        "zip_path": str(p),
        "size_mb": round(p.stat().st_size / (1024 * 1024), 2),
        "main_txt": None,
        "ota_previous_version": None,
        "tombstones": [],
        "pstore_files": [],
        "kernel_model": None,
        "kernel_version": None,
        "avb_summary": {},
        "red_flags": {
            "thermal": [],
            "oom_memory": [],
            "bt_wifi": [],
            "camera_isp": [],
            "ota_avb": [],
            "panics_errors": [],
        },
        "kernel_head": [],
    }

    with zipfile.ZipFile(p, "r") as zf:
        names = zf.namelist()
        main_candidates = [n for n in names if re.match(r"^bugreport-.*\.txt$", n)]
        if main_candidates:
            result["main_txt"] = main_candidates[0]

        # OTA previous version
        for n in names:
            if n.endswith("update_engine/prefs/previous-version"):
                result["ota_previous_version"] = zf.read(n).decode("utf-8", errors="replace").strip()

        # pstore files
        for n in names:
            if "pstore/" in n and not n.endswith("/"):
                content = zf.read(n).decode("utf-8", errors="replace")
                result["pstore_files"].append({"name": n, "tail": content.splitlines()[-25:]})

        # Tombstones (non-pb, non-lock)
        tomb_names = [n for n in names if "tombstones/tombstone_" in n and not n.endswith((".pb", ".lock"))]
        for tn in sorted(tomb_names)[:5]:
            txt = zf.read(tn).decode("utf-8", errors="replace")
            head = txt.splitlines()[:22]
            exe = next((l.split(":", 1)[1].strip() for l in head if l.startswith("Executable:") or l.startswith("Cmdline:")), "Unknown")
            sig = next((l.strip() for l in head if l.startswith("signal ")), "Unknown signal")
            abort = next((l.strip() for l in head if l.startswith("Abort message:")), "")
            ts = next((l.split(":", 1)[1].strip() for l in head if l.startswith("Timestamp:")), "")
            # Auto layer classification
            if any(x in exe for x in ("/odm/bin/hw/", "/vendor/bin/hw/", "hardware.")):
                layer = "Layer 2A/3: Vendor Hardware Abstraction Layer (HAL) / Firmware Service"
            elif any(x in exe for x in ("surfaceflinger", "cameraserver", "mediaserver", "system_server", "update_engine")):
                layer = "Layer 3: Android OS System Daemon"
            else:
                layer = "Layer 4: Application / Game Native Crash"
            result["tombstones"].append({
                "file": tn,
                "timestamp": ts,
                "executable": exe,
                "signal": sig,
                "abort_message": abort,
                "inferred_layer": layer,
                "header": "\n".join(head),
            })

        # Stream-parse KERNEL LOG (dmesg) & update_engine lines from main bugreport text
        if result["main_txt"]:
            in_kernel = False
            with zf.open(result["main_txt"], "r") as f:
                for raw_line in f:
                    line = raw_line.decode("utf-8", errors="replace").rstrip("\r\n")
                    if line.startswith("------ KERNEL LOG"):
                        in_kernel = True
                        continue
                    if in_kernel and re.match(r"^------ [\d.]+s was the duration", line):
                        in_kernel = False
                        continue

                    if in_kernel:
                        if len(result["kernel_head"]) < 20:
                            result["kernel_head"].append(line)
                        if "Machine model:" in line and not result["kernel_model"]:
                            result["kernel_model"] = line.split("Machine model:", 1)[1].strip()
                        if "Linux version " in line and not result["kernel_version"]:
                            result["kernel_version"] = line.split("Linux version ", 1)[1][:100].strip()
                        if "Kernel command line:" in line:
                            for k in ("buildvariant", "androidboot.verifiedbootstate", "androidboot.vbmeta.device_state", "androidboot.veritymode", "androidboot.vbmeta.hash_alg", "androidboot.hardware"):
                                m = re.search(rf"{re.escape(k)}=([^\s]+)", line)
                                if m:
                                    result["avb_summary"][k] = m.group(1)

                        low = line.lower()
                        if any(w in low for w in ("thermal", "throttl")) and len(result["red_flags"]["thermal"]) < 25:
                            result["red_flags"]["thermal"].append(line)
                        if any(w in low for w in ("oom", "out of memory", "killed process")) and len(result["red_flags"]["oom_memory"]) < 25:
                            result["red_flags"]["oom_memory"].append(line)
                        if any(w in low for w in ("hci0", "bluetooth", "wlan", "cnss", "coex")) and len(result["red_flags"]["bt_wifi"]) < 25:
                            result["red_flags"]["bt_wifi"].append(line)
                        if any(w in low for w in ("camera", "mipi", "isp", "v4l2")) and len(result["red_flags"]["camera_isp"]) < 25:
                            result["red_flags"]["camera_isp"].append(line)
                        if any(w in low for w in ("avb", "verity", "vbmeta", "slot_")) and len(result["red_flags"]["ota_avb"]) < 25:
                            result["red_flags"]["ota_avb"].append(line)
                        if any(w in low for w in ("panic", "oops", "watchdog", "hung_task", "failed to", "i/o error")) and len(result["red_flags"]["panics_errors"]) < 25:
                            result["red_flags"]["panics_errors"].append(line)
                    else:
                        if "update_engine" in line and len(result["red_flags"]["ota_avb"]) < 30:
                            result["red_flags"]["ota_avb"].append(line)

    return result


def save_run_bundle(payload: dict) -> dict:
    run_id = re.sub(r"[^A-Za-z0-9._-]", "_", payload.get("run_name") or f"run_{datetime.now().strftime('%Y%m%d_%H%M%S')}")
    ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    folder = RUNS_DIR / f"{ts}_{run_id}"
    folder.mkdir(parents=True, exist_ok=True)

    # Save structured JSON
    (folder / "run_data.json").write_text(json.dumps(payload, indent=2), encoding="utf-8")

    # Save CSV soak telemetry
    samples = payload.get("samples") or []
    csv_lines = ["timestamp,cpu_c,gpu_c,rfpa_c,skin_c,throttle_status,cpu0_mhz,cpu4_mhz,pss_mb,native_heap_mb,p99_ms,jank_pct,battery_pct,wifi_rssi_dbm"]
    for s in samples:
        th = s.get("thermals") or {}
        cpus = s.get("cpus") or []
        c0 = cpus[0]["cur_mhz"] if len(cpus) > 0 else ""
        c4 = cpus[4]["cur_mhz"] if len(cpus) > 4 else ""
        mem = s.get("memory") or {}
        gfx = s.get("gfx") or {}
        batt = s.get("battery") or {}
        wifi = s.get("wifi") or {}
        csv_lines.append(
            f"{s.get('timestamp','')},{th.get('cpu_c','')},{th.get('gpu_c','')},{th.get('rfpa_c','')},{th.get('skin_c','')},{th.get('max_status','')},"
            f"{c0},{c4},{mem.get('total_pss_mb','')},{mem.get('native_heap_mb','')},{gfx.get('p99_ms','')},{gfx.get('jank_pct','')},{batt.get('level','')},{wifi.get('rssi_dbm','')}"
        )
    (folder / "soak_telemetry.csv").write_text("\n".join(csv_lines) + "\n", encoding="utf-8")

    # Save Markdown report
    if payload.get("report_markdown"):
        (folder / "release_readiness_report.md").write_text(payload["report_markdown"], encoding="utf-8")

    # Save dmesg/bluetooth/camera snapshots from latest sample
    if samples:
        last = samples[-1]
        (folder / "01_device_info.json").write_text(json.dumps(last.get("device", {}), indent=2), encoding="utf-8")
        (folder / "02_dmesg_preview.txt").write_text(last.get("dmesg_preview", ""), encoding="utf-8")
        (folder / "03_bluetooth.txt").write_text(last.get("bluetooth_raw", ""), encoding="utf-8")
        (folder / "04_camera.txt").write_text(last.get("camera_raw", ""), encoding="utf-8")
        (folder / "05_dropbox.txt").write_text(last.get("dropbox_raw", ""), encoding="utf-8")

    zip_path = RUNS_DIR / f"{ts}_{run_id}.zip"
    shutil.make_archive(str(zip_path.with_suffix("")), "zip", root_dir=folder)
    return {
        "ok": True,
        "bundle_zip": str(zip_path),
        "bundle_name": zip_path.name,
        "folder": str(folder),
    }


def get_foreground_package(serial: str | None) -> dict:
    # Try standard Android 10-14 activity dump patterns
    code, out, err = adb_shell(
        serial,
        "dumpsys activity activities | grep -E 'ResumedActivity|mResumedActivity|topResumedActivity' | head -n 5",
        timeout=6,
    )
    if code != 0:
        return {"ok": False, "error": err or "Could not query foreground app via ADB."}
    m = re.search(r"([a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)+)/", out)
    if m:
        return {"ok": True, "package": m.group(1), "raw": out}
    # Fallback: dumpsys window
    _, out2, _ = adb_shell(serial, "dumpsys window | grep -E 'mCurrentFocus|mFocusedApp' | head -n 3", timeout=5)
    m2 = re.search(r"([a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)+)/", out2)
    if m2:
        return {"ok": True, "package": m2.group(1), "raw": out2}
    return {"ok": False, "error": "No foreground app package detected (device screen may be asleep). Defaulting to system_server."}


def load_saved_run(bundle_name: str) -> dict:
    safe_name = os.path.basename(bundle_name)
    target = (RUNS_DIR / safe_name).resolve()
    if not safe_name or not str(target).startswith(str(RUNS_DIR)) or not target.exists():
        return {"ok": False, "error": f"Saved run not found: {safe_name}"}
    try:
        with zipfile.ZipFile(target, "r") as zf:
            if "run_data.json" not in zf.namelist():
                return {"ok": False, "error": "This zip does not contain BeetleBench run_data.json."}
            data = json.loads(zf.read("run_data.json").decode("utf-8", errors="replace"))
            data["ok"] = True
            data["loaded_from"] = safe_name
            return data
    except Exception as exc:
        return {"ok": False, "error": f"Failed to read bundle: {exc}"}


def compute_pvt_variance(demo: bool = False) -> dict:
    """Compare saved unit runs (or a built-in 6-unit PVT pilot demo) against cohort medians & tolerances."""
    units = []
    if demo:
        units = [
            {"run_file": "PVT_Unit_01.zip", "serial": "PVT-LOT4-001", "hw_rev": "PVT_REV_B", "boot_s": 18.2, "rssi_dbm": -43, "peak_temp_c": 78.4, "worst_p99_ms": 18, "slot": "_a", "avb": "green"},
            {"run_file": "PVT_Unit_02.zip", "serial": "PVT-LOT4-002", "hw_rev": "PVT_REV_B", "boot_s": 18.5, "rssi_dbm": -44, "peak_temp_c": 79.1, "worst_p99_ms": 19, "slot": "_a", "avb": "green"},
            {"run_file": "PVT_Unit_03.zip", "serial": "PVT-LOT4-003", "hw_rev": "PVT_REV_B", "boot_s": 18.1, "rssi_dbm": -79, "peak_temp_c": 78.8, "worst_p99_ms": 18, "slot": "_a", "avb": "green"},
            {"run_file": "PVT_Unit_04.zip", "serial": "PVT-LOT4-004", "hw_rev": "PVT_REV_B", "boot_s": 18.6, "rssi_dbm": -42, "peak_temp_c": 90.2, "worst_p99_ms": 29, "slot": "_b", "avb": "green"},
            {"run_file": "PVT_Unit_05.zip", "serial": "PVT-LOT4-005", "hw_rev": "PVT_REV_B", "boot_s": 18.4, "rssi_dbm": -45, "peak_temp_c": 79.5, "worst_p99_ms": 19, "slot": "_a", "avb": "green"},
            {"run_file": "PVT_Unit_06.zip", "serial": "PVT-LOT4-006", "hw_rev": "PVT_REV_B", "boot_s": 18.3, "rssi_dbm": -44, "peak_temp_c": 78.9, "worst_p99_ms": 17, "slot": "_b", "avb": "green"},
        ]
    else:
        for z in sorted(RUNS_DIR.glob("*.zip"), key=lambda x: x.stat().st_mtime, reverse=True)[:20]:
            try:
                with zipfile.ZipFile(z, "r") as zf:
                    if "run_data.json" not in zf.namelist():
                        continue
                    data = json.loads(zf.read("run_data.json").decode("utf-8", errors="replace"))
                    samples = data.get("samples") or []
                    if not samples:
                        continue
                    last = samples[-1]
                    dev = last.get("device") or {}
                    temps = [s.get("thermals", {}).get("cpu_c") for s in samples if s.get("thermals", {}).get("cpu_c") is not None]
                    rssis = [s.get("wifi", {}).get("rssi_dbm") for s in samples if s.get("wifi", {}).get("rssi_dbm") is not None]
                    p99s = [s.get("gfx", {}).get("p99_ms") for s in samples if s.get("gfx", {}).get("p99_ms") is not None]
                    units.append({
                        "run_file": z.name,
                        "serial": dev.get("serial") or data.get("run_name") or z.stem,
                        "hw_rev": dev.get("hw_rev") or "—",
                        "boot_s": dev.get("boot_time_s"),
                        "rssi_dbm": round(sum(rssis) / len(rssis)) if rssis else None,
                        "peak_temp_c": max(temps) if temps else None,
                        "worst_p99_ms": max(p99s) if p99s else None,
                        "slot": dev.get("slot") or "—",
                        "avb": dev.get("avb") or "—",
                    })
            except Exception:
                continue

    def median(vals):
        clean = sorted(v for v in vals if v is not None)
        if not clean:
            return None
        mid = len(clean) // 2
        return round(clean[mid] if len(clean) % 2 == 1 else (clean[mid - 1] + clean[mid]) / 2, 1)

    med_boot = median([u["boot_s"] for u in units])
    med_rssi = median([u["rssi_dbm"] for u in units])
    med_temp = median([u["peak_temp_c"] for u in units])

    outlier_count = 0
    for u in units:
        flags = []
        if med_boot is not None and u["boot_s"] is not None and u["boot_s"] > med_boot + 3.0:
            flags.append(f"Slow Boot (+{round(u['boot_s'] - med_boot, 1)}s)")
        if med_rssi is not None and u["rssi_dbm"] is not None and u["rssi_dbm"] < med_rssi - 5.0:
            flags.append(f"Weak Wi-Fi Antenna ({round(u['rssi_dbm'] - med_rssi, 1)} dBm vs median)")
        if med_temp is not None and u["peak_temp_c"] is not None and u["peak_temp_c"] > med_temp + 6.0:
            flags.append(f"Hot Thermal Outlier (+{round(u['peak_temp_c'] - med_temp, 1)}°C vs median — check TIM pad!)")
        if u["worst_p99_ms"] is not None and u["worst_p99_ms"] > 22:
            flags.append(f"FPS 1% Low Stutter (p99={u['worst_p99_ms']}ms)")
        u["flags"] = flags
        u["status"] = "OUTLIER" if flags else "PASS"
        if flags:
            outlier_count += 1

    return {
        "ok": True,
        "demo": demo,
        "unit_count": len(units),
        "outlier_count": outlier_count,
        "medians": {"boot_s": med_boot, "rssi_dbm": med_rssi, "peak_temp_c": med_temp},
        "units": units,
    }


def list_saved_runs() -> list[dict]:
    items = []
    for z in sorted(RUNS_DIR.glob("*.zip"), key=lambda x: x.stat().st_mtime, reverse=True)[:20]:
        items.append({
            "name": z.name,
            "path": str(z),
            "size_kb": round(z.stat().st_size / 1024, 1),
            "modified": datetime.fromtimestamp(z.stat().st_mtime).strftime("%Y-%m-%d %H:%M:%S"),
        })
    return items


class BeetleBenchHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        # Clean concise server logs
        pass

    def send_json(self, data: dict, status: int = 200):
        body = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def serve_static(self, rel_path: str):
        if rel_path in ("", "/"):
            rel_path = "index.html"
        target = (WEB_DIR / rel_path.lstrip("/")).resolve()
        if not str(target).startswith(str(WEB_DIR)) or not target.exists():
            self.send_error(404, "Not found")
            return
        mime = {
            ".html": "text/html; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".js": "application/javascript; charset=utf-8",
            ".svg": "image/svg+xml",
            ".png": "image/png",
        }.get(target.suffix, "application/octet-stream")
        data = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        parsed = urlparse(self.path)
        qs = parse_qs(parsed.query)

        if parsed.path == "/api/devices":
            return self.send_json({"ok": True, "devices": list_adb_devices()})

        if parsed.path == "/api/snapshot":
            mode = qs.get("mode", ["live"])[0]
            pkg = qs.get("pkg", ["system_server"])[0] or "system_server"
            serial = qs.get("serial", [None])[0]
            reset_gfx = qs.get("reset_gfx", ["0"])[0] in ("1", "true", "yes")
            if mode == "demo_healthy":
                return self.send_json(generate_demo_snapshot("healthy", pkg))
            if mode == "demo_fault":
                return self.send_json(generate_demo_snapshot("fault_thermal_oom", pkg))
            return self.send_json(capture_live_adb_snapshot(serial, pkg, reset_gfx=reset_gfx))

        if parsed.path == "/api/bugreport":
            zip_path = qs.get("path", [""])[0]
            if not zip_path:
                return self.send_json({"ok": False, "error": "Please enter the path to an adb bugreport .zip file."})
            return self.send_json(analyze_bugreport_zip(zip_path))

        if parsed.path == "/api/runs":
            return self.send_json({"ok": True, "runs": list_saved_runs()})

        if parsed.path == "/api/load_run":
            name = qs.get("name", [""])[0]
            return self.send_json(load_saved_run(name))

        if parsed.path == "/api/foreground_pkg":
            serial = qs.get("serial", [None])[0]
            return self.send_json(get_foreground_package(serial))

        if parsed.path == "/api/pvt_compare":
            demo = qs.get("demo", ["0"])[0] in ("1", "true", "yes")
            return self.send_json(compute_pvt_variance(demo=demo))

        if parsed.path == "/api/download_bundle":
            name = os.path.basename(qs.get("name", [""])[0])
            target = (RUNS_DIR / name).resolve()
            if not name or not str(target).startswith(str(RUNS_DIR)) or not target.exists():
                self.send_error(404, "Bundle not found")
                return
            data = target.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "application/zip")
            self.send_header("Content-Disposition", f'attachment; filename="{name}"')
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        return self.serve_static(parsed.path)

    def do_POST(self):
        parsed = urlparse(self.path)
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length) if length > 0 else b"{}"
        try:
            payload = json.loads(raw.decode("utf-8"))
        except Exception:
            return self.send_json({"ok": False, "error": "Invalid JSON body"}, 400)

        if parsed.path == "/api/save_run":
            return self.send_json(save_run_bundle(payload))

        if parsed.path == "/api/action/sleep_wake":
            serial = payload.get("serial")
            adb_shell(serial, "input keyevent 223", timeout=5)
            time.sleep(2)
            adb_shell(serial, "input keyevent 224", timeout=5)
            return self.send_json({"ok": True, "message": "Sent SLEEP (223) -> 2s -> WAKEUP (224) via ADB."})

        if parsed.path == "/api/action/reset_gfx":
            serial = payload.get("serial")
            pkg = payload.get("pkg") or "system_server"
            code, _, err = adb_shell(serial, f"dumpsys gfxinfo {pkg} reset", timeout=6)
            if code != 0:
                return self.send_json({"ok": False, "error": err or "gfxinfo reset failed."})
            return self.send_json({"ok": True, "message": f"Reset FPS frame counters for {pkg}. Interact/play for 30-60s, then Capture Snapshot!"})

        if parsed.path == "/api/action/capture_bugreport":
            serial = payload.get("serial")
            ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
            out_zip = RUNS_DIR / f"bugreport_{ts}.zip"
            cmd = ["adb"]
            if serial:
                cmd += ["-s", serial]
            cmd += ["bugreport", str(out_zip)]
            code, out, err = run_cmd(cmd, timeout=180)
            if code != 0 or not out_zip.exists():
                return self.send_json({"ok": False, "error": err or out or "adb bugreport failed."})
            analysis = analyze_bugreport_zip(str(out_zip))
            return self.send_json({"ok": True, "zip_path": str(out_zip), "analysis": analysis})

        return self.send_json({"ok": False, "error": "Unknown endpoint"}, 404)


def main():
    port = int(os.environ.get("BEETLEBENCH_PORT", os.environ.get("BEETLE_PORT", "8765")))
    server = HTTPServer(("127.0.0.1", port), BeetleBenchHandler)
    print(f"============================================================")
    print(f"  BEETLEBENCH — Hardware, Firmware & Embedded Android QA")
    print(f"  Open in browser: http://127.0.0.1:{port}")
    print(f"  Press Ctrl+C to stop.")
    print(f"============================================================")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down BeetleBench...")


if __name__ == "__main__":
    main()
