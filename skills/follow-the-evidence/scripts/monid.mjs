#!/usr/bin/env node
// Budget-guarded wrapper around the Monid CLI, used by the follow-the-evidence skill to read
// original sources that a plain web fetch cannot reach (X threads, Xiaohongshu notes, ...).
// No dependencies. Usage: node monid.mjs help

import {execFile} from 'node:child_process';
import {appendFile, mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {homedir, tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {realpathSync} from 'node:fs';

const HELP = `Monid for follow-the-evidence: read sources a normal fetch cannot reach.

  node monid.mjs status                       key, balance, limits, spend so far today
  node monid.mjs find "<what you need>"       search endpoints (free)
  node monid.mjs inspect <provider> <endpoint>   input schema and price (free)
  node monid.mjs run <provider> <endpoint> [--input JSON] [--query JSON] [--path JSON]
                     [--wait SECONDS] [--out FILE]

"run" checks the quoted price against the limits before it spends anything, then
prints the result body to stdout (or FILE) and the real cost to stderr.

Settings come from the environment, then .env in the current folder, then .env in
the skill's repository:
  MONID_API_KEY          optional; registered with the CLI if it has no key yet
  MONID_MAX_USD_PER_RUN  refuse a run quoted above this (default 0.05)
  MONID_MAX_USD_PER_DAY  refuse a run once today's spend would pass this (default 0.50)
`;

const here = dirname(realpathSync(fileURLToPath(import.meta.url)));
const ledgerFile = join(
	process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state'),
	'follow-the-evidence',
	'monid-ledger.jsonl',
);

function fail(message) {
	console.error('monid: ' + message);
	process.exit(1);
}

async function settings() {
	const found = {};
	// Later files do not override earlier ones; the real environment wins over both.
	for (const file of [join(process.cwd(), '.env'), resolve(here, '../../../.env')]) {
		const text = await readFile(file, 'utf8').catch(() => '');
		for (const line of text.split('\n')) {
			const match = line.match(/^\s*(?:export\s+)?(MONID_[A-Z_]+)\s*=\s*(.*?)\s*$/);
			if (!match || match[1] in found) continue;
			found[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
		}
	}
	const read = (name) => process.env[name] ?? found[name] ?? '';
	const dollars = (name, fallback) => {
		const text = read(name);
		if (text === '') return fallback;
		const value = Number(text);
		if (!Number.isFinite(value) || value < 0) fail(name + ' must be a non-negative number');
		return value;
	};
	return {
		key: read('MONID_API_KEY'),
		perRun: dollars('MONID_MAX_USD_PER_RUN', 0.05),
		perDay: dollars('MONID_MAX_USD_PER_DAY', 0.5),
	};
}

function cli(args, timeout = 60_000) {
	return new Promise((done) => {
		execFile(
			'monid',
			args,
			{env: {...process.env, NO_COLOR: '1'}, timeout, maxBuffer: 64 << 20},
			(error, stdout, stderr) => {
				if (error?.code === 'ENOENT')
					fail('the Monid CLI is not installed. Install: npm install -g @monid-ai/cli@latest');
				done({stdout, stderr, timedOut: Boolean(error?.killed)});
			},
		);
	});
}

/** Run a CLI command with -j and return the parsed JSON, or {error}. */
async function json(args, config, timeout) {
	for (let attempt = 0; ; attempt++) {
		const {stdout, stderr, timedOut} = await cli([...args, '-j'], timeout);
		if (timedOut) return {error: {code: 'TIMEOUT', message: 'the CLI did not answer in time'}};
		let data;
		try {
			data = JSON.parse(stdout.slice(stdout.indexOf('{')));
		} catch {
			return {error: {code: 'BAD_OUTPUT', message: (stderr || stdout).trim().slice(0, 400)}};
		}
		if (data.error?.code !== 'AUTH_FAILED' || attempt > 0) return data;
		if (!config.key)
			fail(
				'no Monid API key. Put MONID_API_KEY in .env (see .env.example), or run: monid keys add -k <key> -l main',
			);
		await cli(['keys', 'add', '-k', config.key, '-l', 'follow-the-evidence']);
	}
}

const today = () => new Date().toISOString().slice(0, 10);

async function spentToday() {
	const text = await readFile(ledgerFile, 'utf8').catch(() => '');
	let total = 0;
	for (const line of text.split('\n')) {
		if (!line.startsWith('{"day":"' + today())) continue;
		try {
			total += JSON.parse(line).usd || 0;
		} catch {}
	}
	return total;
}

async function record(entry) {
	const line = JSON.stringify({day: today(), at: new Date().toISOString(), ...entry}) + '\n';
	try {
		await mkdir(dirname(ledgerFile), {recursive: true});
		await appendFile(ledgerFile, line);
	} catch {
		console.error('monid: could not write the spend ledger, so the daily limit is not tracking this run');
	}
}

/** The price that applies to this request, picking the matching variant when the price depends on input. */
function quote(price, body, query) {
	let chosen = price;
	if (Array.isArray(price?.variants) && price.variants.length) {
		const given = {};
		for (const selector of price.selectors ?? [])
			given[selector.key] = (selector.in === 'query' ? query : body)?.[selector.key];
		const match = price.variants.find((variant) =>
			Object.entries(variant.when ?? {}).every(([key, value]) => given[key] === value),
		);
		chosen =
			match?.price ??
			price.variants
				.map((variant) => variant.price)
				.reduce((a, b) => ((b?.amount?.value ?? 0) > (a?.amount?.value ?? 0) ? b : a));
	}
	const usd = chosen?.amount?.value;
	if (typeof usd !== 'number' || chosen?.amount?.currency !== 'USD') return null;
	return {usd, perCall: chosen.type === 'PER_CALL', type: chosen.type};
}

const money = (usd) => '$' + usd.toFixed(usd < 0.01 ? 5 : 3);

function options(args, allowed) {
	const out = {};
	for (let i = 0; i < args.length; i += 2) {
		const name = args[i]?.replace(/^--/, '');
		if (!args[i]?.startsWith('--') || !allowed.includes(name) || args[i + 1] === undefined)
			fail('unexpected argument ' + args[i] + '. Run: node monid.mjs help');
		out[name] = args[i + 1];
	}
	return out;
}

function parse(text, flag) {
	if (text === undefined) return undefined;
	try {
		return JSON.parse(text);
	} catch {
		fail('--' + flag + ' is not valid JSON');
	}
}

async function status(config) {
	const who = await json(['whoami'], config);
	if (who.error) fail(who.error.message);
	const balance = await json(['balance'], config);
	const spent = await spentToday();
	console.log('key        ok');
	console.log('balance    ' + (balance.balance ? money(balance.balance.value) : 'unknown'));
	console.log('per run    up to ' + money(config.perRun));
	console.log('per day    up to ' + money(config.perDay) + ', spent today ' + money(spent));
}

async function find(config, query) {
	if (!query) fail('give a search phrase, e.g. find "read a tweet by url"');
	const data = await json(['discover', '-q', query, '-l', '8'], config);
	if (data.error) fail(data.error.message);
	for (const item of data.results ?? []) {
		const price = quote(item.price);
		const cost = price ? money(price.usd) + (price.perCall ? '/call' : '/unit') : 'price unknown';
		const health = item.metrics?.status ?? 'unknown';
		console.log(`${item.provider} ${item.endpoint}  ${cost}  ${health}`);
		console.log('    ' + String(item.description ?? '').replace(/\s+/g, ' ').slice(0, 200));
	}
	if (!data.results?.length) console.log('no endpoint found; try other words');
}

async function inspect(config, provider, endpoint) {
	if (!provider || !endpoint) fail('usage: inspect <provider> <endpoint>');
	const data = await json(['inspect', '-p', provider, '-e', endpoint], config);
	if (data.error) fail(data.error.message);
	const {input, price, description, summary, metrics} = data;
	console.log(JSON.stringify({provider, endpoint, description, summary, input, price, metrics}, null, 2));
}

async function run(config, provider, endpoint, rest) {
	if (!provider || !endpoint) fail('usage: run <provider> <endpoint> [--input JSON] ...');
	const flags = options(rest, ['input', 'query', 'path', 'wait', 'out']);
	const body = parse(flags.input, 'input');
	const query = parse(flags.query, 'query');
	parse(flags.path, 'path');
	const wait = Number(flags.wait ?? 120);
	if (!Number.isFinite(wait) || wait <= 0) fail('--wait must be a number of seconds');

	const info = await json(['inspect', '-p', provider, '-e', endpoint], config);
	if (info.error) fail(info.error.message);
	const price = quote(info.price, body, query);
	if (!price) fail('this endpoint has no price in USD that can be checked, so it was not run');
	if (price.usd > config.perRun + 1e-9)
		fail(`quoted ${money(price.usd)}, above the per-run limit ${money(config.perRun)}. Not run.`);
	const spent = await spentToday();
	if (spent + price.usd > config.perDay + 1e-9)
		fail(
			`today's spend is ${money(spent)}; this run (${money(price.usd)}) would pass the daily limit ${money(config.perDay)}. Not run.`,
		);
	if (!price.perCall)
		console.error(
			`monid: priced per unit (${money(price.usd)} each, ${price.type}); the real cost depends on how much comes back`,
		);

	const dir = await mkdtemp(join(tmpdir(), 'fte-monid-'));
	const saved = join(dir, 'run.json');
	try {
		const args = ['run', '-p', provider, '-e', endpoint, '-w', String(wait), '--save', saved];
		if (flags.input !== undefined) args.push('-i', flags.input);
		if (flags.query !== undefined) args.push('--query', flags.query);
		if (flags.path !== undefined) args.push('--path', flags.path);
		const reply = await json(args, config, (wait + 30) * 1000);
		const result = await readFile(saved, 'utf8').then(JSON.parse, () => reply);
		const target = provider + ' ' + endpoint;

		if (result.status !== 'COMPLETED') {
			// The call may still be running and billed, so count the quote until it is checked.
			const started = !result.error || result.error.code === 'TIMEOUT';
			if (started) await record({target, usd: price.usd, confirmed: false});
			fail(
				(result.error?.message ?? 'run ended as ' + (result.status ?? 'unknown')) +
					(started ? '. Check `monid runs list` before retrying, it may already be billed.' : ''),
			);
		}
		const cost = typeof result.cost?.value === 'number' ? result.cost.value : price.usd;
		await record({target, usd: cost, confirmed: typeof result.cost?.value === 'number'});
		const text = JSON.stringify(result.output ?? null, null, 2);
		if (flags.out) {
			await writeFile(flags.out, text);
			console.error('monid: wrote ' + flags.out);
		} else console.log(text);
		console.error(
			`monid: cost ${money(cost)}, today ${money(spent + cost)} of ${money(config.perDay)}` +
				(cost > config.perRun + 1e-9 ? '. This run cost MORE than the per-run limit.' : ''),
		);
	} finally {
		await rm(dir, {recursive: true, force: true});
	}
}

const [command, ...args] = process.argv.slice(2);
if (!command || command === 'help' || command === '--help' || command === '-h') {
	console.log(HELP);
} else {
	const config = await settings();
	if (command === 'status') await status(config);
	else if (command === 'find') await find(config, args.join(' '));
	else if (command === 'inspect') await inspect(config, args[0], args[1]);
	else if (command === 'run') await run(config, args[0], args[1], args.slice(2));
	else fail('unknown command ' + command + '. Run: node monid.mjs help');
}
