import { ACTIONS, EVALUNITS } from "./types.js";
import type { StrategyParams } from "./types.js";

export const DEFAULT_PARAMS = {
    SLONLY: {
        unit: EVALUNITS.POINTS,
        action: ACTIONS.SQUAREOFF,
        value: 3
    } as StrategyParams,
    SCALEDSLTP: {
        scaling: 1,
        trailing: 1,
        unit: EVALUNITS.POINTS,
        action: ACTIONS.SQUAREOFF,
        value: 1.5
    } as StrategyParams
};