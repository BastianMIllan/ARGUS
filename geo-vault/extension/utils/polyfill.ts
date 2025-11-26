import { Buffer } from "buffer"

if (typeof window !== "undefined") {
  window.Buffer = window.Buffer || Buffer
}

if (typeof global !== "undefined") {
  global.Buffer = global.Buffer || Buffer
}
