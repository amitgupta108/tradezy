import { Generic } from "../../common/generic.js";
import { ConfigService } from "../service/config/configservice.js";
import { Configurations } from "../service/config/configurations.js";
import type { Profile } from "../utils/types.js";

export class DataApi extends Generic {

    constructor() {
        super('DATAAPI');
    }

    async getExpiries(options: any) {
        const config = ConfigService.getServiceByName('CONFIGURATIONS') as Configurations;
        return config.getExpiries(options?.stockCode, options?.type);
    }

    async getHistory(symbol: string, startTime: number, endTime: number) {
        const klv = ConfigService.getServiceByName('KOTAKLIVEVIEW') as any;
        return await klv.history(symbol, new Date(startTime).toISOString().split('T')[0], new Date(endTime).toISOString().split('T')[0]);
    }

    async getScrips(filters: any) {
        const scripstore = ConfigService.getServiceByName('SCRIPSTORE') as any;
        return scripstore.getScrips(filters);
    }

    async getValues(provider: string) {
        const authservice = ConfigService.getServiceByName('AUTHSERVICE') as any;
        return authservice.authData(provider);
    }
}

export class UserDataApi extends Generic {
    constructor() {
        super('USERDATAAPI');
    }

    subscribe(profile: Profile, symbols: string[]) {
        const viewprovider = ConfigService.getActiveServiceByMode('view', profile.mode);
        viewprovider.subsAction(symbols, 'subs');
    }

    unsubscribe(profile: Profile, symbols: string[]) {
        const viewprovider = ConfigService.getActiveServiceByMode('view', profile.mode);
        viewprovider.subsAction(symbols, 'unsub');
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