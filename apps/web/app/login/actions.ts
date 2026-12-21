"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";

export async function signIn(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || email.length>320 || !password || password.length>1024) redirect('/login?error=invalid');

  const supabase = await createClient();
  const { data,error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.user) redirect('/login?error=invalid');
  const profile=await supabase.from('profiles').select('is_active,role').eq('id',data.user.id).maybeSingle();
  if (profile.error || !profile.data?.is_active) {
    await supabase.auth.signOut({scope:'local'});
    redirect('/login?error=inactive');
  }

  redirect("/dashboard");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
