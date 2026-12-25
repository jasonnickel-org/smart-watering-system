import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ReadableStream } from 'node:stream/web';
import { setImmediate } from 'node:timers';

import CONFIG from '../../src/config.js';
import { closeDB, getSystemState, initDB } from '../../src/db/state.js';

// notify.js reads the webhook address once, when it is first imported.
const WEBHOOK = 'http://webhook.test';
process.env.N8N_WEBHOOK_URL = WEBHOOK;
const { refreshUtilityUsage, runDailyIntegrations } = await import('../../src/core/data-integration.js');

const ORIGINAL_FETCH = globalThis.fetch;
const ORIGINAL_METER = { ...CONFIG.api.aquahawk };

let dir;
let usage;
let loginReply;
let usageReply;
let logins;
let webhookReply;
let alerts;

const accept = () => new Response('', { status: 200 });
const refuse = () => new Response('', { status: 500 });
const unreachable = () => { throw new TypeError('fetch failed'); };

function dayAgo(days) {
  return new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
}

const acceptLogin = () => jsonResponse({ success: true }, { headers: { 'Set-Cookie': 'session=abc' } });

/** Lets everything that is not waiting on a timer or an open reply finish. */
async function settle() {
  for (let i = 0; i < 20; i += 1) await new Promise(resolve => setImmediate(resolve));
}

function jsonResponse(payload, init = {}) {
  return new Response(JSON.stringify(payload), { status: 200, ...init });
}

/** 40 daily readings, all `normal` gallons except the days named in `spikes`. */
function meterReadings(normal, spikes) {
  return Array.from({ length: 40 }, (_, index) => dayAgo(40 - index)).map(date => ({
    startTime: `${date}T07:00:00Z`,
    endTime: `${date}T07:00:00Z`,
    interval: '1 day',
    waterUse: { gallons: spikes[date] ?? normal },
  }));
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'taproot-leak-'));
  initDB(join(dir, 'state.db'));
  Object.assign(CONFIG.api.aquahawk, {
    district: 'example', username: 'user', password: 'pass', accountNumber: '000',
  });
  logins = 0;
  loginReply = acceptLogin;
  usageReply = () => jsonResponse({ success: true, timeseries: usage });
  webhookReply = accept;
  alerts = [];
  globalThis.fetch = async (url, init = {}) => {
    const target = String(url);
    if (target === 'https://example.aquahawk.us/login') {
      logins += 1;
      if (logins > 5) throw new Error('the meter client keeps signing in');
      return loginReply(init);
    }
    if (target.startsWith('https://example.aquahawk.us/timeseries?')) {
      return usageReply(init);
    }
    if (target === `${WEBHOOK}/notify`) {
      alerts.push(JSON.parse(init.body));
      return webhookReply(init);
    }
    throw new Error(`Unexpected fetch: ${target}`);
  };
});

afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
  Object.assign(CONFIG.api.aquahawk, ORIGINAL_METER);
  closeDB();
  rmSync(dir, { recursive: true, force: true });
});

describe('Water meter leak alert', () => {
  it('alerts once per flagged day, although the scan sees that day for two weeks', async () => {
    usage = meterReadings(500, { [dayAgo(3)]: 9000 });
    await refreshUtilityUsage({});
    await refreshUtilityUsage({});

    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].type, 'alert');
    assert.equal(alerts[0].severity, 'critical');
    assert.equal(alerts[0].data.date, dayAgo(3));
    assert.match(alerts[0].message, /9000 gallons/);

    usage = meterReadings(500, { [dayAgo(3)]: 9000, [dayAgo(1)]: 8000 });
    await refreshUtilityUsage({});
    assert.deepEqual(alerts.map(a => a.data.date), [dayAgo(3), dayAgo(1)]);
  });

  it('alerts at ten times a normal day and stays quiet just below it', async () => {
    usage = meterReadings(600, { [dayAgo(2)]: 5999 });
    await refreshUtilityUsage({});
    assert.equal(alerts.length, 0);

    usage = meterReadings(600, { [dayAgo(2)]: 6000 });
    await refreshUtilityUsage({});
    assert.equal(alerts.length, 1);
  });

  for (const [problem, reply] of [['refuses the alert', refuse], ['cannot be reached', unreachable]]) {
    it(`tries again on the next scan when the webhook ${problem}`, async () => {
      usage = meterReadings(500, { [dayAgo(2)]: 9000 });
      webhookReply = reply;
      await refreshUtilityUsage({});
      webhookReply = accept;
      await refreshUtilityUsage({});
      await refreshUtilityUsage({});

      assert.equal(alerts.length, 2);
    });
  }

  it('does not take a sign-in page for a delivered alert', async () => {
    const server = createServer((req, res) => {
      if (req.url === '/login') res.end('<h1>Sign in</h1>');
      else res.writeHead(302, { Location: '/login' }).end();
    }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      usage = meterReadings(500, { [dayAgo(2)]: 9000 });
      webhookReply = init => ORIGINAL_FETCH(`http://127.0.0.1:${server.address().port}/notify`, init);
      await refreshUtilityUsage({});
      assert.equal(alerts.length, 1);
      assert.equal(getSystemState(`usage_anomaly_alerted_${dayAgo(2)}`), null);
    } finally {
      server.closeAllConnections();
      server.close();
    }

    webhookReply = accept;
    await refreshUtilityUsage({});
    assert.equal(alerts.length, 2);
  });

  it('gives up on a webhook that never answers and tries again on the next scan', async () => {
    usage = meterReadings(500, { [dayAgo(3)]: 9000, [dayAgo(2)]: 9000 });
    const signals = [];
    webhookReply = ({ signal }) => new Promise((_, reject) => {
      signals.push(signal);
      signal?.addEventListener('abort', () => reject(signal.reason));
    });

    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      const scan = refreshUtilityUsage({});
      await settle();
      assert.equal(signals.length, 2, 'several flagged days must share one wait');
      assert.ok(signals.every(Boolean), 'the webhook call has no time limit');
      mock.timers.tick(9999);
      assert.deepEqual(signals.map(signal => signal.aborted), [false, false]);
      mock.timers.tick(1);
      assert.deepEqual(signals.map(signal => signal.aborted), [true, true]);
      assert.equal((await scan).error, undefined);
    } finally {
      mock.timers.reset();
    }

    webhookReply = accept;
    await refreshUtilityUsage({});
    assert.equal(alerts.length, 4);
  });

  it('finishes the alert before the daily run moves on, because a failed watering ends the process', async () => {
    usage = meterReadings(500, { [dayAgo(2)]: 9000 });
    let release;
    webhookReply = () => new Promise(resolve => { release = () => resolve(accept()); });

    let finished = false;
    const run = runDailyIntegrations({ yesterdayWeather: null }, 6).then(() => { finished = true; });
    await settle();
    assert.equal(alerts.length, 1);
    assert.equal(finished, false, 'the run moved on while the alert was still being sent');

    release();
    await run;
    assert.equal(getSystemState(`usage_anomaly_alerted_${dayAgo(2)}`), 'true');
  });

  it('signs in once more when the meter service refuses, then stops', async () => {
    usage = meterReadings(500, { [dayAgo(2)]: 9000 });
    const accepted = usageReply;
    let refusals = 0;
    usageReply = () => {
      refusals += 1;
      return refusals === 1 ? new Response('', { status: 401 }) : accepted();
    };
    assert.equal((await refreshUtilityUsage({})).error, undefined);
    assert.equal(logins, 2);

    logins = 0;
    usageReply = () => new Response('', { status: 403 });
    assert.match((await refreshUtilityUsage({})).error, /403/);
    assert.equal(logins, 2);
  });

  for (const step of ['login', 'usage']) {
    it(`gives up when the meter service starts its ${step} reply and never finishes it`, async () => {
      let signal;
      const stalled = init => {
        signal = init.signal;
        const body = new ReadableStream({
          start(controller) {
            signal.addEventListener('abort', () => controller.error(signal.reason));
          },
        });
        return new Response(body, { status: 200, headers: { 'Set-Cookie': 'session=abc' } });
      };
      if (step === 'login') loginReply = stalled;
      else usageReply = stalled;

      mock.timers.enable({ apis: ['setTimeout'] });
      try {
        const scan = refreshUtilityUsage({});
        await settle();
        mock.timers.tick(30000);
        assert.equal(signal.aborted, true, 'the time limit ended before the reply was read');
        assert.ok((await scan).error);
      } finally {
        mock.timers.reset();
      }
    });
  }

  it('alerts when the house normally uses no water at all', async () => {
    usage = meterReadings(0, { [dayAgo(2)]: 9000 });
    const result = await refreshUtilityUsage({});

    assert.equal(result.error, undefined);
    assert.equal(alerts.length, 1);
  });
});
