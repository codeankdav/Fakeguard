import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {probePreviewVerificationSchema} from './src/preview-verification-readiness.ts';
test('preview database probe refuses production and unexpected identity before connecting', async()=>{
 const original=pg.Client.prototype.connect;let calls=0;
 pg.Client.prototype.connect=async()=>{calls++;throw Error('must not connect');};
 try { await probePreviewVerificationSchema({VERCEL_ENV:'production'}); await probePreviewVerificationSchema({VERCEL_ENV:'preview',DATABASE_URL_UNPOOLED:'postgresql://user:secret@other.example/prod'});assert.equal(calls,0); }finally{pg.Client.prototype.connect=original;}
});
test('preview probe enforces strict TLS and detects missing schema without secret output',async()=>{
 const connect=pg.Client.prototype.connect,query=pg.Client.prototype.query,end=pg.Client.prototype.end;
 let tls=false;
 pg.Client.prototype.connect=async function(){assert.equal(this.connectionParameters.ssl.rejectUnauthorized,true);assert.equal(this.connectionParameters.ssl.servername,'ep-solitary-shadow-birsxrds.c-5.ap-southeast-1.aws.neon.tech');this.connection.stream={encrypted:true,authorized:tls,servername:'ep-solitary-shadow-birsxrds.c-5.ap-southeast-1.aws.neon.tech'};};
 pg.Client.prototype.query=async function(sql){return sql.includes('current_database')?{rows:[{database:'neondb',role:'neondb_owner'}]}:{rows:[]};};
 pg.Client.prototype.end=async()=>{};
 const env={VERCEL_ENV:'preview',DATABASE_URL_UNPOOLED:'postgresql://neondb_owner:SECRET@ep-solitary-shadow-birsxrds.c-5.ap-southeast-1.aws.neon.tech/neondb?sslmode=require'};
 try {assert.match((await probePreviewVerificationSchema(env)).databaseIdentityAndTls,/failed/);tls=true;const result=await probePreviewVerificationSchema(env);assert.match(result.databaseIdentityAndTls,/passed/);assert.match(result.verificationTables,/Missing schema/);assert.doesNotMatch(JSON.stringify(result),/SECRET/);}finally{pg.Client.prototype.connect=connect;pg.Client.prototype.query=query;pg.Client.prototype.end=end;}
});
