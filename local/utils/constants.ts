import scrips_config from '../../../data/scrips_config.json' with { type: 'json' };
import services_config from '../../../data/services_config.json' with { type: 'json' };
import auth_config from '../../../../secure/auth_config.json' with { type: 'json' };

import type { Scrip } from './types.js';

export const STOCKCODES = ['NIFTY', 'CRUDEOIL'] as const;
export const GATEWAYS = ['KOTAK', 'ICICI', 'TPTAPP'] as const;

export const {
    OPT_EXPIRIES,
    FUT_EXPIRIES,
    OPT_CONFIG,
    EXCHANGES,
    STRIKE_SIZE,
    LOTSIZE,
    kotakscrips,
    filters,
    tp_filters
} = scrips_config;

export const {
    tp_services,
    algo_services
} = services_config;

export const {
    webclients,
    serverclients,
    modes,
    access,
    providers
} = auth_config;

export const toScrip = (symbol: string): Scrip => {
    const s = { symbol: symbol } as Scrip;
    const regex = /[0-9]/;
    const idx = symbol.search(regex);

    s.stockCode = idx === -1 ? symbol : symbol.slice(0, idx);
    s.exchange = ['NIFTY', 'INDVIX'].includes(symbol) ? 'nse_cm' : EXCHANGES[s.stockCode].toLowerCase();
    s.type = symbol.endsWith('FUT') ? 'FUT' : symbol.endsWith('PE') || symbol.endsWith('CE') ? 'OPT' : 'IDX';
    if (idx !== -1) {
        s.expiry = symbol.slice(idx, idx + 7);
        if (s.type === 'OPT') {
            s.strike = symbol.slice(idx + 7, -2);
            s.call = symbol.slice(-2) === 'CE';
        }
    }
    return s;
}

type TopLevelKeys = keyof typeof access;

// 2. The union of all nested Value objects:
// { id: number; scope: string }
type NestedRoleObject = (typeof access)[TopLevelKeys];

// 3. Keys of the nested objects: "id" | "scope"
//type NestedKeys = keyof NestedRoleObject;

// Helper to extract ALL keys across a union of different object shapes
type KeysOfUnion<T> = T extends T ? keyof T : never;

// Helper to extract ALL values across a union of different object shapes
type ValuesOfUnion<T> = T extends T ? T[keyof T] : never;

export type TRequestKey = KeysOfUnion<NestedRoleObject>;
export type TRequestValues = ValuesOfUnion<NestedRoleObject>;
