// One process on purpose: the request limits are counted in its memory.
module.exports = {
  apps: [{ name: 'chipka-do', cwd: require('path').join(__dirname, '..'), script: 'server.js', instances: 1, exec_mode: 'fork',
    max_memory_restart: '350M', kill_timeout: 7000, restart_delay: 2000, env: { NODE_ENV: 'production' } }]
};
