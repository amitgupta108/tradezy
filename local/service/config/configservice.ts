import { ConfigParent } from './configparent.js';
import { modes, providers } from '../../utils/constants.js';
import { services } from '../../utils/types.js';
import type { TFeature, TMode, TProviderKey, TServiceKey, TServiceMeta } from '../../utils/types.js';

export class ConfigService extends ConfigParent {

    static className = 'CONFIGSERVICE';
    static services = services;
    static modes = modes;
    static providers = providers;

    constructor() {
        super('CONFIGSERVICE');
    }

    async init(): Promise<any> {
        return;
    }

    static async initializeAll() {
        const services = Object.entries(ConfigService.services);
        const active = [] as TServiceKey[];
        for (const [k, v] of services) {
            if (v.init === 'Y') {
                const module = await import(v.filepath);
                ConfigService.services[k].ref = new module[v.classdef](k);
                active.push(k as TServiceKey);
            }
        }
        return await this.doInit(active);
    }

    static async doInit(list: TServiceKey[]) {
        try {
            const statuses = await Promise.all(list.map((name) => {
                const service = (ConfigService.services[name] as any as TServiceMeta).ref;
                return service.init()
                    .then((response: any) => {
                        ConfigService.log('init message ' + name + ' ' + response?.status);
                        return true;
                    })
                    .catch((error: any) => {
                        ConfigService.error('init async error ' + name + ' ' + error.message);
                        return false;
                    });
            }));
            return statuses;
        } catch (exception: any) {
            ConfigService.error('init sync error ' + exception.message);
        }
        return;
    }

    static getServiceByName(name: TServiceKey) {
        return (ConfigService.services[name] as any as TServiceMeta).ref;
    }

    static getKeyByFeature(name: string, feature: TFeature): TProviderKey | undefined {
        const entry = Object.entries(ConfigService.providers[feature]).find(([k, v]) => {
            return v === name;
        });

        if (entry !== undefined)
            return entry[0] as TProviderKey;
    }

    static getActiveServiceByMode(feature: TFeature, mode: TMode) {
        const v = ConfigService.modes[mode];
        const provider_key = v[feature] as TProviderKey;
        const provider_name = ConfigService.providers[feature][provider_key] as string;
        if (ConfigService.services[provider_name]?.init === 'Y')
            return ConfigService.services[provider_name].ref;
    }

    static getAdminService(provider_key: TProviderKey) {
        const provider_name = ConfigService.providers['admin'][provider_key] as string;
        if (ConfigService.services[provider_name]?.init === 'Y')
            return ConfigService.services[provider_name].ref;
    }

    static getProfile(mode: TMode) {
        return ConfigService.modes[mode];
    }

    static getFeatureMode(mode: TMode, feature: TFeature) {
        return ConfigService.modes[mode][feature] as TProviderKey;
    }

    static getPartnerFeatureServices(servicename: string, feature: TFeature, partnerfeature: TFeature) {
        const providerkey = ConfigService.getKeyByFeature(servicename, feature);

        return Object.entries(ConfigService.modes).map(([k, v]) => {
            if (v[feature] === providerkey)
                return v[partnerfeature];
        }).filter(x => x !== undefined)
            .map(p => {
                const service_name = ConfigService.providers[partnerfeature][p];
                return [p, ConfigService.getServiceByName(service_name)];
            });
    }

    static getModesForService(name: string, feature: TFeature) {
        const providerkey = ConfigService.getKeyByFeature(name, feature) as TProviderKey;
        const partner_keys = [] as TMode[];
        const fModes = Object.entries(ConfigService.modes).filter(([k, v]) => {
            if (v[feature] === providerkey) {
                partner_keys.push(k as TMode);
                return true;
            }
            return false;
        });

        return partner_keys;
    }

    async tearDown(): Promise<any> {

    }
}