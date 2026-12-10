import { SystemService } from "../../../common/service.js";
import { modes, providers } from "../../utils/constants.js";
import type { Profile, TFeature, TMode, TProviderKey, } from "../../utils/types.js";

export class UserService extends SystemService {

    groups = new Map<TProviderKey, Profile[]>();
    providers: typeof providers;
    modes: typeof modes;

    constructor(name: string) {
        super(name);
        this.providers = providers;
        this.modes = modes;
    }

    async init(): Promise<any> {
        for (const [feat, providerlist] of Object.entries(this.providers)) {
            if (feat === 'admin') continue;
            for (const [key] of Object.entries(providerlist)) {
                this.groups.set(key as TProviderKey, []);
            }
        }
        return true;
    }

    add(profile: Profile) {
        const providerkey = this.getFeatureProvider(profile.mode, 'view' as TFeature) as TProviderKey;
        this.groups.get(providerkey)?.push(profile);

        return this.modes[profile.mode];
    }

    remove(profile: Profile) {
        const providerkey = this.getFeatureProvider(profile.mode, 'view' as TFeature) as TProviderKey;
        const profiles = this.groups.get(providerkey);
        profiles?.splice(profiles.findIndex((p: Profile) => p.appid === profile.appid), 1);
    }

    getFeatureProvider(mode: TMode, feature: TFeature): TProviderKey | undefined {
        return this.modes[mode][feature] as TProviderKey;
    }

    getGroupForProvider(providerkey: TProviderKey): Profile[] {
        return this.groups.get(providerkey) || [];
    }

    async tearDown(): Promise<any> {

    }
}