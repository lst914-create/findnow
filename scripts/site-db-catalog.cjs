// Project completed R2 batches into a local, restartable per-archive lookup.
const fs=require('node:fs'),z=require('node:zlib');
const {DatabaseSync}=require('node:sqlite');
const {dir,fields}=require('./site-db-snapshot.cjs');
const db=new DatabaseSync(dir+'/archive.sqlite');
db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS groups_done(n INTEGER PRIMARY KEY); CREATE TABLE IF NOT EXISTS archives(k TEXT PRIMARY KEY,data BLOB)');
const insert=db.prepare('INSERT INTO archives VALUES(?,?)');
const select=db.prepare('SELECT data FROM archives WHERE k=?');
const mark=db.prepare('INSERT INTO groups_done VALUES(?)');
const done=new Set(db.prepare('SELECT n FROM groups_done').all().map(r=>r.n));
const keys=JSON.parse(fs.readFileSync(dir+'/keys.json'));
function read(k){
 const value=select.get(k);
 if(!value)return [];
 return JSON.parse(z.gunzipSync(value.data)).map(a=>Object.fromEntries(fields.map((f,i)=>[f,a[i]])));
}
function sync(){
 for(const f of fs.readdirSync(dir).filter(f=>/^\d+\.gz$/.test(f))){
  const n=parseInt(f);
  if(done.has(n))continue;
  const records=JSON.parse(z.gunzipSync(fs.readFileSync(dir+'/'+f)));
  db.exec('BEGIN');
  for(const [i,[k,rows]] of records.entries()){
   if(k!==keys[n+i])throw Error('Snapshot key mismatch');
   insert.run(k,z.gzipSync(JSON.stringify(rows),{level:1}));
  }
  mark.run(n);db.exec('COMMIT');done.add(n);
 }
}
if(require.main===module){
 let idle=0;
 function loop(){
  const n=done.size;
  sync();
  idle=n===done.size?idle+1:0;
  if(done.size<Math.ceil(keys.length/160)&&idle<60&&process.argv.includes('--watch'))setTimeout(loop,5000);
  else console.log(db.prepare('SELECT COUNT(*) AS processed FROM archives').get(),keys.length);
 }
 loop();
}
module.exports={read,keys,db,sync};
