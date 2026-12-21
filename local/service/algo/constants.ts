import { ACTIONS, EVALUNITS } from "./types.js";
import type { StrategyParams } from "./types.js";

export const SLONLY_DEFAULT_PARAMS = {
    unit: EVALUNITS.POINTS,
    action: ACTIONS.SQUAREOFF,
    value: 3
} as StrategyParams;