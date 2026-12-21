import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import {setPasswordFromLink,changeOwnPassword} from '../apps/web/lib/auth/accounts.ts';
import {retireAccountDefaults} from './retire-account-defaults.mjs';

// Local only. Credentials/token hashes are kept in memory and never printed.
const require=createRequire(new URL('../apps/web/package.json',import.meta.url));
const {createClient}=require('@supabase/supabase-js');
const cli=new URL('../node_modules/.bin/supabase',import.meta.url).pathname;
const status=JSON.parse(execFileSync(cli,['status','--output','json'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}));
const url=status.API_URL;
assert.ok(url&&['127.0.0.1','localhost'].includes(new URL(url).hostname),'Only local Supabase is allowed');
const key=status.PUBLISHABLE_KEY??status.ANON_KEY,adminKey=status.SECRET_KEY??status.SERVICE_ROLE_KEY;
assert.ok(key&&adminKey,'Local test credentials unavailable');
const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(url,adminKey,options),fresh=()=>createClient(url,key,options);
const ids=[];
const nonce=randomBytes(8).toString('hex');
const email=`account-qa-${nonce}@example.invalid`,inviteEmail=`invite-qa-${nonce}@example.invalid`;
const first=`Start-${randomBytes(18).toString('base64url')}aA1!`,second=`Claim-${randomBytes(18).toString('base64url')}aA1!`,third=`Change-${randomBytes(18).toString('base64url')}aA1!`;
function form(password,extra={}) { const f=new FormData(); for(const [key,value]of Object.entries({password,confirmation:password,...extra}))f.set(key,value);return f; }
async function token(email,type='recovery') { const result=await admin.auth.admin.generateLink({type,email});assert.equal(!!result.error,false,'Generate setup link');return result.data; }
let checks=0;
let phase='create temporary user';
function check(condition,message) { assert.ok(condition,message);checks++;console.log(`ok ${checks} - ${message}`); }
function profileSql(id,statement) {
  assert.match(id,/^[0-9a-f-]{36}$/);
  return execFileSync('docker',['exec','-i','supabase_db_mythic','psql','-X','-A','-t','--quiet','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],{input:statement.replaceAll('FIXTURE_ID',id),encoding:'utf8',stdio:['pipe','pipe','pipe']}).trim();
}
try {
  const settings=await (await fetch(`${url}/auth/v1/settings`,{headers:{apikey:key}})).json();
  check(settings.disable_signup===true&&settings.external?.email===true,'Public signup is disabled while email/password login stays enabled');
  check(settings.mailer_autoconfirm===false,'New accounts require email confirmation');
  const created=await admin.auth.admin.createUser({email,password:first,email_confirm:true});
  if(created.error) { console.error(`Create fixture error code: ${/^[a-z_]+$/.test(created.error.code??'')?created.error.code:'unavailable'}`); }
  assert.equal(!!created.error,false,'Create temporary local account');
  ids.push(created.data.user.id);
  phase='prepare temporary profile';
  profileSql(ids[0],"update public.profiles set role='staff',department='sales',authority_level='senior_employee' where id='FIXTURE_ID';");
  phase='generate recovery link';
  const link=await token(email);
  phase='claim account';
  const claimed=await setPasswordFromLink(fresh(),form(second,{token_hash:link.properties.hashed_token,type:'recovery'}));
  check(claimed.saved&&!claimed.signOutWarning,'Existing account claimed with a verified recovery link');
  check(!!(await fresh().auth.signInWithPassword({email,password:first})).error,'Shared/default password no longer works after claiming');
  const signedIn=fresh();const personalLogin=await signedIn.auth.signInWithPassword({email,password:second});
  if(personalLogin.error) console.error(`Personal sign-in error code: ${/^[a-z_]+$/.test(personalLogin.error.code??'')?personalLogin.error.code:'unavailable'}; status ${personalLogin.error.status??'unknown'}`);
  check(!personalLogin.error,'Employee signs in with their own password');
  check((await setPasswordFromLink(fresh(),form(third,{token_hash:link.properties.hashed_token,type:'recovery'}))).error,'Used setup links are rejected');
  const profile=JSON.parse(profileSql(ids[0],"select json_build_object('id',id,'role',role,'authority_level',authority_level) from public.profiles where id='FIXTURE_ID';"));
  check(profile.id===ids[0]&&profile.role==='staff'&&profile.authority_level==='senior_employee','Claim preserves account ID, department and permissions');
  const changed=await changeOwnPassword(signedIn,fresh(),form(third,{current_password:second}));
  check(changed.saved&&!changed.signOutWarning,'Signed-in password change verifies the current password');
  check(!!(await fresh().auth.signInWithPassword({email,password:second})).error,'Previous personal password is rejected after change');
  const beforeRetirement=fresh();const before=await beforeRetirement.auth.signInWithPassword({email,password:third});
  assert.ok(before.data.session,'Test session');
  await retireAccountDefaults(admin,[email],{apply:true,log:()=>{}});
  check(!!(await fresh().auth.signInWithPassword({email,password:third})).error,'Retirement invalidates the old password without deleting the user');
  check(!!(await fresh().auth.refreshSession({refresh_token:before.data.session.refresh_token})).error,'Retirement revokes the prior refresh session');
  const reclaim=await token(email);
  check((await setPasswordFromLink(fresh(),form(second,{token_hash:reclaim.properties.hashed_token,type:'recovery'}))).saved,'Employee can claim a retired-default account through email verification');
  profileSql(ids[0],"update public.profiles set is_active=false where id='FIXTURE_ID';");
  const inactive=await token(email);
  check((await setPasswordFromLink(fresh(),form(third,{token_hash:inactive.properties.hashed_token,type:'recovery'}))).error,'Inactive employees cannot complete account setup');
  const invitation=await token(inviteEmail,'invite');ids.push(invitation.user.id);
  check((await setPasswordFromLink(fresh(),form(second,{token_hash:invitation.properties.hashed_token,type:'invite'}))).saved,'Newly invited employee sets a first password');
  check(!(await fresh().auth.signInWithPassword({email:inviteEmail,password:second})).error,'Invited employee signs in normally afterward');
  console.log(`Passed ${checks} local Auth checks. No real users or emails were changed.`);
} catch(error) {
  console.error(`Local Auth verification failed during ${phase} after ${checks} checks. Raw Auth errors and credentials were suppressed.`);
  console.error(`Failure type: ${error.name??'Error'}. ${String(error.stack??'').split('\n').find(line=>line.includes('test-account-auth-local.mjs:'))?.trim()??''}`);
  process.exitCode=1;
} finally {
  for(const id of ids) { const result=await admin.auth.admin.deleteUser(id);if(result.error){console.error('Temporary Auth fixture cleanup failed.');process.exitCode=1;} }
}
