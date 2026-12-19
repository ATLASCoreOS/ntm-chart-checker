// Lets Node's test runner load the app's ES modules, which are written for the
// Next.js bundler (no file extensions, no "type": "module").
import { register } from "node:module";
register("./hooks.mjs", import.meta.url);
