"use server";

import { revalidatePath } from 'next/cache';
import { getCurrentProfile } from '@/lib/auth/current-profile';
import { canViewOrderDesk } from '@/lib/features/feature-flags';
import { createClient } from '@/utils/supabase/server';

export type OwnerPreferenceState={message:string;error?:boolean;saved?:boolean};
export async function setMyPrintavoSalesperson(_previous:OwnerPreferenceState,form:FormData):Promise<OwnerPreferenceState> {
  const {profile}=await getCurrentProfile();
  if(!canViewOrderDesk(profile)) return {message:'Employee order access is required.',error:true};
  const key=form.get('owner_key');
  if(typeof key!=='string'||key.length>350||!key) return {message:'Choose your assigned Printavo salesperson.',error:true};
  const result=await (await createClient()).rpc('operations_set_my_owner',{p_owner_key:key});
  if(result.error||result.data!==true) return {message:'Your salesperson filter could not be saved. Reload and try again.',error:true};
  revalidatePath('/dashboard');
  return {message:'Your My orders filter now uses that Printavo salesperson.',saved:true};
}
