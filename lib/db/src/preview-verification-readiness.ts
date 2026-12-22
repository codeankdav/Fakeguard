import pg from 'pg';

// A separate, read-only connection explicitly enforces certificate and hostname
// validation even when an existing provider URL uses sslmode=require.
export async function probePreviewVerificationSchema(env: NodeJS.ProcessEnv = process.env): Promise<Record<string,string>> {
  if (env.VERCEL_ENV !== 'preview') return {databaseIdentityAndTls:'preview-only check'};
  const hostname='ep-solitary-shadow-birsxrds.c-5.ap-southeast-1.aws.neon.tech';
  let url: URL;
  try { url=new URL(env.DATABASE_URL_UNPOOLED ?? ''); } catch { return {databaseIdentityAndTls:'direct preview connection is missing'}; }
  if (!['postgres:','postgresql:'].includes(url.protocol) || url.hostname!==hostname || url.pathname!=='/neondb' || decodeURIComponent(url.username)!=='neondb_owner' || (url.port && url.port!=='5432') || ['host','user','database','dbname'].some(key=>url.searchParams.has(key))) return {databaseIdentityAndTls:'direct connection does not match the approved preview identity'};
  // Credentials never leave process memory; TLS options cannot be overridden by URL query parameters.
  const client=new pg.Client({host:hostname,port:5432,database:'neondb',user:'neondb_owner',password:decodeURIComponent(url.password),ssl:{rejectUnauthorized:true,servername:hostname},connectionTimeoutMillis:5000,query_timeout:5000});
  try {
    await client.connect();
    const socket=(client as any).connection?.stream;
    if(!socket?.encrypted || !socket.authorized || socket.authorizationError || socket.servername!==hostname) throw new Error('TLS validation failed');
    const identity=(await client.query('select current_database() as database,current_user as role')).rows[0];
    if(identity.database!=='neondb'||identity.role!=='neondb_owner') throw new Error('Identity mismatch');
    const required:Record<string,string[]>={verification_results:['id','article_id','user_id','schema_version','status','summary_text'],verification_claims:['id','result_id','claim_text','claim_type','outcome','rationale','source_start','source_end'],verification_evidence:['id','result_id','claim_id','source_url','publisher','title','published_at','retrieved_passage','retrieved_at','status','independent_source_key','error'],verification_citations:['id','result_id','claim_id','evidence_id','created_at']};
    const rows=(await client.query("select table_name,column_name from information_schema.columns where table_schema='public' and table_name=ANY($1)",[Object.keys(required)])).rows;
    const missing=Object.entries(required).flatMap(([table,columns])=>columns.filter(column=>!rows.some(row=>row.table_name===table && row.column_name===column)).map(column=>`${table}.${column}`));
    return {databaseIdentityAndTls:'passed: approved isolated target with strict TLS',verificationTables:missing.length ? `Missing schema fields: ${missing.join(', ')}`:'all required tables and columns present'};
  } catch { return {databaseIdentityAndTls:'strict direct-connection validation failed; activation blocked'}; }
  finally { await client.end().catch(()=>{}); }
}
