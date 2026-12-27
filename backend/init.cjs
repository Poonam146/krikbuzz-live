const pool = require('./db');
const sql = require('node:fs').readFileSync(__dirname+'/schema.sql','utf8');
pool.query(sql).then(()=>console.log('Demo schema ready')).catch(e=>{
  console.error(e.message); process.exitCode=1;
}).finally(()=>pool.end());
