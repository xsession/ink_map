// Hands the sound of the microphone to src/dictate.ts.
registerProcessor('ear', class extends AudioWorkletProcessor { process([[c]]) { if (c) this.port.postMessage(c.slice()); return true; } });
