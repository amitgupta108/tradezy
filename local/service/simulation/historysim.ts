import { UserService } from "../../../common/service.js";
import { NetworkProxy } from "../../utils/networkproxy.js";
import { UserQuotes } from "./userquotes.js";

export interface MessageObject {
    appid: string;
    symbols?: string[];
    simStartTime?: number;
    speed?: number;
    action?: string;
}

export class HistorySimulator extends UserService {

    qStore: Map<string, WeakRef<UserQuotes>> = new Map();
    clients: Map<string, NetworkProxy> = new Map();

    constructor(name: string) {
        super(name);
    }

    async init(): Promise<{ status: string }> {
        this.initialized = true;
        return { status: 'success' };
    }

    connect(proxy: NetworkProxy): boolean {
        proxy.responder = this.name;
        proxy.readyState = 1;
        this.clients.set(proxy.requestor, proxy);

        proxy.send('open', true);
        proxy.addListener('session', (msg: MessageObject) => {
            this.setup(proxy, msg)
        });

        proxy.addListener('exit', (msg: MessageObject) => {
            this.exit(msg.appid!);
        });
        return true;
    }

    setup(client: NetworkProxy, startMsg: MessageObject): void {
        this.qStore.delete(startMsg.appid);  //delete any past unclear session

        const userdata = new UserQuotes(startMsg.appid, client);
        userdata.init(startMsg.simStartTime!);
        this.qStore.set(startMsg.appid, new WeakRef(userdata));
    }

    exit(appid: string): void {
        this.qStore.delete(appid);
        this.log('Drop user ' + appid);
    }

    async tearDown(): Promise<boolean> {
        this.qStore.clear();
        this.clients.clear();
        this.initialized = false;
        return true;
    }
}