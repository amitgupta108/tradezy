import { Generic } from "../../common/generic.js";
import type { KotakMarketDataLive } from "../broker/kotak/m_kotak_live.js";
import type { ICICIMarketData } from "../broker/r_icici/m_icici.js";
import type { AuthService } from "../service/auth/authservice.js";
import { ConfigService } from "../service/config/configservice.js";
import { Configurations } from "../service/config/configurations.js";
import type { ScripStore } from "../service/scripstore.js";
import type { Profile, TFeature } from "../utils/types.js";

export class DataApi extends Generic {

    constructor() {
        super('DATAAPI');
    }

    getExpiries(options: any): string[] {
        const config = ConfigService.getServiceByName('CONFIGURATIONS') as Configurations;
        return config.getExpiries(options?.stockCode, options?.type);
    }

    async getHistory(symbol: string, startTime: number, endTime: number) {
        const klv = ConfigService.getServiceByName('KOTAKLIVEVIEW') as KotakMarketDataLive;
        return await klv.history(symbol, new Date(startTime).toISOString().split('T')[0], new Date(endTime).toISOString().split('T')[0]);
    }

    async getHistoricalData(symbol: string, startTime: number, endTime: number) {
        const iciciMarketData = ConfigService.getServiceByName('ICICIMARKETDATA') as ICICIMarketData;
        return await iciciMarketData.historyLocal(symbol, startTime, endTime);
    }

    async getScrips(filters: any) {
        const scripstore = ConfigService.getServiceByName('SCRIPSTORE') as ScripStore;
        return scripstore.getScrips(filters);
    }

    async getValues(provider: string) {
        const authservice = ConfigService.getServiceByName('AUTHSERVICE') as AuthService;
        return authservice.authData(provider);
    }
}

export class UserDataApi extends Generic {
    constructor() {
        super('USERDATAAPI');
    }

    session(profile: Profile, startTime: number, speed: number) {
        const replayprovider = ConfigService.getActiveServiceByMode('replay', profile.mode);
        replayprovider.setupSession(profile.appid, startTime, speed);
    }

    subscribe(profile: Profile, symbols: string[]) {
        const feature = profile.mode === 'REPLAY' ? 'replay' : 'view' as TFeature;
        const viewprovider = ConfigService.getActiveServiceByMode(feature, profile.mode);
        viewprovider.subsAction(profile.appid, symbols, 'subs', false);
    }

    unsubscribe(profile: Profile, symbols: string[]) {
        const feature = profile.mode === 'REPLAY' ? 'replay' : 'view' as TFeature;
        const viewprovider = ConfigService.getActiveServiceByMode(feature, profile.mode);
        viewprovider.subsAction(profile.appid, symbols, 'unsub');
    }
}

/*
    async getHistoryTest(request: any) {
        const klv = ConfigService.getServiceByName('KOTAKLIVEVIEW') as any;

        const responses = await Promise.all(
            request.symbols.map(async (symbol, i) => {
                const start = Date.now();
                const res = await klv.history(symbol, new Date(request.startTime).toISOString().split('T')[0], new Date(request.endTime).toISOString().split('T')[0]);
                const body = await res.text();
                console.log(`Call ${i + 1}:`, {
                    status: res.status,
                    timeMs: Date.now() - start,
                    headers: Object.fromEntries(res.headers.entries()),
                    bodyPreview: body.slice(0, 100)
                });
                return body;
            })
        );
    }

    */