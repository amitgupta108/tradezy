import type { TStrategyName, TStrategyState, TStrategyType } from '../service/algo/types.js';
import { STOCKCODES, tp_services, modes, providers } from '../utils/constants.js';

export const services = { ...tp_services } as const;
export type TServiceKey = keyof typeof services;
export type TServiceMeta = keyof (typeof services)[TServiceKey] & { ref?: any; };

export type TFeature = keyof typeof providers;
export type TMode = keyof typeof modes;
export type TProviderKey = { [F in TFeature]: keyof (typeof providers)[F] }[TFeature];

export interface Profile {
    appid: string;
    mode: TMode;
    socket?: any;
}

export interface AuthHeaders {
    'Authorization'?: string;
    'Content-Type'?: string;
    'Accept'?: string;
    'Sid'?: string;
    'Auth'?: string;
    'neo-fin-key'?: string;
}

export interface AuthData {
    provider: string;
    date: string;
    feedUrl?: string;
    baseUrl?: string;
    sid?: string;
    token?: string;
}

export interface Endpoints {
    order?: string;
    modify?: string;
    cancel?: string;
    orderbook?: string;
    positions?: string;
    history?: string;
    expiries?: URL;
    quotes?: URL;
}

export interface IExpiries {
    'FUTURES': string[];
    'OPTIONS': string[];
}

export type TExpiriesSet = {
    [k in (typeof STOCKCODES)[number]]?: IExpiries;
};

export interface Quote {
    symbol: string;
    type: scriptype;
    ltp: number;
    ltt: ISTSecond;
    bid?: any;
    ask?: any;
}

export type scriptype = 'FUT' | 'OPT' | 'IDX' | 'EQ';
export type provider = 'KOTAK' | 'ICICI' | 'TPAPP';
export type exchange = 'nse_cm' | 'nse_fo' | 'mcx_fo';

export interface Scrip {
    token?: string;
    symbol: string;
    exchange: exchange;
    stockCode: string;
    underlying?: string;
    tradingSymbol?: string;
    expiry?: string;
    strike?: string;
    call?: boolean;
    type?: scriptype;
    provider?: provider;
}

export type TScripSet = {
    [k in (typeof STOCKCODES)[number]]: Scrip;
};

export interface QuoteRequest {
    appid: string;
    symbol: string;
}

export type ORDERTYPE = 'LMT' | 'MKT' | 'SL-LMT' | 'SL-MKT' | 'INVALID';
export type PRODUCT = 'NRML' | 'MIS' | 'CNC';
export type ACTION = 'B' | 'S';
export type ORDERSTATE = 'NEW' | 'SUBMITTED' | 'FAILED' | 'AWAITED' | 'OPENED' | 'COMPLETED' | 'CANCELLED' | 'REJECTED';
export type ORDERMODE = 'LIVE' | 'SIM';
export type SOURCE = 'WEB' | 'API' | 'ALGO' | 'UNKNOWN';
export type ORDERACTION = 'CREATE' | 'MODIFY' | 'DELETE';
export type VIEWMODE = 'HISTORY' | 'REPLAY' | 'LIVE_5';


export type Order = {
    symbol: string;
    action: ACTION;
    quantity: number;
    ordertype: ORDERTYPE;
    state: ORDERSTATE;
    s_enabled?: boolean;
    sub?: {
        appid?: string;
        stockCode?: string;
        product?: PRODUCT;
        lmt_price?: number;
        trg_price?: number;
        isModify?: boolean;
        localid?: string;
        orderid?: string;
        submit_t?: number;
    },
    exec?: {
        filled_q?: number;
        pricedAt?: number;
        exec_t?: number;
    };
    strg?: StrategyData;
};

export interface StrategyData {
    source?: SOURCE;
    type?: TStrategyType;
    name?: TStrategyName;
    state?: TStrategyState;
    instance: string;
}

type unixms = number;
type unixsec = number;
export type ISTSecond = unixsec;
export type UTCSecond = unixsec;
export type ISTMilliSec = unixms;
export type UTCMilliSec = unixms;