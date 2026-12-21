import assert from 'node:assert/strict';
import test from 'node:test';
import {retireAccountDefaults} from './retire-account-defaults.mjs';
function fixture(role='staff') {
  const passwords=[],output=[];
  return {passwords,output,client:{auth:{admin:{listUsers:async()=>({data:{users:[{id:'a',email:'a@example.invalid'},{id:'b',email:'b@example.invalid'}]},error:null}),updateUserById:async(id,{password})=>{passwords.push(password);return {data:{user:{id}},error:null};}}},from:()=>({select:()=>({in:async()=>({data:[{id:'a',role},{id:'b',role}],error:null})})})}};
}
test('password retirement defaults to preview and validates every address before any change',async()=>{
  const f=fixture();await retireAccountDefaults(f.client,['a@example.invalid'],{log:line=>f.output.push(line)});assert.equal(f.passwords.length,0);
  await assert.rejects(retireAccountDefaults(f.client,['a@example.invalid','missing@example.invalid'],{apply:true,log:()=>{}}),/No passwords changed/);assert.equal(f.passwords.length,0);
});
test('retirement uses distinct unprinted passwords and protects owners/admins by default',async()=>{
  const f=fixture();await retireAccountDefaults(f.client,['a@example.invalid','b@example.invalid'],{apply:true,log:line=>f.output.push(line)});
  assert.equal(f.passwords.length,2);assert.notEqual(f.passwords[0],f.passwords[1]);for(const password of f.passwords)assert.ok(!f.output.join('\n').includes(password));
  const admin=fixture('owner');await assert.rejects(retireAccountDefaults(admin.client,['a@example.invalid'],{apply:true,log:()=>{}}),/include-admins/);assert.equal(admin.passwords.length,0);
});
