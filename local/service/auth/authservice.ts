import { SystemService } from '../../../common/service.js';
import { Connector, KotakConnector, ICICIConnector } from './connector.js';
import { ConfigService } from '../config/configservice.js';
import { webclients, serverclients, modes, access } from '../../utils/constants.js';
import type { EventService } from '../system/eventservice.js';
import type { TFeature, TMode } from '../../utils/types.js';

export class AuthService extends SystemService {
    eventservice?: EventService;
    connectors: {
        KOTAK: KotakConnector;
        ICICI: ICICIConnector;
    };
    webclients: any[];
    serverclients: any[];
    modes: any;
    access: any;

    constructor(name: string) {
        super(name);
        this.webclients = webclients;
        this.serverclients = serverclients;
        this.modes = modes;
        this.access = access;
        this.connectors = {
            KOTAK: new KotakConnector('KOTAK', true),
            ICICI: new ICICIConnector('ICICI', true)
        }
    }

    async init() {
        this.eventservice = ConfigService.getServiceByName('EVENTSERVICE') as EventService;
        this.eventservice.addListener('ext_auth', ({ provider, authcode }) => {
            this.authenticate(provider, authcode);
        });

        let status = '';
        const connectors = Object.values(this.connectors);
        for (const c of connectors) {
            if (c.load_on_start) {
                const s = await c.loadAuthdata(true);
                status += s + ' ';
            }
        };
        return { status: status };
    }

    async authenticate(provider: string, authcode: string) {
        if (['tp-icici-p', 'tp-kotak-p'].includes(authcode))
            return await this.connectors[provider].remoteFetch(provider);
        else
            return await this.connectors[provider].authenticate(authcode);
    }

    async authdata(provider: string) {
        return await Connector.authkeys(provider, undefined);
    }

    validate(appid: string, mode: string) {
        let profile = this.webclients.find((app: any) => {
            return app.appid === appid
                && app.mode === mode
        });
        if (profile !== undefined) {
            profile.type = 'APP';
            return profile;
        }

        profile = this.serverclients.find((server) => {
            return server.appid === appid
                && server.mode === mode
        });
        if (profile !== undefined) {
            profile.type = 'SERVER';
            return profile;
        }
    }

    getFeatureModeforApp(appid: string, feature: TFeature) {
        const mode = this.webclients.find((e: any) => e.appid === appid)?.mode;
        return this.modes[mode][feature];
    }

    checkAccess(eventName: string, mode: TMode) {
        const usertype = ConfigService.getProfile(mode);
        if (Object.hasOwn(usertype, 'view') && this.access['view'].includes(eventName))
            return true;

        if (Object.hasOwn(usertype, 'trade') && this.access['trade'].includes(eventName))
            return true;

        if (Object.hasOwn(usertype, 'admin') && this.access['admin'].includes(eventName))
            return true;

        return false;
    }

    async tearDown(): Promise<any> {
    }
}