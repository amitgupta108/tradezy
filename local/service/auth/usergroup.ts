import { SystemService } from "../../../common/service.js";
import { modes, providers } from "../../utils/constants.js";
import type { Profile, TFeature, TMode, TProviderKey, } from "../../utils/types.js";

export class UserService extends SystemService {

    groups = new Map<TProviderKey, Profile[]>();
    providers: typeof providers;
    modes: typeof modes;
    cache: { [appid: string]: Profile } = {};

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

    userProfile(appid: string): Profile | undefined {
        let profile = this.cache[appid];
        if (profile) return profile;

        for (const [k, v] of this.groups) {
            profile = v.find((p: Profile) => p.appid === appid) as Profile;
            if (profile) {
                this.cache[appid] = profile;
                break;
            }
        }
        return this.cache[appid];
    }

    add(profile: Profile): TFeature[] {
        const mode_profiles = this.getModeProfile(profile.mode);
        for (const [, provkey] of mode_profiles) {
            this.groups.get(provkey)?.push(profile);
        }
        return mode_profiles.map(([feature]) => feature);
    }

    remove(profile: Profile): TFeature[] {
        const mode_profiles = this.getModeProfile(profile.mode);
        for (const [, provkey] of mode_profiles) {
            const profiles = this.groups.get(provkey);
            profiles?.splice(profiles.findIndex((p: Profile) => p.appid === profile.appid), 1);
        }

        return mode_profiles.map(([feature]) => feature);
    }

    captureDisconnection(profile: Profile) {

    }

    getReceipientProfiles(providerkey: TProviderKey, appid: string): Profile[] {
        const profiles = this.groups.get(providerkey) || [];
        const p = profiles.find((p: Profile) => p.appid === appid);
        return (p) ? [p] : profiles;
    }

    getFeatureProvider(mode: TMode, feature: TFeature): TProviderKey | undefined {
        return this.modes[mode][feature] as TProviderKey;
    }

    getModeProfile(mode: TMode): [TFeature, TProviderKey][] {
        return Object.entries(this.modes[mode]).filter(([v, k]) => {
            return !(v === undefined || v === '' || v?.length === 0);
        }) as [TFeature, TProviderKey][];
    }

    getGroupForProvider(providerkey: TProviderKey): Profile[] {
        return this.groups.get(providerkey) || [];
    }

    async tearDown(): Promise<any> {

    }
}