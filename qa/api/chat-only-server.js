// Test harness: the backend's real Socket.IO chat server and broadcast endpoint, WITHOUT the cron scheduler
// (so no reminder / report emails are sent while testing). Run from D:\el\backend.
process.chdir('D:/el/backend');
require('D:/el/backend/node_modules/dotenv').config({ path: 'D:/el/backend/.env' });
const Module = require('module');
const origLoad = Module._load;
// Replace the scheduler module with a no-op before server.js requires it
Module._load = function (request, parent, isMain) {
  if (/cronScheduler$/.test(request)) {
    return { initBackgroundScheduler: () => console.log('[test harness] scheduler disabled') };
  }
  return origLoad.apply(this, arguments);
};
require('D:/el/backend/dist/src/server.js');
