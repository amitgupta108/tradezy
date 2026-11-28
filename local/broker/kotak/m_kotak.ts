import { KotakMarketDataLive } from "./m_kotak_live.mjs";
import { KotakAdapter } from "../clients/KotakAdapter.js";

export class KotakMarketDataExtn extends KotakMarketDataLive {

    constructor(name: string) {
        super(name);
    }

    declare scrips: any;

    async quotes(symbols: string[]): Promise<number[] | undefined> {
        let urlstring = '';
        for (const s of symbols) {
            const scrip = this.scrips.findScripByRefKey(s);
            urlstring += scrip.exchange + '|' + scrip.token + '/';
        }
        const adapter = await KotakAdapter.getInstance() as any as KotakAdapter;
        const response = await adapter.get('quotes', undefined, urlstring + 'ltp');
        if (response.ok) {
            const qs = await response.json();
            return qs;
        }
    }
}