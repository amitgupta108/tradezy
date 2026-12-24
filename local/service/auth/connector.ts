import { Generic } from '../../../common/generic.js'
import { ConfigService } from '../config/configservice.js';
import { getPassword, setPassword } from 'cross-keychain';
import type { AuthData } from '../../utils/types.js';
import { GATEWAYS } from '../../utils/constants.js';
import type { EventService } from '../system/eventservice.js';
import type { PersistenceService } from '../system/persistence.js';

export class Connector extends Generic {
    static authdatatemplate = ['provider', 'date', 'feedUrl', 'baseUrl', 'sid', 'token'];
    provider: typeof GATEWAYS[number];
    authdata?: AuthData;
    initialized: boolean = false;
    load_on_start: boolean = true;
    es: EventService;

    constructor(provider: typeof GATEWAYS[number], load_on_start: boolean = true) {
        super(`${provider}-connector`);
        this.provider = provider;
        this.es = ConfigService.getServiceByName('EVENTSERVICE');
        this.load_on_start = load_on_start;
    }

    async loadAuthdata(notify: boolean = true): Promise<boolean> {
        const l_authdata = await Connector.authkeys(this.provider, undefined);
        if (l_authdata?.date === new Date().toDateString()) {
            this.authdata = l_authdata;
            this.initialized = true;
            if (notify)
                this.es.emit(`${this.provider}_auth`, this.authdata);
        }
        return this.initialized;
    }

    async saveAndNotify(authdata: AuthData): Promise<{ status: string, reason?: string }> {
        if (authdata?.date === new Date().toDateString()) {
            this.authdata = authdata;
            this.es.emit(`${this.provider}_auth`, this.authdata);
            await Connector.authkeys(authdata.provider, this.authdata);

            return { status: 'success' };
        }
        return { status: 'error', reason: 'authdata is not valid ' + authdata.toString() }
    }

    static async authkeys(id: string, cred?: any) {
        if (process.env.KEYCHAIN === 'Y')
            return await Connector.keyring(id, cred);
        else
            return await Connector.lmdb(id, cred);
    }

    static async lmdb(provider: string, cred: any) {
        const ps = ConfigService.getServiceByName('PERSISTSERVICE') as PersistenceService;
        if (cred === undefined)
            cred = ps.getString(`authkeys_${provider}`);
        else
            await ps.setString(`authkeys_${provider}`, cred);

        return cred;
    }

    static async keyring(provider: string, cred: any) {
        const entries = cred ? Array.from(Object.entries(cred)) : Connector.authdatatemplate.map((k) => [k, undefined]) as [string, string | undefined][];
        if (cred === undefined)
            cred = {};

        for (const [k, v] of entries) {
            if (v === undefined)
                cred[k as any] = await getPassword(provider, k as any);
            else
                await setPassword(provider, k as any, v as any);
        }
        return cred as AuthData;
    }

    async remoteFetch(provider: typeof GATEWAYS[number]) {
        const commonutils = ConfigService.getServiceByName('COMMONSERVICE');
        const l_authdata = await commonutils.tpValues(provider);
        return await this.saveAndNotify(l_authdata);
    }
}

export class ICICIConnector extends Connector {
    constructor(provider: typeof GATEWAYS[number], load_on_start: boolean = true) {
        super(provider, load_on_start);
    }

    async authenticate(authcode: string) {
        return await this.saveAndNotify({
            sid: authcode, provider: this.provider,
            date: new Date().toDateString()
        });
    }
}

export class KotakConnector extends Connector {
    constructor(provider: typeof GATEWAYS[number], load_on_start: boolean = true) {
        super(provider, load_on_start);
    }

    async authenticate(authcode: string): Promise<{ status: string, reason?: string }> {
        const lr = await this.apiLogin(authcode);
        if (!lr.ok)
            return { status: 'error', reason: 'login api call not completed ' + lr.statusText };

        const lr_result = (await lr.json()).data;
        const response = await this.apiValidate(lr_result.sid, lr_result.token);
        if (!response.ok)
            return { status: 'error', reason: 'kotak validate failed ' + response.statusText };

        const { baseUrl, feedUrl, sid, token, ...result } = (await response.json()).data;
        const l_authdata = { baseUrl, feedUrl, sid, token, provider: this.provider, date: new Date().toDateString() };
        return await this.saveAndNotify(l_authdata);
    }

    apiLogin(num: string) {
        const options = {
            method: "POST",
            headers: {
                "Authorization": process.env.kotak_apiKey,
                "neo-fin-key": 'neotradeapi',
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                mobileNumber: process.env.kotak_mobile,
                ucc: process.env.kotak_ucc,
                totp: num
            })
        };
        return fetch(process.env.kotak_loginURL!, options as RequestInit);
    }

    apiValidate(sid: string, token: string) {
        const options = {
            method: "POST",
            headers: {
                'Authorization': process.env.kotak_apiKey,
                'neo-fin-key': 'neotradeapi',
                'Content-Type': "application/json",
                'sid': sid,
                'Auth': token
            },
            body: JSON.stringify({
                mpin: process.env.kotak_mpin
            }),
        };
        return fetch(process.env.kotak_valURL!, options as RequestInit);
    }
}