import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {join} from 'node:path';
const exec=promisify(execFile);
let bin=process.env.PG_BINDIR;
export async function PG(name,args){
 bin??=(await exec('pg_config',['--bindir'])).stdout.trim();
 return exec(join(bin,name),args,{maxBuffer:2*1024*1024});
}
