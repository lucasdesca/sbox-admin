import { file } from './paths.js';
import { readJson, writeJson } from './store.js';

const SETTINGS_FILE = file('settings.json');

const DEFAULTS = {
  port: 37015,
  /** Weekly or daily reboot of the whole machine (applies OS and Steam updates, frees memory). */
  machineReboot: { enabled: false, days: [1], time: '04:00', warnMinutes: [15, 5, 1], message: 'Server restart in {minutes} min' },
};

export const settings = { ...structuredClone(DEFAULTS), ...readJson(SETTINGS_FILE, {}) };
settings.machineReboot = { ...DEFAULTS.machineReboot, ...settings.machineReboot };

export const saveSettings = () => writeJson(SETTINGS_FILE, settings);

const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/;

export function updateMachineReboot(input) {
  const cur = settings.machineReboot;
  const days = Array.isArray(input.days) ? [...new Set(input.days.map(Number))].sort() : cur.days;
  if (days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) return { error: 'Days: 0 (Sunday) to 6' };
  const time = input.time ?? cur.time;
  if (!timeRe.test(time)) return { error: 'Time: HH:MM, 24 h' };
  const warn = Array.isArray(input.warnMinutes) ? [...new Set(input.warnMinutes.map(Number))].sort((a, b) => b - a) : cur.warnMinutes;
  if (warn.some((m) => !Number.isInteger(m) || m < 1 || m > 60)) return { error: 'Warnings: minutes from 1 to 60' };
  settings.machineReboot = {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : cur.enabled,
    days,
    time,
    warnMinutes: warn,
    message: typeof input.message === 'string' && input.message.trim() ? input.message.trim().slice(0, 200) : cur.message,
    lastFiredAt: cur.lastFiredAt ?? 0,
  };
  saveSettings();
  return { ok: true };
}
