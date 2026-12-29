import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { Router, json, fail, readBody, cookies } from './http.js';
import * as auth from './auth.js';
import { servers, getServer, createServer, updateServerConfig, deleteServer, DEFAULT_SCHEDULE } from './servers.js';
import { readConfigFile, writeConfigFile, workshopDetails, parseLenient, parseUsers, hasComments, CONFIG_FILES } from './files.js';
import { history, hostInfo } from './metrics.js';
import { historyPoints } from './history.js';
import { settings, updateMachineReboot } from './settings.js';
import { nextMachineReboot, rebootMachine, tick as runScheduler, MACHINE_REBOOT } from './scheduler.js';
import { START_WITH_WINDOWS, startsWithWindows, setStartWithWindows } from './autostart.js';
import { listTemplates, coverPath } from './templates.js';
import { steamcmdReady } from './steamcmd.js';
import { audit, recentActivity, marksSince } from './audit.js';
import { events } from './events.js';
import { updateState, checkForUpdate, installUpdate, runningVersion } from './update.js';
import { DEV, WEB_DIR, file } from './paths.js';

export const router = new Router();
const COOKIE = 'sboxadmin_session';

const get = (p, h, o) => router.add('GET', p, h, o);
const post = (p, h, o) => router.add('POST', p, h, o);
const put = (p, h, o) => router.add('PUT', p, h, o);
const del = (p, h, o) => router.add('DELETE', p, h, o);

export function clientIp(req) {
  return req.socket.remoteAddress ?? 'unknown';
}

/** Names the web interface served: a page left open sees that the panel now serves another one, and loads it. */
const WEB_BUILD = (() => {
  try {
    return createHash('sha256').update(fs.readFileSync(path.join(WEB_DIR, 'index.html'))).digest('hex').slice(0, 12);
  } catch {
    return null;
  }
})();

function setSessionCookie(req, res, token, maxAge) {
  // Secure only over HTTPS: a panel without certificate (plain HTTP) must still be able to log in.
  const secure = req.socket.encrypted ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`);
}

export const sessionUser = (req) => auth.userFromToken(cookies(req)[COOKIE]);

/** Runs an action that may throw or reject, answering { ok } or the error text. */
async function act(res, fn) {
  try {
    await fn();
    json(res, 200, { ok: true });
  } catch (e) {
    fail(res, 409, e.message);
  }
}

const withServer = (handler) => async (ctx) => {
  const s = getServer(ctx.params.id);
  if (!s) return fail(ctx.res, 404, 'Unknown server');
  return handler({ ...ctx, server: s });
};

const result = (res, r) => (r.error ? fail(res, 400, r.error) : json(res, 200, r));

// ---- session ----

get('/api/session', ({ req, res }) => {
  const user = sessionUser(req);
  json(res, 200, {
    version: runningVersion(),
    build: WEB_BUILD,
    dev: DEV,
    platform: process.platform,
    features: { machineReboot: MACHINE_REBOOT, startWithWindows: START_WITH_WINDOWS },
    setupRequired: auth.setupRequired(),
    setupCodePending: auth.setupCodePending(),
    user: user ? auth.publicUser(user) : null,
  });
}, { public: true });

post('/api/setup', async ({ req, res, body }) => {
  const ip = clientIp(req);
  const wait = auth.loginBlocked(ip);
  if (wait) return fail(res, 429, `Too many tries, wait ${wait}s`);
  const r = auth.completeSetup(body.code, body.username, body.password);
  if (r.error) {
    if (r.error === 'Invalid code') auth.recordFailure(ip);
    return fail(res, 400, r.error);
  }
  auth.clearFailures(ip);
  audit(body.username, 'panel.setup', `master account set from ${ip}`);
  const token = auth.login(body.username, body.password);
  setSessionCookie(req, res, token, 14 * 86400);
  json(res, 200, { ok: true });
}, { public: true });

post('/api/login', async ({ req, res, body }) => {
  const ip = clientIp(req);
  const wait = auth.loginBlocked(ip);
  if (wait) return fail(res, 429, `Too many tries, wait ${wait}s`);
  const token = auth.login(body.username, body.password);
  if (!token) {
    auth.recordFailure(ip);
    audit(String(body.username ?? '').slice(0, 40), 'login.failed', ip);
    return fail(res, 401, 'Wrong username or password');
  }
  auth.clearFailures(ip);
  audit(sessionUser({ headers: { cookie: `${COOKIE}=${token}` } })?.username, 'login', ip);
  setSessionCookie(req, res, token, 14 * 86400);
  json(res, 200, { ok: true });
}, { public: true });

post('/api/logout', ({ req, res }) => {
  auth.logout(cookies(req)[COOKIE]);
  setSessionCookie(req, res, '', 0);
  json(res, 200, { ok: true });
});

put('/api/me/password', ({ res, user, body }) => result(res, auth.changeOwnPassword(user, body.current, body.password)));

// ---- overview ----

get('/api/overview', ({ res }) => {
  json(res, 200, {
    host: hostInfo(),
    steamcmd: steamcmdReady(),
    servers: [...servers.values()].map((s) => s.summary()),
    nextMachineReboot: nextMachineReboot(),
  });
});

/** When the period asked for started (`period`: how far back from now, in ms). 30 days at most, which is all the panel keeps. */
function periodStart(req) {
  const longest = 30 * 86_400_000;
  const asked = Number(new URL(req.url, 'http://x').searchParams.get('period'));
  return Date.now() - (asked > 0 && asked < longest ? asked : longest);
}

/** The last hour, one sample every 5 seconds. */
get('/api/metrics', ({ res }) => json(res, 200, history));

/** Older than that: one point a minute (`minute`) or every 15 minutes (`quarter`), with what happened to servers. */
get('/api/metrics/:step', ({ req, res, params }) => {
  const since = periodStart(req);
  const points = historyPoints(params.step, since);
  if (!points) return fail(res, 404, 'Unknown step');
  json(res, 200, { points, marks: marksSince(since).map(({ at, action, detail }) => ({ at, action, detail })) });
});

get('/api/events', ({ req, res, user }) => {
  events.attach(req, res, { can: (perm) => auth.can(user, perm) });
});

get('/api/activity', ({ res, user }) => json(res, 200, recentActivity((perm) => auth.can(user, perm))));

// ---- servers ----

get('/api/servers', ({ res }) => json(res, 200, [...servers.values()].map((s) => s.summary())));

/** One launch argument's value, asked for when someone wants to read it. */
get('/api/servers/:id/args/:arg', withServer(({ res, server, params }) => {
  const arg = server.cfg.args.find((a) => a.id === params.arg);
  if (!arg) return fail(res, 404, 'Unknown launch argument');
  json(res, 200, { value: arg.value });
}), { perm: 'settings.edit' });

get('/api/templates', ({ res }) => json(res, 200, listTemplates()), { perm: 'servers.manage' });

get('/api/templates/:id/cover', ({ res, params }) => {
  const cover = coverPath(params.id);
  if (!cover) return fail(res, 404, 'No cover');
  res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-cache' });
  fs.createReadStream(cover).on('error', () => res.destroy()).pipe(res);
}, { perm: 'servers.manage' });

post('/api/servers', ({ res, user, body }) => result(res, createServer(body, user.username)), { perm: 'servers.manage' });

get('/api/servers/:id', withServer(({ res, server }) => json(res, 200, { summary: server.summary(), config: server.publicConfig(), defaultSchedule: DEFAULT_SCHEDULE })));

put('/api/servers/:id', withServer(({ res, user, server, body }) => {
  const r = updateServerConfig(server, body, user.username);
  // An edited restart schedule takes effect now, not at the scheduler's next round.
  if (r.ok) runScheduler();
  result(res, r);
}), { perm: 'settings.edit' });

del('/api/servers/:id', withServer(({ res, user, server, body }) => result(res, deleteServer(server, user.username, body.deleteFiles === true))), { perm: 'servers.manage' });

const control = (name, fn) =>
  post(`/api/servers/:id/${name}`, withServer(({ res, user, server, body }) => act(res, () => {
    audit(user.username, `server.${name}`, server.cfg.name);
    return fn(server, user.username, body);
  })), { perm: 'control.server' });

control('start', (s, who) => {
  s.checkArgs(); // told now: a start's own failures only show in the console
  s.start(who).catch((e) => s.ctl(`start failed: ${e.message}`));
});
control('stop', (s, who) => s.stop(who));
control('restart', (s, who) => {
  s.checkArgs(); // before the stop: the server would not come back
  return s.stop(who, { restart: true });
});
control('kill', (s, who) => s.kill(who));
control('update', (s, who) => {
  s.checkStopped();
  // A hand-started update also checks every file (validate); updates before a start do not.
  s.runUpdate(who, { validate: true }).catch((e) => s.ctl(`update failed: ${e.message}`));
});
control('reinstall', (s, who) => {
  s.checkReinstall();
  s.reinstall(who).catch((e) => s.ctl(`reinstall failed: ${e.message}`));
});
control('skip-restart', (s) => {
  if (!s.nextScheduled) throw new Error('No scheduled restart');
  s.skipScheduled = s.skipScheduled === s.nextScheduled ? null : s.nextScheduled;
  events.broadcast('server', s.summary());
});

post('/api/servers/:id/command', withServer(({ res, user, server, body }) => act(res, () => {
  const line = String(body.command ?? '').slice(0, 500);
  audit(user.username, 'server.command', `${server.cfg.name}: ${line}`);
  server.command(line, user.username);
})), { perm: 'console.write' });

get('/api/servers/:id/console', withServer(({ req, res, server }) => {
  const client = server.console.attach(req, res);
  server.console.send(client, 'backlog', server.lines);
}), { perm: 'console.view' });

get('/api/servers/:id/players', withServer(({ req, res, server }) => json(res, 200, server.players.report(periodStart(req)))), { perm: 'console.view' });

get('/api/servers/:id/logs', withServer(({ res, server }) => json(res, 200, server.logDays())), { perm: 'console.view' });

get('/api/servers/:id/logs/:day', withServer(({ res, server, params }) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.day)) return fail(res, 400, 'Bad day');
  const p = file('logs', server.id, `${params.day}.log`);
  if (!fs.existsSync(p)) return fail(res, 404, 'No log for that day');
  res.writeHead(200, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Disposition': `attachment; filename="${server.cfg.name.replace(/[^\w.-]+/g, '_')}-${params.day}.log"`,
  });
  fs.createReadStream(p).pipe(res);
}), { perm: 'console.view' });

// ---- config files ----

get('/api/servers/:id/files/:name', withServer(({ res, server, params }) => {
  const r = readConfigFile(server, params.name);
  if (!r) return fail(res, 404, 'Unknown file');
  json(res, 200, r);
}), { perm: 'files.edit' });

put('/api/servers/:id/files/:name', withServer(({ res, user, server, params, body }) => {
  if (!(params.name in CONFIG_FILES)) return fail(res, 404, 'Unknown file');
  const r = writeConfigFile(server, params.name, body.text);
  if (r.ok) audit(user.username, 'file.edit', `${server.cfg.name}: config/${params.name}`);
  result(res, r);
}), { perm: 'files.edit' });

get('/api/workshop', async ({ req, res }) => {
  const ids = (new URL(req.url, 'http://x').searchParams.get('ids') ?? '').split(',');
  json(res, 200, await workshopDetails(ids));
});

/** Ids of a server's workshop.json, parsed (for the list editor). */
get('/api/servers/:id/workshop', withServer(({ res, server }) => {
  const { text } = readConfigFile(server, 'workshop.json');
  try {
    const data = parseLenient(text);
    json(res, 200, { ids: Array.isArray(data) ? data.map(String) : [], comments: hasComments(text) });
  } catch (e) {
    fail(res, 422, `workshop.json is not valid: ${e.message}`);
  }
}), { perm: 'files.edit' });

/** Entries of a server's users.json, parsed (for the list editor). */
get('/api/servers/:id/users', withServer(({ res, server }) => {
  const { text } = readConfigFile(server, 'users.json');
  try {
    const data = parseUsers(text);
    if (!Array.isArray(data)) throw new Error('it is not a list');
    json(res, 200, { admins: data, comments: hasComments(text) });
  } catch (e) {
    fail(res, 422, `users.json is not valid: ${e.message}`);
  }
}), { perm: 'files.edit' });

// ---- panel settings ----

get('/api/settings', ({ res }) => {
  json(res, 200, {
    port: settings.port,
    machineReboot: settings.machineReboot,
    nextMachineReboot: nextMachineReboot(),
    startWithWindows: START_WITH_WINDOWS && startsWithWindows(),
  });
});

put('/api/settings/start-with-windows', ({ res, user, body }) => {
  if (!START_WITH_WINDOWS) return fail(res, 400, 'Only on Windows');
  return act(res, () => {
    setStartWithWindows(body.enabled === true);
    audit(user.username, 'settings.start-with-windows', body.enabled === true ? 'on' : 'off');
  });
}, { perm: 'panel.settings' });

put('/api/settings/machine-reboot', ({ res, user, body }) => {
  if (!MACHINE_REBOOT) return fail(res, 400, 'Not available on Windows');
  const r = updateMachineReboot(body);
  if (r.ok) audit(user.username, 'settings.machine-reboot', JSON.stringify({ enabled: settings.machineReboot.enabled, days: settings.machineReboot.days, time: settings.machineReboot.time }));
  result(res, r);
}, { perm: 'panel.settings' });

post('/api/machine/reboot', ({ res, user }) => {
  if (!MACHINE_REBOOT) return fail(res, 400, 'Not available on Windows');
  json(res, 200, { ok: true });
  rebootMachine(user.username);
}, { perm: 'panel.settings' });

// ---- panel updates ----

get('/api/update', ({ res }) => json(res, 200, updateState()), { perm: 'panel.settings' });

post('/api/update/check', async ({ res }) => {
  try {
    json(res, 200, await checkForUpdate());
  } catch (e) {
    fail(res, 502, `Could not look for updates: ${e.message}`);
  }
}, { perm: 'panel.settings' });

post('/api/update/install', ({ res, user }) => act(res, () => installUpdate(user.username)), { perm: 'panel.settings' });

// ---- users ----

get('/api/users', ({ res }) => json(res, 200, { users: auth.listUsers(), permissions: auth.PERMISSIONS }), { perm: 'users.manage' });

post('/api/users', ({ res, user, body }) => {
  const r = auth.createUser(body.username, body.password, body.permissions);
  if (r.ok) audit(user.username, 'user.create', body.username);
  result(res, r);
}, { perm: 'users.manage' });

put('/api/users/:name', ({ res, user, params, body }) => {
  const target = auth.listUsers().find((u) => u.username === params.name);
  if (target?.role === 'master' && user.role !== 'master') return fail(res, 403, 'Only the master can edit the master');
  const r = auth.updateUser(params.name, { password: body.password, permissions: body.permissions });
  if (r.ok) audit(user.username, 'user.edit', params.name);
  result(res, r);
}, { perm: 'users.manage' });

del('/api/users/:name', ({ res, user, params }) => {
  if (params.name === user.username) return fail(res, 400, 'You cannot delete yourself');
  const r = auth.deleteUser(params.name);
  if (r.ok) audit(user.username, 'user.delete', params.name);
  result(res, r);
}, { perm: 'users.manage' });

// ---- dispatch ----

export async function handleApi(req, res) {
  const url = new URL(req.url, 'http://x');
  const found = router.match(req.method, url.pathname);
  if (!found) return fail(res, 404, 'Not found');
  const { route, params } = found;

  // CSRF: a custom header cannot be sent cross-site without a CORS preflight, which we never allow.
  if (req.method !== 'GET' && req.headers['x-sboxadmin'] !== '1') return fail(res, 403, 'Missing request header');

  let user = null;
  if (!route.opts.public) {
    user = sessionUser(req);
    if (!user) return fail(res, 401, 'Not logged in');
    if (route.opts.perm && !auth.can(user, route.opts.perm)) return fail(res, 403, 'You do not have permission for this');
  }

  let body = {};
  if (req.method !== 'GET') {
    try {
      body = await readBody(req);
    } catch (e) {
      return fail(res, e.status ?? 400, e.message);
    }
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return fail(res, 400, 'Body must be a JSON object');
  }

  try {
    await route.handler({ req, res, params, user, body });
  } catch (e) {
    console.error(e);
    if (!res.headersSent) fail(res, 500, 'Internal error');
  }
}
