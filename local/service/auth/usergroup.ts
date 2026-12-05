import { SystemService } from "../../../common/service.js";
import { providers, modes } from '../../utils/constants.js';

export type feature = 'view' | 'trade' | 'admin';
export type Providers = typeof providers;
export type providerkey = { [F in feature]: keyof Providers[F] }[feature];
export type Modes = typeof modes;
export type mode = keyof Modes;
export type FeatureModes = { [K in feature]: providerkey | providerkey[] }

export class UserService extends SystemService {

    groups = new Map<providerkey, any[]>();
    providers: Providers;

    constructor(name: string) {
        super(name);
        this.providers = providers;
    }

    async init(): Promise<any> {
        for (const [feat, providerlist] of Object.entries(this.providers)) {
            if (feat === 'admin') continue;
            for (const [key] of Object.entries(providerlist)) {
                this.groups.set(key as providerkey, []);
            }
        }
        return true;
    }

    add(profile: any): FeatureModes {
        const providerkey = this.getFeatureProvider(profile.mode, 'view' as feature) as providerkey;
        this.groups.get(providerkey)?.push(profile);

        return modes[profile.mode] as FeatureModes;
    }

    remove(profile: any) {
        const providerkey = this.getFeatureProvider(profile.mode, 'view' as feature) as providerkey;
        const profiles = this.groups.get(providerkey);
        profiles?.splice(profiles.findIndex((p: any) => p.appid === profile.appid), 1);
    }

    getFeatureProvider(mode: mode, feature: feature): providerkey | undefined {
        return modes[mode][feature] as providerkey;
    }

    getGroupForProvider(providerkey: providerkey): string[] {
        return this.groups.get(providerkey) || [];
    }

    async tearDown(): Promise<any> {

    }
}