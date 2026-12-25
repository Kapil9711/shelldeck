const { execFile, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

/**
 * Resolves a binary path using PATH and common Android SDK locations.
 * @param {string} name Binary name (e.g. 'emulator', 'adb', 'scrcpy').
 * @returns {string} Absolute path if found in SDK dirs, otherwise the bare name.
 */
function resolveBinary(name) {
  const home = os.homedir();
  const sdkRoots = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    path.join(home, 'Library', 'Android', 'sdk'),
    path.join(home, 'Android', 'Sdk'),
  ].filter(Boolean);

  const candidates = [];
  if (name === 'emulator') {
    for (const root of sdkRoots) candidates.push(path.join(root, 'emulator', 'emulator'));
  } else if (name === 'adb') {
    for (const root of sdkRoots) candidates.push(path.join(root, 'platform-tools', 'adb'));
  } else if (name === 'scrcpy') {
    candidates.push('/opt/homebrew/bin/scrcpy', '/usr/local/bin/scrcpy');
  }

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return name;
}

/**
 * Runs a command and resolves with stdout/stderr without throwing.
 * @param {string} bin Executable path or name.
 * @param {string[]} args Command arguments.
 * @param {number} timeout Timeout in ms.
 * @returns {Promise<{ ok: boolean, stdout: string, stderr: string, error?: Error }>}
 */
function runCommand(bin, args, timeout = 8000) {
  return new Promise((resolve) => {
    execFile(bin, args, { timeout }, (error, stdout = '', stderr = '') => {
      resolve({ ok: !error, stdout: String(stdout), stderr: String(stderr), error: error || undefined });
    });
  });
}

/**
 * Parses `adb shell cmd device_state print-states` output into state objects.
 * @param {string} output Raw command stdout.
 * @returns {Array<{ id: string, label: string }>}
 */
function parseDeviceStates(output) {
  const states = [];
  for (const line of String(output || '').split(/\r?\n/)) {
    const match = line.match(/identifier\s*=\s*(\d+).*?name\s*=\s*([A-Z0-9_]+)/i);
    if (match) {
      states.push({ id: match[1], label: match[2].replace(/_/g, ' ') });
    }
  }
  return states;
}

/**
 * Parses current device state identifier from `adb shell cmd device_state state`.
 * @param {string} output Raw command stdout.
 * @returns {string | null}
 */
function parseCurrentDeviceState(output) {
  const match = String(output || '').match(/identifier\s*=\s*(\d+)|^(\d+)$/im);
  return match ? (match[1] || match[2] || null) : null;
}

/**
 * Checks whether scrcpy is installed and returns version + install command hint.
 * @returns {Promise<{ installed: boolean, version: string | null, installHint: string }>}
 */
async function checkScrcpy() {
  const scrcpyBin = resolveBinary('scrcpy');
  const res = await runCommand(scrcpyBin, ['--version'], 4000);
  const installHint = process.platform === 'darwin'
    ? 'brew install scrcpy'
    : 'Install scrcpy from https://github.com/Genymobile/scrcpy';
  if (!res.ok) {
    return { installed: false, version: null, installHint };
  }
  const firstLine = res.stdout.split(/\r?\n/)[0]?.trim() || 'installed';
  return { installed: true, version: firstLine, installHint };
}

/**
 * Lists installed AVDs, running emulator serials, fold states, and scrcpy status.
 * @returns {Promise<{ emulators: Array<object>, scrcpy: object, adbAvailable: boolean, emulatorAvailable: boolean }>}
 */
async function listEmulators() {
  const emulatorBin = resolveBinary('emulator');
  const adbBin = resolveBinary('adb');

  const [avdRes, devicesRes, scrcpy] = await Promise.all([
    runCommand(emulatorBin, ['-list-avds'], 6000),
    runCommand(adbBin, ['devices'], 6000),
    checkScrcpy(),
  ]);

  const avdNames = avdRes.ok
    ? avdRes.stdout.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith('INFO'))
    : [];

  const runningSerials = devicesRes.ok
    ? devicesRes.stdout
        .split(/\r?\n/)
        .slice(1)
        .map((line) => line.trim().split(/\s+/))
        .filter((parts) => parts.length >= 2 && parts[0].startsWith('emulator-') && parts[1] === 'device')
        .map((parts) => parts[0])
    : [];

  const serialToAvd = new Map();
  await Promise.all(
    runningSerials.map(async (serial) => {
      const nameRes = await runCommand(adbBin, ['-s', serial, 'emu', 'avd', 'name'], 4000);
      if (nameRes.ok) {
        const avdName = nameRes.stdout.split(/\r?\n/).map((l) => l.trim()).find((l) => l && l !== 'OK');
        if (avdName) serialToAvd.set(avdName, serial);
      }
    })
  );

  const emulators = await Promise.all(
    avdNames.map(async (name) => {
      const serial = serialToAvd.get(name) || null;
      let foldStates = [];
      let currentFoldState = null;
      if (serial) {
        const [statesRes, currentRes] = await Promise.all([
          runCommand(adbBin, ['-s', serial, 'shell', 'cmd', 'device_state', 'print-states'], 4000),
          runCommand(adbBin, ['-s', serial, 'shell', 'cmd', 'device_state', 'state'], 4000),
        ]);
        if (statesRes.ok) foldStates = parseDeviceStates(statesRes.stdout);
        if (currentRes.ok) currentFoldState = parseCurrentDeviceState(currentRes.stdout);
      }
      return {
        name,
        running: Boolean(serial),
        serial,
        isFoldable: foldStates.length > 1,
        foldStates,
        currentFoldState,
      };
    })
  );

  return {
    emulators,
    scrcpy,
    adbAvailable: devicesRes.ok,
    emulatorAvailable: avdRes.ok,
  };
}

/**
 * Launches an Android emulator headless (-no-window -no-audio).
 * @param {string} name AVD name.
 * @returns {{ ok: true, name: string }}
 */
function startEmulatorHeadless(name) {
  if (!name || typeof name !== 'string' || !/^[\w.-]+$/.test(name)) {
    throw new Error('Invalid emulator name.');
  }
  const emulatorBin = resolveBinary('emulator');
  const child = spawn(emulatorBin, ['-avd', name, '-no-window', '-no-audio', '-no-boot-anim'], {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
  return { ok: true, name };
}

/**
 * Stops a running Android emulator via `adb emu kill`.
 * @param {string} serial Emulator serial (e.g. emulator-5554).
 * @returns {Promise<{ ok: true, serial: string }>}
 */
async function stopEmulator(serial) {
  if (!serial || typeof serial !== 'string' || !/^emulator-\d+$/.test(serial)) {
    throw new Error('Invalid emulator serial.');
  }
  const adbBin = resolveBinary('adb');
  const res = await runCommand(adbBin, ['-s', serial, 'emu', 'kill'], 6000);
  if (!res.ok) {
    throw new Error(res.stderr.trim() || res.stdout.trim() || 'Failed to stop emulator.');
  }
  return { ok: true, serial };
}

/**
 * Launches scrcpy for a running emulator, optionally aligned to the left edge of the screen.
 * @param {string} serial Emulator serial.
 * @param {boolean} alignLeft Whether to position the scrcpy window on the left.
 * @returns {Promise<{ ok: true, serial: string }>}
 */
async function openScrcpy(serial, alignLeft = true) {
  if (!serial || typeof serial !== 'string' || !/^emulator-\d+$/.test(serial)) {
    throw new Error('Invalid emulator serial.');
  }
  const status = await checkScrcpy();
  if (!status.installed) {
    throw new Error(`scrcpy is not installed. Run: ${status.installHint}`);
  }
  const scrcpyBin = resolveBinary('scrcpy');
  const args = ['-s', serial, '--window-title', `ShellDeck (${serial})`];
  if (alignLeft) {
    args.push('--window-x', '0', '--window-y', '40');
  }
  const child = spawn(scrcpyBin, args, {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
  return { ok: true, serial };
}

/**
 * Switches the foldable device state on a running emulator.
 * @param {string} serial Emulator serial.
 * @param {string} stateId Numeric device state identifier (or 'reset').
 * @returns {Promise<{ ok: true, serial: string, stateId: string }>}
 */
async function setDeviceState(serial, stateId) {
  if (!serial || typeof serial !== 'string' || !/^emulator-\d+$/.test(serial)) {
    throw new Error('Invalid emulator serial.');
  }
  const normalized = String(stateId);
  if (normalized !== 'reset' && !/^\d+$/.test(normalized)) {
    throw new Error('Invalid device state identifier.');
  }
  const adbBin = resolveBinary('adb');
  const res = await runCommand(adbBin, ['-s', serial, 'shell', 'cmd', 'device_state', 'state', normalized], 6000);
  if (!res.ok) {
    throw new Error(res.stderr.trim() || res.stdout.trim() || 'Failed to switch device state.');
  }
  return { ok: true, serial, stateId: normalized };
}

/**
 * Validates an emulator serial string (e.g. emulator-5554).
 * @param {string} serial Emulator serial to validate.
 * @returns {boolean}
 */
function isValidEmulatorSerial(serial) {
  return Boolean(serial && typeof serial === 'string' && /^emulator-\d+$/.test(serial));
}

/**
 * Validates and builds arguments for `adb shell input`.
 * @param {object} payload Input action payload.
 * @returns {string[]} ADB shell input argument list.
 */
function buildInputArgs(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Invalid input payload.');
  }
  const { type } = payload;
  if (type === 'tap') {
    const x = Math.round(Number(payload.x));
    const y = Math.round(Number(payload.y));
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0) {
      throw new Error('Invalid tap coordinates.');
    }
    return ['shell', 'input', 'tap', String(x), String(y)];
  }
  if (type === 'swipe') {
    const x1 = Math.round(Number(payload.x1));
    const y1 = Math.round(Number(payload.y1));
    const x2 = Math.round(Number(payload.x2));
    const y2 = Math.round(Number(payload.y2));
    const duration = Math.min(Math.max(Math.round(Number(payload.durationMs) || 250), 50), 2000);
    if (![x1, y1, x2, y2].every((v) => Number.isFinite(v) && v >= 0)) {
      throw new Error('Invalid swipe coordinates.');
    }
    return ['shell', 'input', 'swipe', String(x1), String(y1), String(x2), String(y2), String(duration)];
  }
  if (type === 'keyevent') {
    const keycode = Math.round(Number(payload.keycode));
    if (!Number.isFinite(keycode) || keycode < 0 || keycode > 500) {
      throw new Error('Invalid keycode.');
    }
    return ['shell', 'input', 'keyevent', String(keycode)];
  }
  if (type === 'text') {
    const raw = typeof payload.text === 'string' ? payload.text : '';
    if (!raw || raw.length > 200) {
      throw new Error('Invalid text input.');
    }
    const escaped = raw.replace(/ /g, '%s');
    return ['shell', 'input', 'text', escaped];
  }
  throw new Error(`Unsupported input type: ${String(type)}`);
}

/**
 * Captures a single PNG screenshot frame from a running emulator via `adb exec-out screencap -p`.
 * @param {string} serial Emulator serial.
 * @returns {Promise<Buffer>} Raw PNG image buffer.
 */
function captureEmulatorScreen(serial) {
  if (!isValidEmulatorSerial(serial)) {
    return Promise.reject(new Error('Invalid emulator serial.'));
  }
  const adbBin = resolveBinary('adb');
  return new Promise((resolve, reject) => {
    execFile(
      adbBin,
      ['-s', serial, 'exec-out', 'screencap', '-p'],
      { encoding: 'buffer', maxBuffer: 20 * 1024 * 1024, timeout: 6000 },
      (error, stdout, stderr) => {
        if (error) {
          const msg = stderr ? String(stderr).trim() : '';
          reject(new Error(msg || error.message || 'Failed to capture emulator screen.'));
          return;
        }
        if (!Buffer.isBuffer(stdout) || stdout.length < 8) {
          reject(new Error('Empty screenshot returned by emulator.'));
          return;
        }
        resolve(stdout);
      }
    );
  });
}

/**
 * Sends a tap, swipe, keyevent, or text input command to a running emulator.
 * @param {string} serial Emulator serial.
 * @param {object} payload Input action payload.
 * @returns {Promise<{ ok: true, serial: string }>}
 */
async function sendEmulatorInput(serial, payload) {
  if (!isValidEmulatorSerial(serial)) {
    throw new Error('Invalid emulator serial.');
  }
  const inputArgs = buildInputArgs(payload);
  const adbBin = resolveBinary('adb');
  const res = await runCommand(adbBin, ['-s', serial, ...inputArgs], 5000);
  if (!res.ok) {
    throw new Error(res.stderr.trim() || res.stdout.trim() || 'Failed to send input to emulator.');
  }
  return { ok: true, serial };
}

module.exports = {
  listEmulators,
  checkScrcpy,
  startEmulatorHeadless,
  stopEmulator,
  openScrcpy,
  setDeviceState,
  captureEmulatorScreen,
  sendEmulatorInput,
  isValidEmulatorSerial,
  buildInputArgs,
  parseDeviceStates,
  parseCurrentDeviceState,
};
