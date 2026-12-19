/** @file Serve the bundled offline analytics worker without installing handlers in the page. */
import { roleReader, type RoleMessage } from './role-worker.js'
const receive = roleReader()
globalThis.onmessage = (event: MessageEvent<RoleMessage>) => {
  const result = receive(event.data)
  if (result) globalThis.postMessage(result)
}
