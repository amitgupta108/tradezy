import { ConfigService } from "./configservice.mjs";
import type { IExpiries, TExpiriesSet } from '../../utils/types.js';
import { EXCHANGES, STOCKCODES, FUT_EXPIRIES } from "../../utils/constants.js";
import { KotakAdapter } from "../../broker/clients/kotakadapter.js";
import { UserService } from "../../../common/service.js";
import { PersistenceService } from "../system/persistence.js";

export class Configurations extends UserService {
    expiries: TExpiriesSet = {
        'NIFTY': { 'FUTURES': [], 'OPTIONS': [] } as IExpiries,
        'CRUDEOIL': { 'FUTURES': [], 'OPTIONS': [] } as IExpiries
    };
    ps: any;
    marketTimings: any;

    constructor() {
        super('CONFIGURATIONS');
        this.marketTimings = {
            'nse_fo': [[9, 15], [15, 30]],
            'nse_cm': [[9, 15], [15, 30]],
            'mcx_fo': [[9, 0], [23, 50]],
        }
    }

    async init(): Promise<{ status: string }> {
        return new Promise(async (resolve, reject) => {
            try {
                this.ps = ConfigService.getServiceByName('PERSISTSERVICE') as PersistenceService;
                for (const stock of STOCKCODES) {
                    for (const type of ['FUTURES', 'OPTIONS']) {
                        this.expiries[stock][type] = await this.loadExpiries(stock, type);
                    }
                }
                resolve({ status: 'success' });
            } catch (e) {
                reject(e);
            }
        });
    }

    private async loadExpiries(stockCode: string, type: string) {
        this.expiries[stockCode][type] = this.ps.getData(`EXPIRIES_${stockCode}_${type}'`) as string[];

        let dates: string[] | undefined;
        if (!this.expiries[stockCode][type] || this.expiries[stockCode][type].length < 2)
            dates = await this.fetchExpiries(stockCode, type) as string[]
        else if (Date.now() > (new Date(this.expiries[stockCode][type][0]).getTime() + 16 * 60 * 60 * 1000))
            dates?.shift();

        if (dates && dates.length > 0)
            this.persistExpiries(stockCode, type, dates);

        return this.expiries[stockCode][type];
    }

    private async persistExpiries(stockCode: string, type: string, dates: string[]) {
        this.expiries[stockCode][type] = dates;
        this.ps.setData(`EXPIRIES_${stockCode}_${type}`, dates);
    }

    private async fetchExpiries(stockCode: string, type: string): Promise<string[]> {
        const adapter = await KotakAdapter.getInstance() as any as KotakAdapter;
        if (adapter.isConnected) {
            const response = await adapter.get('expiries', {
                exchange: EXCHANGES[stockCode], underlying: stockCode,
                instrument_type: type === 'FUTURES' ? 'fut' : 'option'
            });
            if (response.ok)
                return (await response.json() as any)?.expiries;
            this.log(`Error fetching expiries for ${stockCode}: ${response.statusText}`);
        }
        return [];
    }

    async getExpiries(stockCode: string, type: string = 'OPTIONS') {
        if (this.expiries[stockCode] && this.expiries[stockCode][type]?.length >= 2)
            return this.expiries[stockCode][type];
        else
            return await this.loadExpiries(stockCode, type);
    }

    getUnderlying(stockCode: string): string {
        return stockCode === 'CRUDEOIL' ? stockCode + FUT_EXPIRIES[stockCode]['FIRST'] + 'FUT' : stockCode;
    }

    isMarketOpen(stockCode: string): { status: boolean, underlying: string } {
        const now = new Date();
        const day = now.getDay();
        const time = now.getHours() * 60 + now.getMinutes();

        const isHoliday = day === 0 || day === 6;
        const marketTimes = this.marketTimings[EXCHANGES[stockCode]];
        const underlying = this.getUnderlying(stockCode);

        if (!isHoliday && marketTimes) {
            const [start, end] = marketTimes;
            const startTime = start[0] * 60 + start[1];
            const endTime = end[0] * 60 + end[1];
            const status = time >= startTime && time < endTime;

            return { status: status, underlying: underlying };
        }
        return { status: false, underlying: underlying };
    }

    async tearDown(): Promise<any> {
        return true;
    }
}