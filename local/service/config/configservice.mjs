/*
import { ConfigParent } from './configparent.js';
import { tp_services, modes, providers } from '../../utils/constants.js';

export class ConfigService extends ConfigParent {

    static className = 'CONFIGSERVICE';
    static services = tp_services;
    static modes = modes;
    static providers = providers;

    constructor() {
        super('CONFIGSERVICE');
    }

    static async initializeAll() {
        const services = Object.entries(ConfigService.services);
        const active = [];
        for (const [k, v] of services) {
            if (v.init === 'Y') {
                const module = await import(v.filepath);
                ConfigService.services[k].ref = new module[v.classdef](k);
                active.push(k);
            }
        }
        return await this.doInit(active);
    }

    static async doInit(list) {
        try {
            const statuses = await Promise.all(list.map((name) => {
                const service = ConfigService.services[name].ref;
                return service.init()
                    .then((response) => {
                        ConfigService.log('init message ' + name + ' ' + response?.status);
                        return true;
                    })
                    .catch((error) => {
                        ConfigService.error('init async error ' + name + ' ' + error.message);
                        return false;
                    });
            }));
            return statuses;
        } catch (exception) {
            ConfigService.error('init sync error ' + exception.message);
        }
        return;
    }

    static getServiceByName(name) {
        return ConfigService.services[name]?.ref;
    }

    static getKeyByFeature(name, feature) {
        const entry = Object.entries(ConfigService.providers[feature]).find(([k, v]) => {
            return v === name;
        });

        if (entry !== undefined)
            return entry[0];
    }

    static getActiveServiceByMode(feature, mode) {
        const v = ConfigService.modes[mode];
        const provider_key = v[feature];
        const provider_name = ConfigService.providers[feature][provider_key];
        if (ConfigService.services[provider_name]?.init === 'Y')
            return ConfigService.services[provider_name].ref;
    }

    static getAdminService(mode, feature) {
        const v = ConfigService.modes[mode];
        const provider_keys = v['admin'];
        const provider_name = ConfigService.providers['admin'][feature];
        if (ConfigService.services[provider_name]?.init === 'Y' && provider_keys.includes(feature))
            return ConfigService.services[provider_name].ref;
    }

    static getProfile(mode) {
        return ConfigService.modes[mode];
    }

    static getFeatureMode(mode, feature) {
        return ConfigService.modes[mode][feature];
    }

    static getPartnerFeatureServices(servicename, feature, partnerfeature) {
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

    static getModesForService(name, feature) {
        const providerkey = ConfigService.getKeyByFeature(name, feature);
        const partner_keys = [];
        const fModes = Object.entries(ConfigService.modes).filter(([k, v]) => {
            if (v[feature] === providerkey) {
                partner_keys.push(k);
                return true;
            }
            return false;
        });

        return partner_keys;
    }

    static getParentModes(feature, feature_modes) {
        return Object.entries(ConfigService.modes).flatMap(([k, v]) => {

            const match = Object.entries(v).filter(([f, service_key]) => {
                return feature === f
                    && feature_modes.includes(service_key);
            });

            return match.length > 0 ? [k] : [];
        });
    }
}*/