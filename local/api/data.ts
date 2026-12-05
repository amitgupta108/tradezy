import { Generic } from "../../common/generic.js";
import { ConfigService } from "../service/config/configservice.mjs";
import { Configurations } from "../service/config/configurations.js";

export class DataApi extends Generic {

    constructor() {
        super('DATAAPI');
    }

    async getExpiries(options: any) {
        const config = ConfigService.getServiceByName('CONFIGURATIONS') as Configurations;
        return config.getExpiries(options?.stockCode, options?.type);
    }

    async getHistory(symbol: string, startTime: number, endTime: number) {
        const kotakLiveView = ConfigService.getServiceByName('KOTAKLIVEVIEW') as any;
        return kotakLiveView.history(symbol, new Date(startTime).toISOString().split('T')[0], new Date(endTime).toISOString().split('T')[0]);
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

    subscribe(profile: any, symbols: string[]) {
        const provider = ConfigService.getActiveServiceByMode('view', profile.mode);

        provider.subscribe(profile.appid, symbols, 'subs');
    }

    unsubscribe(profile: any, symbols: string[]) {
        const provider = ConfigService.getActiveServiceByMode('view', profile.mode);

        provider.subscribe(profile.appid, symbols, 'unsub');
    }
}