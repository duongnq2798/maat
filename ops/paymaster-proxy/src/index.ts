import { handle, type Env } from "./handler.js";

/**
 * The Worker's entry module. workerd accepts only handlers and classes as its exports, so the logic lives in
 * handler.ts and this file exports the fetch handler and the Durable Object class, nothing else.
 */
export { DayCounter } from "./caps.js";

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handle(request, env, { now: () => Date.now(), fetch: (input, init) => fetch(input, init) });
  },
};
