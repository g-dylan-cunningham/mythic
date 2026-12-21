"use server";

import { redirect } from 'next/navigation';
import { createClient } from '@/utils/supabase/server';
import { createAccountAuthClient } from '@/utils/supabase/account-auth';
import { changeOwnPassword,requestAccountLink,setPasswordFromLink,type AccountFormState } from '@/lib/auth/accounts';

export async function sendAccountLink(_previous:AccountFormState,form:FormData):Promise<AccountFormState> {
  return requestAccountLink(createAccountAuthClient(),form.get('email'));
}
async function finish(result:AccountFormState) {
  if (result.saved) {
    await (await createClient()).auth.signOut({scope:'local'});
    redirect(`/login?notice=${result.signOutWarning?'password-updated-review-sessions':'password-updated'}`);
  }
  return result;
}
export async function completeAccountSetup(_previous:AccountFormState,form:FormData):Promise<AccountFormState> {
  let result:AccountFormState;
  try { result=await setPasswordFromLink(createAccountAuthClient(),form); }
  catch { return {error:true,linkUsed:true,message:'Setup could not finish. Request a new link or ask your administrator for help.'}; }
  return finish(result);
}
export async function updateMyPassword(_previous:AccountFormState,form:FormData):Promise<AccountFormState> {
  let result:AccountFormState;
  try { result=await changeOwnPassword(await createClient(),createAccountAuthClient(),form); }
  catch { return {error:true,message:'The password change could not finish. Try again or request a setup link.'}; }
  return finish(result);
}
