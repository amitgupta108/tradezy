import { ConfigService } from "../service/config/configservice.js";
import { InfraService } from "../../common/service.js";
import { UserService } from "../service/auth/usergroup.js"
import { type TProviderKey } from "../utils/types.js";
import type { Profile } from "../utils/types.js";

export class ResponseManager extends InfraService {
    usermanager?: UserService

    constructor(name: string) {
        super(name)
    }

    async init(): Promise<any> {
        this.usermanager = ConfigService.getServiceByName('USERSERVICE') as UserService;
        return true;
    }

    groupEmit(providerkey: TProviderKey, msg: any): void {
        const profiles = this.usermanager?.getGroupForProvider(providerkey) as Profile[];
        for (const profile of profiles) {
            profile.socket.emit(msg.type, msg)
        }
    }

    async tearDown(): Promise<any> {
        return true;
    }

}