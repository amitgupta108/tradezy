import { EventEmitter } from "node:events";
import { UserService } from "../../../common/service.js";
import { KotakHSISocket } from "../../broker/clients/hsisocket.js";
import { KMDClient } from "../../broker/clients/kmdsocket.js";
import type { Order, Quote } from "../../utils/types.js";
import { ConfigService } from "../config/configservice.js";
import type { BrokerTradeServiceImpl } from "../../broker/common/t_broker_interface.js";
import type { EventService } from "../system/eventservice.js";

export class AlgoInterface extends UserService {
    es?: EventService;
    tradeservice?: BrokerTradeServiceImpl;
    ordersgateway?: KotakHSISocket;
    quotesgateway?: KMDClient;
    eventer?: EventEmitter = new EventEmitter();

    constructor(name: string) {
        super(name);
    }

    async init() {
        this.tradeservice = ConfigService.getServiceByName('TPTRADESIMULATOR') as BrokerTradeServiceImpl;
        this.es = ConfigService.getServiceByName('EVENTSERVICE') as EventService;
        this.es.addListener('tp_order', (order: Order, notifier: string) => {
            this.eventer?.emit('order', order, notifier);
        });
        /*
        this.ordersgateway = await KotakHSISocket.getInstance() as unknown as KotakHSISocket;
        this.ordersgateway.addListener('order', (order: any, notifier: string) => {
            this.eventer!.emit('order', order, notifier);
        });
        */
        this.quotesgateway = await KMDClient.getInstance() as unknown as KMDClient;
        this.quotesgateway.addListener('OPT', (quote: Quote) => {
            this.eventer!.emit('OPT', quote);
        });
        this.quotesgateway.addListener('IDX', (quote: Quote) => {
        });
        this.quotesgateway.addListener('FUT', (quote: Quote) => {
        });

        this.setupListeners();
    }

    setupListeners() {
        this.eventer?.addListener("new_order", (order: Order) => {
            this.tradeservice?.order(order.sub!.appid!, order);
        })
    }

    async tearDown(): Promise<boolean> {
        return true;
    }
}