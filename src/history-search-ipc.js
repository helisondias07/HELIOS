"use strict";

function registerHistorySearchIpc(ipcMain, meetings) {
  ipcMain.handle("meetings:search", (_event, query) => meetings.search(String(query || "")));
}

module.exports = { registerHistorySearchIpc };
