import { Auth } from "@/components/auth";
import { account } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
export default async function Reset() {
  if (!(await account())) redirect("/forgot-password");
  return <Auth mode="reset" />;
}
