import { SystemService } from "../../../common/service.js";

export abstract class ConfigParent extends SystemService {

    constructor(name: string) {
        super(name);
    }
}