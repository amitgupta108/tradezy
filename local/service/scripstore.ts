import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import readline from 'node:readline';
import csvParser from 'csv-parser';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { ConfigService } from './config/configservice.js';
import { kotakscrips, filters, tp_filters, EXCHANGES, STOCKCODES } from '../utils/constants.js';
import { BrokerService } from '../../common/service.js';
import { WEB_DATA_PATH } from '../../common/path.js';
import { CommonService } from '../broker/common/m_common.mjs'
import type { provider, Scrip } from '../utils/types.js';

const FIELD_MAP = {
	pSymbol: 'token',
	pExchSeg: 'exchange',
	pInstType: 'type',
	pSymbolName: 'underlying',
	pTrdSymbol: 'tradingSymbol',
	pScripRefKey: 'symbol',
	pExpiryDate: 'nExpiry'
};

const keys_kept = new Set(Object.keys(FIELD_MAP));
const todayStr = new Date().toISOString().split('T')[0];
const extension = '.ndjson';

const filterfn = (record: any, filters: { [key: string]: any[] }) => {
	let included = true;
	for (const [cleanKey, allowedValues] of Object.entries(filters)) {
		if (!allowedValues.includes(record[cleanKey]))
			included = false;
	}
	return included;
}
/*
const expiryMap: { [key: string]: string } = {}
const formatExpiry = (exchange: string, time: string): string => {
	//"Wed, 14 Jun 2017 07:00:00 GMT"
	if (expiryMap[time])
		return expiryMap[time];
	const date = new Date(Number(time + '000')).toUTCString();
	expiryMap[time] = date.slice(5, 7) + date.slice(8, 11).toUpperCase() + (exchange === 'nse_fo' ? Number(date.slice(14, 16)) + 10 : date.slice(14, 16));
	return expiryMap[time];
}
*/
export class ScripStore extends BrokerService {
	inMemoryStore: Map<string, Scrip> = new Map();
	constructor(name: string) {
		super(name);
	}

	async init() {
		if (!this.initialized) {
			let p: Promise<string> = (process.env.PTFETCH_SCRIPS === 'Y') ? this.remoteLoad(tp_filters) : this.load(filters);

			return p.then((response) => {
				this.initialized = true;
				return { status: response };
			}).catch((error) => {
				this.error(error);
				return { status: 'error', reason: error.message };
			});
		}
	}

	private async remoteLoad(filters: { [key: string]: any[] }): Promise<string> {
		return await new Promise(async (resolve, reject) => {
			try {
				const cs = ConfigService.getServiceByName('COMMONSERVICE') as CommonService;
				const scrips = await cs.tpScrips(filters);
				for (const s of scrips) {
					this.inMemoryStore.set(s.scripReferenceKey, s as Scrip);
				}
				resolve('scrips remote load, size ' + this.inMemoryStore.size);
			} catch (error) {
				reject(error);
			}
		});
	}

	private async load(filters: { [key: string]: any[] }, stockCodes?: string[]): Promise<string> {
		this.log('Checking for local file cache...');
		const promises = [] as any[];

		const codes = stockCodes && stockCodes.length > 0 ? stockCodes : STOCKCODES;
		for (const s of codes) {
			const file = path.join(WEB_DATA_PATH, `${EXCHANGES[s]}_${todayStr}${extension}`);
			if (!fs.existsSync(file))
				await this.saveJSONFile(s, filters);

			if (fs.existsSync(file))
				promises.push(this.loadFromFile(file, filters));
			else
				this.log(`file not found ${file}`);
		}

		const results = await Promise.all(promises);
		return 'scrips local load, size ' + this.inMemoryStore.size + (results.length > 0 ? '|' + results.join('|') : '');
	}

	private async loadFromFile(file: string, filters: { [key: string]: any[] }): Promise<string> {
		let count = 0;
		return new Promise((resolve, reject) => {
			const jsonfile = fs.createReadStream(file, { encoding: 'utf8' });
			const rl = readline.createInterface({
				input: jsonfile,
				crlfDelay: Infinity // Recognizes both \r\n and \n correctly
			});

			rl.on('line', (line) => {
				if (line.trim()) {
					const s = JSON.parse(line);
					this.inMemoryStore.set(s.symbol, s as Scrip);
					count++;
				}
			});

			rl.on('close', () => {
				this.log(`Loaded ${count} records directly from cache file ${file}.`);
				resolve(`${file}: loaded`);
			});
		});
	}

	private getUpdatedUrl(url: string) {
		const dateRegex = /\d{4}-\d{2}-\d{2}/;
		return url.replace(dateRegex, todayStr);
	}

	private async clearStaleCacheFiles(includesTodays: boolean = false) {
		this.log('Running background garbage collection on stale disk caches...');

		const files = await fsp.readdir(WEB_DATA_PATH);
		for (const file of files) {
			if (file.endsWith(extension) && (!includesTodays || !file.includes(todayStr))) {
				await fsp.unlink(path.join(WEB_DATA_PATH, file));
				this.log(`[GC] Deleted stale cache file from disk: ${file}`);
			}
		}
		this.log(`[GC] run successfully complete.`);
	}

	private async saveJSONFile(stockCode: string, filters: { [key: string]: any[] }): Promise<string> {
		const exchange = EXCHANGES[stockCode];
		const todaysCSVURL = this.getUpdatedUrl(kotakscrips[exchange]);

		const response = await fetch(todaysCSVURL);
		if (!response.ok) {
			throw new Error(`Failed to fetch ${todaysCSVURL}: ${response.statusText}`);
		}

		const todaysJSONFile = path.join(WEB_DATA_PATH, `${exchange}_${todayStr}${extension}`);
		const nodeStream = Readable.fromWeb(response.body as any);
		await pipeline(
			nodeStream,
			csvParser({
				mapHeaders: ({ header }) => keys_kept.has(header) ? header : null
			}),
			async function* (csvrows: AsyncIterable<Scrip>) {
				for await (const row of csvrows) {
					const scrip = {} as Scrip;
					for (const [rawKey, cleanKey] of Object.entries(FIELD_MAP)) {
						const v = row[rawKey] as string;
						if (rawKey === 'pScripRefKey')
							scrip[cleanKey] = v !== '' ? v.replaceAll('.00', '') : row['pTrdSymbol'];
						else if (rawKey === 'pInstType')
							scrip[cleanKey] = v.endsWith('FUT') ? 'FUT' : (v.endsWith('CE') || v.endsWith('PE')) ? 'OPT' : 'IDX'
						//else if (rawKey === 'pExpiryDate')
						//	scrip[cleanKey] = formatExpiry(row['pExchSeg'], v);
						else
							scrip[cleanKey] = v;
					}
					let idx = scrip['symbol'].search(/[0-9]/);
					scrip['expiry'] = idx > 0 ? scrip['symbol'].slice(idx, idx + 7) : 'NOEXPIRY';
					scrip['provider'] = 'KOTAK';
					if (filterfn(scrip, filters))
						yield (JSON.stringify(scrip) + '\n').toString();
				}
			},
			fs.createWriteStream(todaysJSONFile, { flags: 'a', encoding: 'utf8' })
		);
		return `${exchange} : file saved`;
	}

	getAllScrips(): Scrip[] {
		return Array.from(this.inMemoryStore.values());
	}

	findScripByKey(columnName: string, value: string): Scrip | null {
		return Array.from(this.inMemoryStore.values()).find((row: any) => row[columnName] === value) || null;
	}

	findScripBySymbol(key: string): Scrip | null {
		return this.inMemoryStore.get(key) || null;
	}

	queryStore(filterFn: any): Scrip[] | undefined {
		return Array.from(this.inMemoryStore.values()).filter(filterFn);
	}

	getScrips(filters: { [key: string]: any[] }): Scrip[] | undefined {
		return Array.from(this.inMemoryStore.values()).filter((r) => filterfn(r, filters));
	}

	getSubsRequest(provider: provider, symbol: string): string | undefined {
		if (['NIFTY', 'VIX'].includes(symbol)) {
			return symbol === 'NIFTY' ? 'nse_cm|Nifty 50' : symbol === 'VIX' ? 'nse_cm|INDIA VIX' : '';
		}
		else {
			const scrip = this.findScripBySymbol(symbol);
			if (scrip)
				return scrip!.exchange + '|' + scrip!.token;
		}
	}

	getSymbol(provider: provider, token: string): string | undefined {
		if (['Nifty 50', 'INDIA VIX'].includes(token))
			return token.toUpperCase() === 'NIFTY 50' ? 'NIFTY' : token.toUpperCase() === 'INDIA VIX' ? 'VIX' : '';

		const entry = Array.from(this.inMemoryStore.values()).find((s) => s.provider === provider && s.token === token);
		return entry?.symbol;
	}

	async tearDown(): Promise<boolean> {
		this.log('exited');
		return true;
	}
}