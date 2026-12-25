import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import CONFIG from '../../src/config.js';
import { closeDB, initDB } from '../../src/db/state.js';

// notify.js reads the webhook address once, when it is first imported.
const WEBHOOK = 'http://webhook.test';
process.env.N8N_WEBHOOK_URL = WEBHOOK;
const { refreshUtilityUsage, runDailyIntegrations } = await import('../../src/core/data-integration.js');

const ORIGINAL_FETCH = globalThis.fetch;
const ORIGINAL_METER = { ...CONFIG.api.aquahawk };

let dir;
let usage;
let webhookReply;
let alerts;

const accept = () => new Response('', { status: 200 });
const refuse = () => new Response('', { status: 500 });
const unreachable = () => { throw new TypeError('fetch failed'); };

function dayAgo(days) {
  return new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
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
  webhookReply = accept;
  alerts = [];
  globalThis.fetch = async (url, init = {}) => {
    const target = String(url);
    if (target === 'https://example.aquahawk.us/login') {
      return jsonResponse({ success: true }, { headers: { 'Set-Cookie': 'session=abc' } });
    }
    if (target.startsWith('https://example.aquahawk.us/timeseries?')) {
      return jsonResponse({ success: true, timeseries: usage });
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

  it('gives up on a webhook that never answers and tries again on the next scan', async () => {
    usage = meterReadings(500, { [dayAgo(2)]: 9000 });
    let contacted;
    const waiting = new Promise(resolve => { contacted = resolve; });
    webhookReply = ({ signal }) => new Promise((_, reject) => {
      signal?.addEventListener('abort', () => reject(signal.reason));
      contacted(signal);
    });

    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      const scan = refreshUtilityUsage({});
      const signal = await waiting;
      assert.ok(signal, 'the webhook call has no time limit');
      mock.timers.tick(9999);
      assert.equal(signal.aborted, false);
      mock.timers.tick(1);
      assert.equal(signal.aborted, true);
      assert.equal((await scan).error, undefined);
    } finally {
      mock.timers.reset();
    }

    webhookReply = accept;
    await refreshUtilityUsage({});
    assert.equal(alerts.length, 2);
  });

  it('finishes the alert before the daily run moves on, because a failed watering ends the process', async () => {
    usage = meterReadings(500, { [dayAgo(2)]: 9000 });
    await runDailyIntegrations({ yesterdayWeather: null }, 6);
    assert.equal(alerts.length, 1);
  });

  it('alerts when the house normally uses no water at all', async () => {
    usage = meterReadings(0, { [dayAgo(2)]: 9000 });
    const result = await refreshUtilityUsage({});

    assert.equal(result.error, undefined);
    assert.equal(alerts.length, 1);
  });
});
