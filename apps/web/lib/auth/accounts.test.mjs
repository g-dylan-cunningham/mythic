import assert from 'node:assert/strict';
import test from 'node:test';
import { accountLink,passwordError,requestAccountLink,setPasswordFromLink,changeOwnPassword } from './accounts.ts';
import { teamLabel,roleLabel,departmentLabel } from './profile-display.ts';

const password='A private test passphrase 2026!';
function form(extra={}) { const result=new FormData(); for(const [key,value] of Object.entries({password,confirmation:password,token_hash:'a'.repeat(64),type:'recovery',current_password:'Old test password!',...extra})) result.set(key,value); return result; }
function client(options={}) {
  const calls=[];
  const user={id:'verified-employee',email:'employee@example.invalid'};
  const data={user,session:{access_token:'test'}};
  return {calls,auth:{
    verifyOtp:async input=>{calls.push(['verify',input]);return options.invalidLink?{data:{user:null,session:null},error:{code:'otp_expired'}}:{data,error:null};},
    updateUser:async input=>{calls.push(['update',input]);return {data:{user},error:options.updateError??null};},
    signOut:async input=>{calls.push(['signOut',input]);return {error:options.signOutError??null};},
    getUser:async()=>({data:{user:options.noUser?null:user},error:null}),
    signInWithPassword:async input=>{calls.push(['signIn',input]);return options.wrongPassword?{data:{user:null},error:{code:'invalid_credentials'}}:{data,error:null};},
    resetPasswordForEmail:async input=>{calls.push(['request',input]);if(options.network) throw new Error('private vendor detail');return {error:options.requestError??null};},
  },from:()=>({select:()=>({eq:(_key,id)=>{calls.push(['profile',id]);return {maybeSingle:async()=>({data:{role:options.customer?'customer':'staff',is_active:!options.inactive},error:null})};}})})};
}
test('employee labels omit junior without changing the authority used by permissions',()=>{
  const profile={role:'staff',department:'sales',authority_level:'junior_employee'};
  assert.equal(teamLabel(profile),'Sales');assert.equal(profile.authority_level,'junior_employee');
  assert.equal(teamLabel({...profile,authority_level:'senior_employee'}),'Sales Senior');
  assert.equal(teamLabel({...profile,authority_level:'junior_manager'}),'Sales Manager');
  assert.equal(teamLabel({...profile,authority_level:'senior_manager'}),'Sales Senior Manager');
  assert.equal(teamLabel({...profile,authority_level:'director'}),'Sales Director');
  assert.equal(teamLabel({...profile,department:null}),'Staff');
  assert.equal(roleLabel('admin'),'Administrator');assert.equal(departmentLabel(null),'Not assigned');
});
test('setup accepts only invite/recovery tokens and validates passwords before consuming a link',async()=>{
  assert.equal(accountLink('a'.repeat(64),'signup'),null);assert.equal(accountLink('https://outside.example','recovery'),null);
  assert.equal(passwordError(password,'different'),'The passwords do not match.');
  const c=client();assert.equal((await setPasswordFromLink(c,form({password:'short'}))).error,true);assert.equal(c.calls.length,0);
  assert.equal((await setPasswordFromLink(c,form({type:'email'}))).error,true);assert.equal(c.calls.length,0);
});
test('known, unknown, rate-limited and unavailable recovery requests have the same public response',async()=>{
  const replies=await Promise.all([{}, {requestError:{code:'user_not_found'}},{requestError:{code:'over_email_send_rate_limit'}},{network:true}].map(options=>requestAccountLink(client(options),'employee@example.invalid')));
  for(const reply of replies) assert.deepEqual(reply,replies[0]);
  assert.equal((await requestAccountLink(client(),'bad email')).error,true);
});
test('verified recovery updates only the token owner and revokes sessions without changing profile fields',async()=>{
  for(const type of ['recovery','invite']) {
    const c=client();const result=await setPasswordFromLink(c,form({type,user_id:'someone-else',role:'owner'}));
    assert.equal(result.saved,true);
    assert.deepEqual(c.calls,[['verify',{token_hash:'a'.repeat(64),type}],['profile','verified-employee'],['update',{password}],['signOut',{scope:'global'}]]);
    assert.ok(!JSON.stringify(result).includes(password));
  }
});
test('used links, inactive accounts and customer accounts cannot set an employee password',async()=>{
  for(const options of [{invalidLink:true},{inactive:true},{customer:true}]) {
    const c=client(options);const result=await setPasswordFromLink(c,form());
    assert.equal(result.error,true);assert.equal(result.linkUsed,true);assert.equal(c.calls.some(([name])=>name==='update'),false);
  }
});
test('a consumed link cannot silently become a general password-changing session',async()=>{
  const c=client({updateError:{code:'weak_password',message:'private vendor detail'}});
  const result=await setPasswordFromLink(c,form());assert.equal(result.error,true);assert.equal(result.linkUsed,true);
  assert.ok(!result.message.includes('private vendor detail'));assert.deepEqual(c.calls.at(-1),['signOut',{scope:'local'}]);
});
test('changing a signed-in password requires the actual current password and uses the signed-in identity',async()=>{
  const session=client(),passwordClient=client();
  assert.equal((await changeOwnPassword(session,passwordClient,form({email:'other@example.invalid',user_id:'other'}))).saved,true);
  assert.deepEqual(passwordClient.calls[0],['signIn',{email:'employee@example.invalid',password:'Old test password!'}]);
  assert.deepEqual(passwordClient.calls[1],['update',{password,current_password:'Old test password!'}]);
  const wrong=client({wrongPassword:true});assert.equal((await changeOwnPassword(session,wrong,form())).error,true);assert.equal(wrong.calls.some(([name])=>name==='update'),false);
  const unused=client();assert.equal((await changeOwnPassword(client({inactive:true}),unused,form())).error,true);assert.equal(unused.calls.length,0);
});
test('password success remains explicit if global sign-out cannot be confirmed',async()=>{
  const result=await setPasswordFromLink(client({signOutError:{code:'offline'}}),form());
  assert.equal(result.saved,true);assert.equal(result.signOutWarning,true);
});
