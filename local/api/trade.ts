import { Generic } from "../../common/generic.js";
import type { BrokerTradeServiceImpl } from "../broker/common/t_broker_interface.js";
import { ConfigService } from "../service/config/configservice.js";
import type { Profile, Order } from "../utils/types.js";

export class TradeApi extends Generic {
    constructor() {
        super('TRADEAPI');
    }

    async order(profile: Profile, order: any) {
        const tradeservice = ConfigService.getActiveServiceByMode('trade', profile.mode) as BrokerTradeServiceImpl;
        return tradeservice.order(profile.appid, order as Order);
    }

    async positions(profile: Profile, stockCode: string, cf: boolean = false) {
        const tradeservice = ConfigService.getActiveServiceByMode('trade', profile.mode) as BrokerTradeServiceImpl;
        return tradeservice.positions(profile.appid, stockCode, cf);
    }

    async orderbook(profile: Profile, stockCode: string, cached: boolean = false) {
        const tradeservice = ConfigService.getActiveServiceByMode('trade', profile.mode) as BrokerTradeServiceImpl;
        return tradeservice.orderbook(profile.appid, stockCode, cached);
    }

    async cancelOrder(profile: Profile, orderid: string) {
        const tradeservice = ConfigService.getActiveServiceByMode('trade', profile.mode);
        return tradeservice.cancelOrder(orderid);
    }
}