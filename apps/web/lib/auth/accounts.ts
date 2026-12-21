import type { SupabaseClient } from '@supabase/supabase-js';
import { ACCOUNT_PASSWORD_RULES } from '../../config/accounts.ts';
import { passwordFeedback } from './password-validation.ts';

export type AccountFormState = { message:string; error?:boolean; saved?:boolean; linkUsed?:boolean; signOutWarning?:boolean };
export function passwordError(password:unknown, confirmation:unknown,currentPassword?:string):string|null {
  const {minLength,maxLength}=ACCOUNT_PASSWORD_RULES;
  if (typeof password!=='string' || password.length<minLength || password.length>maxLength) return `Use a password between ${minLength} and ${maxLength} characters.`;
  const feedback=passwordFeedback(password,typeof confirmation==='string'?confirmation:'',currentPassword);
  if (!feedback.hasContent) return 'Use a password with at least one non-space character.';
  if (password!==confirmation) return 'The passwords do not match.';
  if (!feedback.different) return 'Choose a password different from your current password.';
  return null;
}
export function accountLink(token:unknown, type:unknown):{token_hash:string;type:'invite'|'recovery'}|null {
  return typeof token==='string' && /^[a-zA-Z0-9_-]{32,512}$/.test(token) && (type==='invite'||type==='recovery') ? {token_hash:token,type} : null;
}
const linkMessage='If there is an eligible Mythic account, check its inbox for a setup link. If nothing arrives, ask your Mythic administrator.';
export async function requestAccountLink(client:SupabaseClient, email:unknown):Promise<AccountFormState> {
  if (typeof email!=='string' || email.length>320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return {error:true,message:'Enter your work email address.'};
  // Recovery never creates an account. Do not reveal whether an address exists,
  // or return vendor errors that could expose account or email configuration.
  try { await client.auth.resetPasswordForEmail(email.trim()); } catch { /* Same public response for delivery/network failures. */ }
  return {message:linkMessage,saved:true};
}
async function activeEmployee(client:SupabaseClient, id:string) {
  const {data,error}=await client.from('profiles').select('role,is_active').eq('id',id).maybeSingle();
  return !error && data?.is_active===true && ['owner','admin','staff'].includes(data.role);
}
async function saveVerifiedPassword(client:SupabaseClient, password:string, currentPassword?:string):Promise<AccountFormState> {
  const updated=await client.auth.updateUser({password,...(currentPassword?{current_password:currentPassword}:{})});
  if (updated.error) {
    const message=updated.error.code==='same_password'?'Choose a password different from your current password.':updated.error.code==='weak_password'?'Choose a stronger password or passphrase.':'The password could not be saved. Request a new setup link, or ask your administrator for help.';
    return {message,error:true};
  }
  let signOutWarning=false;
  try { signOutWarning=!!(await client.auth.signOut({scope:'global'})).error; } catch { signOutWarning=true; }
  return {saved:true,message:'Your password has been updated. Sign in with your new password.',signOutWarning};
}
export async function setPasswordFromLink(client:SupabaseClient, form:FormData):Promise<AccountFormState> {
  const validation=passwordError(form.get('password'),form.get('confirmation'));
  if (validation) return {error:true,message:validation};
  const link=accountLink(form.get('token_hash'),form.get('type'));
  if (!link) return {error:true,linkUsed:true,message:'This setup link is invalid. Request a new link.'};
  const verified=await client.auth.verifyOtp(link);
  if (verified.error || !verified.data.user || !verified.data.session) return {error:true,linkUsed:true,message:'This link has expired or has already been used. Request a new link.'};
  // This client is isolated from browser cookies: verification alone never opens
  // the workspace or switches a signed-in employee to somebody else's account.
  let saved=false;
  try {
    if (!await activeEmployee(client,verified.data.user.id)) return {error:true,linkUsed:true,message:'This account is not enabled for Mythic. Contact your administrator.'};
    const result=await saveVerifiedPassword(client,String(form.get('password')));
    saved=!!result.saved;
    return {...result,linkUsed:true};
  } finally {
    if (!saved) { try { await client.auth.signOut({scope:'local'}); } catch { /* Isolated client is discarded. */ } }
  }
}
export async function changeOwnPassword(sessionClient:SupabaseClient, passwordClient:SupabaseClient, form:FormData):Promise<AccountFormState> {
  const validation=passwordError(form.get('password'),form.get('confirmation'),typeof form.get('current_password')==='string'?String(form.get('current_password')):undefined);
  if (validation) return {error:true,message:validation};
  const currentPassword=form.get('current_password');
  if (typeof currentPassword!=='string' || !currentPassword || currentPassword.length>1024) return {error:true,message:'Enter your current password.'};
  const {data,error}=await sessionClient.auth.getUser();
  const user=data.user;
  if (error || !user?.email || !await activeEmployee(sessionClient,user.id)) return {error:true,message:'Sign in with an active Mythic account before changing your password.'};
  const verified=await passwordClient.auth.signInWithPassword({email:user.email,password:currentPassword});
  if (verified.error || !verified.data.session || verified.data.user?.id!==user.id) return {error:true,message:'Your current password could not be verified. Try again or request a reset link.'};
  let saved=false;
  try {
    const result=await saveVerifiedPassword(passwordClient,String(form.get('password')),currentPassword);
    saved=!!result.saved;
    return result;
  } finally {
    if (!saved) { try { await passwordClient.auth.signOut({scope:'local'}); } catch { /* Isolated client is discarded. */ } }
  }
}
