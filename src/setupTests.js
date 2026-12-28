import "@testing-library/jest-dom";
import { webcrypto } from "crypto";
import { TextDecoder, TextEncoder } from "util";

// Every browser has these, but the simulated one that Jest uses doesn't
if (!global.crypto) global.crypto = webcrypto;
Object.assign(global, { TextDecoder, TextEncoder });
