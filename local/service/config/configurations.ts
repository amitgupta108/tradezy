import { ConfigService } from "./configservice.mjs";
import type { IExpiries, TExpiriesSet } from '../../utils/types.js';
import { EXCHANGES, STOCKCODES } from "../../utils/constants.js";
import { KotakAdapter } from "../../broker/clients/KotakAdapter.js";
import { UserService } from "../../../common/service.js";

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
        return await new Promise(async (resolve, reject) => {
            try {
                this.ps = ConfigService.getServiceByName('PERSISTSERVICE');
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
            dates = await this.fetchExpiries(stockCode, type)
        else if (Date.now() > (new Date(this.expiries[stockCode][type][0]).getTime() + 16 * 60 * 60 * 1000))
            dates?.shift();

        if (dates !== undefined)
            this.persistExpiries(stockCode, type, dates);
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

    getExpiries(stockCode: string, type: string | undefined): string[] | IExpiries {
        if (type !== undefined)
            return this.expiries[stockCode][type] as string[];
        else
            return this.expiries[stockCode] as any;
    }

    isMarketOpen(exchange: string): boolean {
        const now = new Date();
        const day = now.getDay();
        const time = now.getHours() * 60 + now.getMinutes();

        const isHoliday = day === 0 || day === 6;
        const marketTimes = this.marketTimings[exchange];

        if (isHoliday || !marketTimes) return false;
        return marketTimes.some(range => {
            const [start, end] = range;
            const startTime = start[0] * 60 + start[1];
            const endTime = end[0] * 60 + end[1];
            return time >= startTime && time < endTime;
        });
    }
    async tearDown(): Promise<any> {
        return true;
    }
}