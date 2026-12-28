import { UserService } from "../../../common/service.js";
import { ConfigService } from "./configservice.js";
import { EventService } from "../system/eventservice.js";
import { PersistenceService } from "../system/persistence.js";
import { KotakAdapter } from "../../broker/clients/kotakadapter.js";
import { EXCHANGES, STOCKCODES } from "../../utils/constants.js";
import type { IExpiries, TExpiriesSet } from '../../utils/types.js';

export class Configurations extends UserService {
    expiries: TExpiriesSet;
    es?: EventService;
    ps?: PersistenceService;
    adapter?: KotakAdapter;
    marketTimings = {
        'nse_fo': [[9, 15], [15, 30]],
        'nse_cm': [[9, 15], [15, 30]],
        'mcx_fo': [[9, 0], [23, 50]],
    } as const;
    types = ['expiries', 'quotes'];

    constructor() {
        super('CONFIGURATIONS');
        this.expiries = {};
        for (const stockCode of STOCKCODES)
            this.expiries[stockCode] = { 'FUTURES': ['01JAN70'], 'OPTIONS': ['01JAN70'] };
    }

    async init(): Promise<boolean> {
        if (!this.initialized) {
            this.es = ConfigService.getServiceByName('EVENTSERVICE') as unknown as EventService;
            this.es.addListener('TEARDOWN', async () => {
                return await this.tearDown();
            });

            this.ps = ConfigService.getServiceByName('PERSISTSERVICE') as PersistenceService;
            for (const stockCode of STOCKCODES) {
                for (const type of ['FUTURES', 'OPTIONS']) {
                    const storedExpiries = this.ps.getData(`EXPIRIES_${stockCode}_${type}`);
                    if (storedExpiries.length > 0) {
                        this.expiries[stockCode]![type] = storedExpiries;
                        if (Date.now() > (new Date(storedExpiries[0]!).getTime() + 16 * 60 * 60 * 1000))
                            this.expiries[stockCode]![type] = storedExpiries.slice(1);
                    }
                }
            }
            this.adapter = await KotakAdapter.getInstance() as any as KotakAdapter;
            this.adapter.addListener('connection', async (isConnected: boolean) => {
                if (isConnected)
                    this.loadConfigurations();
            });
            this.initialized = true;
        }
        return this.initialized;
    }

    private async loadConfigurations() {
        try {
            for (const stockCode of STOCKCODES) {
                for (const type of ['FUTURES', 'OPTIONS']) {
                    if (!this.expiries[stockCode]![type] || this.expiries[stockCode]![type]!.length < 2)
                        await this.loadExpiries(stockCode, type);
                }
            }
        } catch (e: any) {
            this.error(`Error loading expiries: ${e.stack}`);
        }
    }

    private async loadExpiries(stockCode: string, type: string) {
        let dates = await this.fetchExpiries(stockCode, type) as string[];
        if (dates && dates.length > 0) {
            this.expiries[stockCode][type] = dates;
            await this.persistExpiries(stockCode, type, dates);
        }
    }

    private async fetchExpiries(stockCode: string, type: string): Promise<string[]> {
        if (this.adapter?.isConnected) {
            const response = await this.adapter?.get('expiries', {
                exchange: EXCHANGES[stockCode], underlying: stockCode,
                instrument_type: type === 'FUTURES' ? 'fut' : 'option'
            });
            if (response.ok)
                return (await response.json() as any)?.expiries;
            this.log(`Error fetching expiries for ${stockCode}: ${response.statusText}`);
        }
        return [];
    }

    private async persistExpiries(stockCode: string, type: string, dates: string[]) {
        this.expiries[stockCode][type] = dates;
        await this.ps?.setData(`EXPIRIES_${stockCode}_${type}`, dates);
    }

    getExpiries(stockCode: string, type: string = 'OPTIONS') {
        return this.expiries[stockCode][type] ?? [];
    }

    isMarketOpen(stockCode: string): boolean {
        const now = new Date();
        const day = now.getDay();
        const time = now.getHours() * 60 + now.getMinutes();

        const isHoliday = day === 0 || day === 6;
        const marketTimes = this.marketTimings[EXCHANGES[stockCode]];

        if (!isHoliday && marketTimes) {
            const [start, end] = marketTimes;
            const startTime = start[0] * 60 + start[1];
            const endTime = end[0] * 60 + end[1];
            const status = time >= startTime && time < endTime;
            return status;
        }
        return false;
    }

    async tearDown(): Promise<boolean> {
        return Promise.resolve(true);
    }
}