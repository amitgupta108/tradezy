import { SystemService } from "../../../common/service.js";
import { providers, modes } from '../../utils/constants.js';
import type { Profile } from "../../utils/types.js";

export type feature = 'view' | 'trade' | 'admin';
export type Providers = typeof providers;
export type ProviderKey = { [F in feature]: keyof Providers[F] }[feature];
export type modes = typeof modes;
export type mode = keyof modes;
export type featureModes = { [K in feature]: ProviderKey | ProviderKey[] }

export class UserService extends SystemService {

    groups = new Map<ProviderKey, Profile[]>();
    providers: Providers;

    constructor(name: string) {
        super(name);
        this.providers = providers;
    }

    async init(): Promise<any> {
        for (const [feat, providerlist] of Object.entries(this.providers)) {
            if (feat === 'admin') continue;
            for (const [key] of Object.entries(providerlist)) {
                this.groups.set(key as ProviderKey, []);
            }
        }
        return true;
    }

    add(profile: Profile): featureModes {
        const providerkey = this.getFeatureProvider(profile.mode, 'view' as feature) as ProviderKey;
        this.groups.get(providerkey)?.push(profile);

        return modes[profile.mode] as featureModes;
    }

    remove(profile: Profile) {
        const providerkey = this.getFeatureProvider(profile.mode, 'view' as feature) as ProviderKey;
        const profiles = this.groups.get(providerkey);
        profiles?.splice(profiles.findIndex((p: Profile) => p.appid === profile.appid), 1);
    }

    getFeatureProvider(mode: mode, feature: feature): ProviderKey | undefined {
        return modes[mode][feature] as ProviderKey;
    }

    getGroupForProvider(providerkey: ProviderKey): Profile[] {
        return this.groups.get(providerkey) || [];
    }

    async tearDown(): Promise<any> {

    }
}