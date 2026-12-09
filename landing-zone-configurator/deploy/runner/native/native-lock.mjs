// Copied beside the reviewed standalone helper in a corrected retained profile.
import { prepareNativeProviderLock } from "./native-runtime.mjs";
if (process.argv.length !== 4) throw Error("Native lock context required");
await prepareNativeProviderLock(process.argv[2], process.argv[3]);
