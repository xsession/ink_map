// The one thing the page may ask of the window: which languages it checks the spelling of. See spell.js.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('inkmapSpell', { get: () => ipcRenderer.invoke('inkmap-spell'), set: want => ipcRenderer.invoke('inkmap-spell', want) });
