import { Schema, Field, Int32, Float64, TimestampSecond, RecordBatch, Struct, makeData, } from 'apache-arrow';
import { UserService } from "../../../common/service.js";

const QuoteSchema = new Schema([
    new Field('token', new Int32(), false),
    new Field('ltt', new TimestampSecond(), false),
    new Field('ltp', new Float64(), false),
]);

export class QuoteStore extends UserService {
    constructor(name: string) {
        super(name);
    }

    async init() {
        return Promise.resolve(true);
    }

    async tearDown() {
        return Promise.resolve(true);
    }
}