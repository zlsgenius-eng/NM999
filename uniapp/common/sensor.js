const VERTICAL_TOLERANCE = 5;
const STABLE_TARGET_MS = 1500;

function toDegrees(value) {
  return value * 180 / Math.PI;
}

function deltaAngle(current, baseline) {
  let value = current - baseline;
  while (value > 180) value -= 360;
  while (value < -180) value += 360;
  return value;
}

export function createTiltSensor({ onReading, onStable } = {}) {
  let baseline = null;
  let latest = null;
  let stableSince = null;
  let active = false;
  let handler = null;

  function publish(reading) {
    latest = reading;
    const relative = baseline
      ? {
        pitch: deltaAngle(reading.rawPitch, baseline.rawPitch),
        roll: deltaAngle(reading.rawRoll, baseline.rawRoll),
      }
      : { pitch: null, roll: null };
    const vertical = baseline
      ? Math.abs(relative.pitch) <= VERTICAL_TOLERANCE && Math.abs(relative.roll) <= VERTICAL_TOLERANCE
      : false;
    const now = Date.now();
    if (vertical) {
      if (stableSince === null) stableSince = now;
    } else {
      stableSince = null;
    }
    const stableMs = stableSince === null ? 0 : now - stableSince;
    const payload = { ...reading, ...relative, vertical, stableMs, stable: stableMs >= STABLE_TARGET_MS };
    onReading?.(payload);
    onStable?.(payload.stable);
  }

  function start() {
    if (active) return;
    active = true;

    // #ifdef H5
    handler = (event) => {
      if (!Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return;
      publish({ rawPitch: event.beta, rawRoll: event.gamma, source: "gravity_only" });
    };
    window.addEventListener("deviceorientation", handler, true);
    // #endif

    // #ifndef H5
    handler = (reading) => {
      const x = Number(reading.x) || 0;
      const y = Number(reading.y) || 0;
      const z = Number(reading.z) || 0;
      const rawPitch = toDegrees(Math.atan2(z, Math.sqrt(x * x + y * y)));
      const rawRoll = toDegrees(Math.atan2(x, Math.sqrt(y * y + z * z)));
      publish({ rawPitch, rawRoll, source: "gravity_only" });
    };
    uni.startAccelerometer({ interval: "ui" });
    uni.onAccelerometerChange(handler);
    // #endif
  }

  function calibrate() {
    if (!latest) return false;
    baseline = { rawPitch: latest.rawPitch, rawRoll: latest.rawRoll };
    stableSince = null;
    return true;
  }

  function stop() {
    active = false;
    stableSince = null;
    // #ifdef H5
    if (handler) window.removeEventListener("deviceorientation", handler, true);
    // #endif
    // #ifndef H5
    if (handler) uni.offAccelerometerChange(handler);
    uni.stopAccelerometer();
    // #endif
    handler = null;
  }

  return {
    start,
    calibrate,
    stop,
    get latest() {
      return latest;
    },
  };
}
