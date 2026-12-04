from __future__ import annotations
import subprocess
from io import BytesIO
from PIL import Image


def capture_adb(serial: str | None = None, timeout: int = 15) -> Image.Image:
    cmd = ["adb"]
    if serial:
        cmd += ["-s", serial]
    cmd += ["exec-out", "screencap", "-p"]
    result = subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout)
    return Image.open(BytesIO(result.stdout)).convert("RGB")


def capture_desktop(monitor: int = 1) -> Image.Image:
    try:
        import mss
    except ImportError as exc:
        raise RuntimeError("Desktop capture requires the optional 'mss' package") from exc
    with mss.mss() as sct:
        monitors = sct.monitors
        if monitor < 1 or monitor >= len(monitors):
            raise ValueError(f"Monitor {monitor} unavailable; choose 1..{len(monitors)-1}")
        shot = sct.grab(monitors[monitor])
        return Image.frombytes("RGB", shot.size, shot.rgb)
