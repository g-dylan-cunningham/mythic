import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

export async function retireAccountDefaults(client,emails,{apply=false,includeAdmins=false,log=console.log}={}) {
  if (!emails.length || emails.length>100 || emails.some(email=>!/^\S+@\S+\.\S+$/.test(email))) throw new Error('Supply 1–100 work email addresses, one per line.');
  const requested=[...new Set(emails.map(email=>email.toLowerCase()))];
  const users=[];
  for(let page=1;page<=100;page++) {
    const result=await client.auth.admin.listUsers({page,perPage:1000});
    if(result.error) throw new Error('Unable to read Auth users. Check the target project and server-only admin key.');
    users.push(...result.data.users);
    if(result.data.users.length<1000) break;
    if(page===100) throw new Error('User list is too large for this pilot tool. No passwords changed.');
  }
  const targets=requested.map(email=>users.find(user=>user.email?.toLowerCase()===email));
  if(targets.some(user=>!user)) throw new Error('One or more addresses do not match existing Auth users. No passwords changed.');
  const profiles=await client.from('profiles').select('id,role').in('id',targets.map(user=>user.id));
  if(profiles.error || targets.some(user=>!profiles.data?.some(profile=>profile.id===user.id && ['owner','admin','staff'].includes(profile.role)))) throw new Error('Every address must have an existing internal employee profile. No passwords changed.');
  const hasAdmins=profiles.data.some(profile=>['owner','admin'].includes(profile.role));
  for(const user of targets) log(`${apply?'Selected':'Would retire default password for'}: ${user.email} (${profiles.data.find(profile=>profile.id===user.id).role})`);
  if(hasAdmins && !includeAdmins) {
    if(apply) throw new Error('Owners/admins require --include-admins. Secure and test a separate owner account first. No passwords changed.');
    log('Owners/admins are listed; --include-admins would also be required to apply.');
  }
  if(!apply) { log('Dry run only. No passwords changed or emails sent.'); return; }
  for(const user of targets) {
    // Distinct unshared credentials are never printed, returned or written to disk.
    const result=await client.auth.admin.updateUserById(user.id,{password:`${randomBytes(36).toString('base64url')}aA1!`});
    if(result.error || result.data.user?.id!==user.id) throw new Error(`Password retirement stopped at ${user.email}. Earlier listed accounts may already be updated; review before retrying.`);
    log(`Retired: ${user.email}. The employee must use an email setup/reset link.`);
  }
  log('Finished. No profiles, roles, history or users were deleted. No emails sent.');
}

async function main() {
  const args=process.argv.slice(2);
  if(args.includes('--help')) { console.log('node scripts/retire-account-defaults.mjs (--local | --project-ref REF) --emails-file PATH [--apply] [--include-admins]\nDefault: dry run. Reads server-only keys from apps/web/.env.local or the process environment. Never prints passwords.');return; }
  let local=false,projectRef=null,emailsFile=null,apply=false,includeAdmins=false;
  for(let i=0;i<args.length;i++) {
    if(args[i]==='--local') local=true;
    else if(args[i]==='--project-ref') projectRef=args[++i];
    else if(args[i]==='--emails-file') emailsFile=args[++i];
    else if(args[i]==='--apply') apply=true;
    else if(args[i]==='--include-admins') includeAdmins=true;
    else throw new Error('Unknown argument. Use --help.');
  }
  if(local===!!projectRef || (projectRef&&!/^[a-z]{20}$/.test(projectRef)) || !emailsFile) throw new Error('Specify exactly --local or --project-ref REF, and --emails-file PATH.');
  try { process.loadEnvFile(new URL('../apps/web/.env.local',import.meta.url)); } catch(error) { if(error.code!=='ENOENT') throw new Error('Could not read the local environment file.'); }
  const url=local?(process.env.NEXT_PUBLIC_SUPABASE_LOCAL_URL||'http://127.0.0.1:54321'):`https://${projectRef}.supabase.co`;
  if(local&&!['127.0.0.1','localhost'].includes(new URL(url).hostname)) throw new Error('The local URL must point to localhost.');
  const key=local?process.env.SUPABASE_LOCAL_SERVICE_ROLE_KEY:process.env.SUPABASE_DEV_SERVICE_ROLE_KEY;
  if(!key) throw new Error('The matching server-only Supabase admin key is missing. Do not put keys in command arguments.');
  const require=createRequire(new URL('../apps/web/package.json',import.meta.url));
  const {createClient}=require('@supabase/supabase-js');
  const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const emails=readFileSync(emailsFile,'utf8').split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  console.log(`Target: ${local?'local Supabase':projectRef}. ${apply?'APPLY':'DRY RUN'}.`);
  await retireAccountDefaults(client,emails,{apply,includeAdmins});
}
if(process.argv[1]===fileURLToPath(import.meta.url)) main().catch(error=>{console.error(error.message);process.exitCode=1;});
