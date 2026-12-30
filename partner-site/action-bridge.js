import { ActionRegistry } from "./runtime/actions.js";
import { serveBridge } from "./runtime/bridge.js";
import { CALLERS, registerActions } from "./shared-actions.js";

const actions = new ActionRegistry();
registerActions(actions);
serveBridge({ actions, callers: CALLERS });
