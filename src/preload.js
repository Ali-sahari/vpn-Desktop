'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function makeSub(channel) {
  return (cb) => {
    if (typeof cb !== 'function') return () => {};
    const listener = (_event, payload) => cb(payload);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  };
}

contextBridge.exposeInMainWorld('vpnApi', {
  // Window & System
  winMin: () => ipcRenderer.invoke('win:min'),
  winMax: () => ipcRenderer.invoke('win:max'),
  winClose: () => ipcRenderer.invoke('win:close'),
  winQuit: () => ipcRenderer.invoke('win:quit'),
  openExternal: (url) => ipcRenderer.invoke('sys:openExternal', url),
  relaunchAsAdmin: () => ipcRenderer.invoke('sys:relaunchAsAdmin'),
  installService: () => ipcRenderer.invoke('sys:installService'),
  uninstallService: () => ipcRenderer.invoke('sys:uninstallService'),

  // State & Live Subscriptions
  getState: () => ipcRenderer.invoke('vpn:getState'),
  onState: makeSub('vpn-state'),
  onStats: makeSub('vpn-stats'),
  onToast: makeSub('vpn-toast'),

  // Connection & Routing
  connect: (profileId) => ipcRenderer.invoke('vpn:connect', profileId),
  disconnect: () => ipcRenderer.invoke('vpn:disconnect'),
  connectFastest: (opts) => ipcRenderer.invoke('vpn:connectFastest', opts),
  setRoutingMode: (mode) => ipcRenderer.invoke('vpn:setRoutingMode', mode),

  // Servers / Imports
  importFiles: () => ipcRenderer.invoke('vpn:importFiles'),
  importFolder: () => ipcRenderer.invoke('vpn:importFolder'),
  importConfTexts: (items) => ipcRenderer.invoke('vpn:importConfTexts', items),
  scanDownloads: () => ipcRenderer.invoke('vpn:scanDownloads'),
  importUri: (uriText) => ipcRenderer.invoke('vpn:importUri', uriText),
  addWarp: () => ipcRenderer.invoke('vpn:addWarp'),
  toggleFavorite: (profileId) => ipcRenderer.invoke('vpn:toggleFavorite', profileId),
  renameProfile: (profileId, name) => ipcRenderer.invoke('vpn:renameProfile', profileId, name),
  deleteProfile: (profileId) => ipcRenderer.invoke('vpn:deleteProfile', profileId),

  // Probing & Security Diagnostics
  probe: (profileId, deep) => ipcRenderer.invoke('vpn:probe', profileId, deep),
  autoProbe: (force) => ipcRenderer.invoke('vpn:autoProbe', force),
  diagnostics: () => ipcRenderer.invoke('vpn:diagnostics'),

  // Per-App Split Tunneling
  scanApps: () => ipcRenderer.invoke('apps:scan'),
  pickAppExe: () => ipcRenderer.invoke('apps:pickExe'),
  toggleApp: (appId, selected) => ipcRenderer.invoke('apps:toggle', appId, selected),
  removeCustomApp: (appId) => ipcRenderer.invoke('apps:removeCustom', appId),
  launchAppViaVpn: (appId) => ipcRenderer.invoke('apps:launch', appId),

  // Timer & Daily Schedule
  setTimer: (cfg) => ipcRenderer.invoke('timer:set', cfg),
  cancelTimer: () => ipcRenderer.invoke('timer:cancel'),

  // Settings
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch)
});
