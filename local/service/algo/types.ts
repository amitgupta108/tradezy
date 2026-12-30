export const STRATEGYTYPES = {
    ORDER: 'ORDER',
    QUOTE: 'QUOTE',
    TIME: 'TIME'
} as const;
export type TStrategyType = typeof STRATEGYTYPES[keyof typeof STRATEGYTYPES];

export const STRATEGYNAMES = {
    SLONLY: 'SLONLY',
    INSTANTSL: 'INSTANTSL',
    OVERNIGHT: 'OVERNIGHT',
    SCALEDSLTP: 'SCALEDSLTP'
} as const;
export type TStrategyName = typeof STRATEGYNAMES[keyof typeof STRATEGYNAMES];

export const STRATEGYSTATES = {
    NEW: 'NEW',
    INIT: 'INITIALIZED',
    DEPLOYED: 'DEPLOYED',
    PAUSED: 'PAUSED',
    COMPLETED: 'COMPLETED',
    ERRORED: 'ERRORED'
} as const;
export type TStrategyState = typeof STRATEGYSTATES[keyof typeof STRATEGYSTATES];

export const EVALUNITS = {
    POINTS: 'POINTS',
    PERCENT: 'PERCENT'
} as const;
export type TEvalUnit = typeof EVALUNITS[keyof typeof EVALUNITS];

export const ACTIONS = {
    BUY_MKT: 'BUY_MKT',
    SELL_MKT: 'SELL_MKT',
    BUY_LMT: 'BUY_LMT',
    SELL_LMT: 'SELL_LMT',
    SQUAREOFF: 'SQUAREOFF',
    ADD: 'ADD',
    SQOFALL: 'SQOFALL',
    REDUCE: 'REDUCE'
} as const;
export type TAction = typeof ACTIONS[keyof typeof ACTIONS];

export type TTickSize = number;
export type TFrequency = number;

export interface StrategyMetadata {
    instanceid: string,
    type: TStrategyType,
    name: TStrategyName,
    state: TStrategyState,
    deploy_t?: number,
    finish_t?: number
}

export interface StrategyParams {
    scaling: number,
    trailing: number,
    unit: TEvalUnit,
    action: TAction,
    value: number
}