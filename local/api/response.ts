import { ConfigService } from "../service/config/configservice.mjs";
import { InfraService } from "../../common/service.js";
import { UserService, type mode, type providerkey } from "../service/auth/usergroup.js";

export class ResponseManager extends InfraService {
    usermanager?: UserService

    constructor(name: string) {
        super(name)
    }

    async init(): Promise<any> {
        this.usermanager = ConfigService.getServiceByName('USERGROUPS')
    }

    groupEmit(providerkey: providerkey, msg: any): void {
        const sockets = this.usermanager?.getGroupForProvider(providerkey) as any[];
        for (const socket of sockets) {
            socket.emit(msg.type, msg)
        }
    }

    async tearDown(): Promise<any> {
        return true;
    }

}