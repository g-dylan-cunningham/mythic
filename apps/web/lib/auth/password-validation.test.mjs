import assert from 'node:assert/strict';
import test from 'node:test';
import { passwordFeedback } from './password-validation.ts';
import { passwordError,setPasswordFromLink,changeOwnPassword } from './accounts.ts';

test('length limits are inclusive and ordinary passphrases need no character mix',()=>{
  for(const length of [12,128]) assert.equal(passwordFeedback('a'.repeat(length),'a'.repeat(length)).valid,true);
  for(const length of [0,11,129]) assert.equal(passwordFeedback('a'.repeat(length),'a'.repeat(length)).valid,false);
  assert.equal(passwordFeedback('a simple passphrase','a simple passphrase').valid,true);
});
test('mismatch, missing confirmation and missing current password cannot enable saving',()=>{
  const password='a simple passphrase';
  assert.equal(passwordFeedback(password,'').valid,false);
  assert.equal(passwordFeedback(password,'a different passphrase').valid,false);
  assert.equal(passwordFeedback(password,password,'').valid,false);
  assert.equal(passwordFeedback(password,password,password).valid,false);
  assert.equal(passwordFeedback(password,password,'current password').valid,true);
});
test('passwords are not trimmed and all-space passwords are rejected on client and server',()=>{
  const password=' a simple passphrase ';
  assert.equal(passwordFeedback(password,password).valid,true);
  assert.equal(passwordFeedback(password,password.trim()).matches,false);
  assert.equal(passwordFeedback(' '.repeat(12),' '.repeat(12)).valid,false);
  assert.equal(passwordError(' '.repeat(12),' '.repeat(12)),'Use a password with at least one non-space character.');
  assert.equal(passwordError(password,password,password),'Choose a password different from your current password.');
});
test('server validation also rejects mismatches before touching Auth or consuming an email link',async()=>{
  const unavailable=new Proxy({},{get(){throw new Error('Auth must not be accessed for mismatched passwords');}});
  const form=new FormData();form.set('password','a simple passphrase');form.set('confirmation','a different passphrase');
  assert.equal((await setPasswordFromLink(unavailable,form)).message,'The passwords do not match.');
  assert.equal((await changeOwnPassword(unavailable,unavailable,form)).message,'The passwords do not match.');
});
